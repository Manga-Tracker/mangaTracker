// Editions under one series, through the real routes and a real database:
// the shelf says which entries are one series, a merge puts them under the
// series' own name with every book kept, and the shelf check finds a series
// by any of its editions' names. No catalog or store is called.
import request from "supertest";
import { app } from "../../app.js";
import userQueries from "../../models/userQueries.js";
import { findOnShelf } from "../../prices/service.js";
import { answeredVolumes } from "../../util/shelf/bookVolumeAnswers.js";
import { volumesKey } from "../../prices/volumesKey.js";
import { sameSeriesGroups } from "../../../../client/src/lib/sameSeries.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const PASSWORD = "a good password";

type Sent = {
  id: number;
  name: string;
  seriesKey: string;
  plainName: string | null;
  editionStamp: { label: string; short: string; more: number } | null;
  ownedList: number[];
  volumesOwned: number | null;
  planned: boolean;
  rating: number | null;
};

const signedIn = async (username = "collector") => {
  const userId = (await userQueries.addUser(username, PASSWORD))!;
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username, password: PASSWORD })
    .expect(200);
  return { agent, userId };
};

// the three ways one series ended up on a shelf: added by name, To read from
// a price page, and a scanned Definitive
const threeVagabonds = async (userId: number) => {
  const plain = await prisma.manga.create({
    data: { userId, name: "Vagabond", planned: true, rating: 5 },
  });
  const vizbig = await prisma.manga.create({
    data: { userId, name: "Vagabond VIZBIG Edition", planned: true },
  });
  const definitive = await prisma.manga.create({
    data: {
      userId,
      name: "Vagabond Definitive Edition",
      volumesOwned: 6,
      books: {
        create: [
          {
            edition: "deluxe",
            number: 1,
            title: "Vagabond Definitive Edition, Vol. 1",
            volumes: [1, 2, 3],
          },
          {
            edition: "deluxe",
            number: 2,
            title: "Vagabond Definitive Edition, Vol. 2",
            volumes: [4, 5, 6],
          },
        ],
      },
    },
  });
  return { plain, vizbig, definitive };
};

const shelfOf = async (agent: ReturnType<typeof request.agent>) =>
  ((await agent.get("/api/manga").expect(200)).body as { manga: Sent[] }).manga;

beforeEach(emptyDb);
afterAll(closeDb);

test("the shelf says which entries are one series, and stamps the edition", async () => {
  const { agent, userId } = await signedIn();
  await threeVagabonds(userId);
  await prisma.manga.create({ data: { userId, name: "Rave Master" } });
  const shelf = await shelfOf(agent);
  const byName = new Map(shelf.map((m) => [m.name, m]));

  const keys = [
    "Vagabond",
    "Vagabond VIZBIG Edition",
    "Vagabond Definitive Edition",
  ].map((name) => byName.get(name)!.seriesKey);
  expect(new Set(keys).size).toBe(1);
  expect(byName.get("Vagabond")!.plainName).toBe(null);
  expect(byName.get("Vagabond VIZBIG Edition")!.plainName).toBe("Vagabond");
  // a name that only ends like an edition is its own series
  expect(byName.get("Rave Master")!.seriesKey).not.toBe(keys[0]);
  expect(byName.get("Rave Master")!.plainName).toBe(null);

  // two Definitive books and nothing else: stamped, with nothing beside it
  expect(byName.get("Vagabond Definitive Edition")!.editionStamp).toEqual({
    label: "Definitive",
    short: "DEF",
    more: 0,
  });
  expect(byName.get("Vagabond")!.editionStamp).toBe(null);

  // and the page groups them into one offer, named for the series
  const groups = sameSeriesGroups(shelf);
  expect(groups.map((g) => [g.name, g.entries.length])).toEqual([
    ["Vagabond", 3],
  ]);
});

test("merging puts them under the series' name and keeps every book", async () => {
  const { agent, userId } = await signedIn();
  const { plain, vizbig, definitive } = await threeVagabonds(userId);
  await agent
    .post(`/api/manga/${plain.id}/merge`)
    .send({ otherIds: [vizbig.id, definitive.id] })
    .expect(204);

  const shelf = await shelfOf(agent);
  expect(shelf.map((m) => m.name)).toEqual(["Vagabond"]);
  const merged = shelf[0]!;
  expect(merged.id).toBe(plain.id);
  expect(merged.volumesOwned).toBe(6);
  // it owns volumes now: no longer only on To read
  expect(merged.planned).toBe(false);
  expect(merged.rating).toBe(5);
  expect(merged.editionStamp).toEqual({
    label: "Definitive",
    short: "DEF",
    more: 0,
  });
  const books = (await agent.get(`/api/manga/${plain.id}/books`).expect(200))
    .body.books as { label: string | null; volumes: number[] }[];
  expect(books.map((b) => [b.label, b.volumes])).toEqual([
    ["Definitive", [1, 2, 3]],
    ["Definitive", [4, 5, 6]],
  ]);
});

test("merged into an edition's entry, it still takes the series' own name", async () => {
  const { agent, userId } = await signedIn();
  const { vizbig, definitive } = await threeVagabonds(userId);
  // the plain "Vagabond" is left out: only the two editions
  await agent
    .post(`/api/manga/${definitive.id}/merge`)
    .send({ otherIds: [vizbig.id] })
    .expect(204);
  const names = (await shelfOf(agent)).map((m) => m.name).sort();
  expect(names).toEqual(["Vagabond", "Vagabond"]);
});

test("someone else's entry can't be merged in", async () => {
  const { agent, userId } = await signedIn();
  const { plain } = await threeVagabonds(userId);
  const other = await signedIn("someoneelse");
  const theirs = await prisma.manga.create({
    data: { userId: other.userId, name: "Vagabond VIZBIG Edition" },
  });
  await agent
    .post(`/api/manga/${plain.id}/merge`)
    .send({ otherIds: [theirs.id] })
    .expect(404);
  expect(await prisma.manga.count({ where: { userId: other.userId } })).toBe(1);
});

test("the shelf check finds a series by any edition's name, both ways", async () => {
  const shelf = [{ name: "Vagabond" }, { name: "Berserk Deluxe Edition" }];
  expect((await findOnShelf(shelf, "Vagabond VIZBIG Edition"))?.name).toBe(
    "Vagabond",
  );
  expect((await findOnShelf(shelf, "Vagabond Definitive Edition"))?.name).toBe(
    "Vagabond",
  );
  // an old entry still under an edition's name is found by the plain one
  expect((await findOnShelf(shelf, "Berserk"))?.name).toBe(
    "Berserk Deluxe Edition",
  );
  expect(await findOnShelf(shelf, "Vinland Saga")).toBe(null);
});

test("a name ending in a number still finds itself, and other names don't", async () => {
  const shelf = [{ name: "Kaiju No. 8" }, { name: "Rave Master" }];
  expect((await findOnShelf(shelf, "Kaiju No. 8"))?.name).toBe("Kaiju No. 8");
  expect((await findOnShelf(shelf, "Rave Master"))?.name).toBe("Rave Master");
  // "Master Edition" is an edition; "Rave" is not "Rave Master"
  expect(await findOnShelf(shelf, "Rave")).toBe(null);
  expect(await findOnShelf(shelf, "Master")).toBe(null);
});

test("a cover can be a book's own, by its ISBN, and nothing else of ours", async () => {
  const { agent, userId } = await signedIn();
  const { plain } = await threeVagabonds(userId);
  const save = (image: string) =>
    agent
      .put(`/api/manga/${plain.id}`)
      .send({ name: "Vagabond", status: false, planned: true, image });
  const own = await save("/api/prices/cover/9781974752584");
  expect(own.status).toBeLessThan(300);
  expect((await save("/api/auth/logout")).status).toBe(400);
  expect((await save("javascript:alert(1)")).status).toBe(400);
});

// ---------- "Which volumes are in this book?" ----------

test("a reader's answer is theirs at once, and everyone's once three agree", async () => {
  const isbn = "9781632368164";
  const readers = await Promise.all(
    ["one", "two", "three", "four"].map((name) => signedIn(`reader${name}`)),
  );
  // (an account made this week only speaks for itself)
  await prisma.user.updateMany({ data: { createdAt: new Date("2026-01-01") } });
  const say = (i: number, volumes: number[]) =>
    readers[i]!.agent.post("/api/manga/book-volumes").send({
      isbn13: isbn,
      volumes,
    });

  await say(0, [2, 1]).expect(204);
  // theirs, in order; nobody else's yet
  expect(await answeredVolumes(isbn, readers[0]!.userId)).toEqual([1, 2]);
  expect(await answeredVolumes(isbn, readers[3]!.userId)).toBe(null);
  expect(await answeredVolumes(isbn)).toBe(null);

  // a second reader agrees, a third says something else: still not shared
  await say(1, [1, 2]).expect(204);
  await say(2, [1, 2, 3]).expect(204);
  expect(await answeredVolumes(isbn)).toBe(null);
  // the third changes their mind: three agree, so it's everyone's
  await say(2, [1, 2]).expect(204);
  expect(await answeredVolumes(isbn)).toEqual([1, 2]);
  expect(await answeredVolumes(isbn, readers[3]!.userId)).toEqual([1, 2]);
  // their own answer still comes first for them
  await say(3, [5]).expect(204);
  expect(await answeredVolumes(isbn, readers[3]!.userId)).toEqual([5]);
  expect(await answeredVolumes(isbn)).toEqual([1, 2]);
});

test("an answer needs a real ISBN and whole volumes, and a signed-in reader", async () => {
  const { agent } = await signedIn();
  const send = (body: object) =>
    agent.post("/api/manga/book-volumes").send(body);
  expect((await send({ isbn13: "123", volumes: [1] })).status).toBe(400);
  expect((await send({ isbn13: "9781632368164", volumes: [] })).status).toBe(
    400,
  );
  expect((await send({ isbn13: "9781632368164", volumes: [1.5] })).status).toBe(
    400,
  );
  expect((await send({ isbn13: "9781632368164", volumes: [0] })).status).toBe(
    400,
  );
  const guest = await request(app)
    .post("/api/manga/book-volumes")
    .send({ isbn13: "9781632368164", volumes: [1] });
  expect(guest.status).toBe(401);
});

// ---------- a card's place in the edition they collect ----------
test("the shelf says where they are in the edition they collect", async () => {
  const { agent, userId } = await signedIn();
  const NAME = "Zzplace Edition Series";
  const key = `${volumesKey(NAME)}:editions`;
  const three = (book: number) => [book * 3 - 2, book * 3 - 1, book * 3];
  await prisma.seriesVolumes.deleteMany({ where: { key } });
  await prisma.seriesVolumes.create({
    data: {
      key,
      volumes: [
        {
          key: "vizbig",
          kind: "omnibus",
          label: "VIZBIG",
          books: Array.from({ length: 12 }, (_, i) => ({
            number: i + 1,
            volumes: three(i + 1),
            isbn13: null,
            title: null,
            listed: true,
          })),
        },
      ],
    },
  });
  try {
    await prisma.manga.create({
      data: {
        userId,
        name: NAME,
        edition: "vizbig",
        byVolume: true,
        readVolume: 12,
        volumesOwned: 12,
      },
    });
    await prisma.manga.create({
      data: { userId, name: "Zzplace Plain Series", readVolume: 3 },
    });
    type WithPlace = {
      name: string;
      editionPlace: { label: string; read: number; owned: number[] } | null;
    };
    const res = await agent.get("/api/manga").expect(200);
    const sent = res.body.manga as WithPlace[];
    expect(sent.find((m) => m.name === NAME)?.editionPlace).toEqual({
      label: "VIZBIG",
      // its books are hidden as "vizbig:5"
      key: "vizbig",
      read: 4,
      owned: [1, 2, 3, 4],
      next: 5,
      behind: 8,
      upTo: 4,
      nextPublished: null,
      // this test's line has no ISBNs: the card opens the series' page
      nextIsbn13: null,
      nextTitle: null,
      // books 5 to 12, the eight it's behind
      toGet: [5, 6, 7, 8, 9, 10, 11, 12].map((number) => ({
        number,
        isbn13: null,
        title: null,
      })),
      // each book's volumes, for the Volumes tab's bar: twelve books of three
      books: Array.from({ length: 12 }, (_, i) => [
        i * 3 + 1,
        i * 3 + 2,
        i * 3 + 3,
      ]),
      // and each book's number, in the same order (the Chapters list)
      bookNumbers: Array.from({ length: 12 }, (_, i) => i + 1),
      // the last volume VIZBIG has a book for, and no other edition saved
      // to go on past it (tests/shelf/pastTheEdition.test.ts)
      endsAt: 36,
      others: [],
    });
    // single volumes: nothing to say
    expect(
      sent.find((m) => m.name === "Zzplace Plain Series")?.editionPlace,
    ).toBeNull();
  } finally {
    await prisma.seriesVolumes.deleteMany({ where: { key } });
  }
});

// Their edition runs out before the series does: the shelf sends the other
// editions' books past its end, for the New tab (client lib/editionNews.ts)
test("the shelf sends what goes on past the edition they collect", async () => {
  const { agent, userId } = await signedIn();
  const NAME = "Zzpast Edition Series";
  const key = `${volumesKey(NAME)}:editions`;
  const three = (book: number) => [book * 3 - 2, book * 3 - 1, book * 3];
  const lineOf = (
    lineKey: string,
    kind: string,
    label: string,
    count: number,
  ) => ({
    key: lineKey,
    kind,
    label,
    books: Array.from({ length: count }, (_, i) => ({
      number: i + 1,
      volumes: three(i + 1),
      isbn13: `9780${lineKey.length}${String(i + 1).padStart(8, "0")}`,
      title: null,
      listed: true,
    })),
  });
  await prisma.seriesVolumes.deleteMany({ where: { key } });
  await prisma.seriesVolumes.create({
    data: {
      key,
      volumes: [
        lineOf("definitive", "deluxe", "Definitive", 4),
        lineOf("vizbig", "omnibus", "VIZBIG", 12),
      ],
    },
  });
  try {
    // all of Definitive (vols. 1-12) and VIZBIG 5 (13-15)
    const created = await prisma.manga.create({
      data: {
        userId,
        name: NAME,
        edition: "definitive",
        byVolume: true,
        ownedList: Array.from({ length: 15 }, (_, i) => i + 1),
        volumesOwned: 15,
      },
    });
    const res = await agent.get("/api/manga").expect(200);
    const place = (
      res.body.manga as {
        name: string;
        editionPlace: {
          next: number | null;
          endsAt: number;
          others: { label: string; books: { number: number }[] }[];
        };
      }[]
    ).find((m) => m.name === NAME)!.editionPlace;
    // every Definitive theirs, nothing of it next
    expect(place.next).toBeNull();
    expect(place.endsAt).toBe(12);
    // VIZBIG goes on: its books past vol. 12 that hold nothing they own
    expect(place.others.map((l) => l.label)).toEqual(["VIZBIG"]);
    expect(place.others[0]!.books.map((b) => b.number)).toEqual([
      6, 7, 8, 9, 10, 11, 12,
    ]);
    // the series page gets the same place, for its release bar
    const one = await agent.get(`/api/manga/${created.id}`).expect(200);
    expect(one.body.manga.editionPlace).toEqual(place);
  } finally {
    await prisma.seriesVolumes.deleteMany({ where: { key } });
  }
});

// A chapter reader's old "read up to vol. 12", saved before they switched,
// isn't where they are: the books it covers aren't counted as read
test("a chapter reader's old read up to volume doesn't place them in their edition", async () => {
  const { agent, userId } = await signedIn();
  const NAME = "Zzchapter Edition Series";
  const key = `${volumesKey(NAME)}:editions`;
  const three = (book: number) => [book * 3 - 2, book * 3 - 1, book * 3];
  await prisma.seriesVolumes.deleteMany({ where: { key } });
  await prisma.seriesVolumes.create({
    data: {
      key,
      volumes: [
        {
          key: "vizbig",
          kind: "omnibus",
          label: "VIZBIG",
          books: Array.from({ length: 6 }, (_, i) => ({
            number: i + 1,
            volumes: three(i + 1),
            isbn13: null,
            title: null,
            listed: true,
          })),
        },
      ],
    },
  });
  try {
    const placeOf = async (byVolume: boolean) => {
      const m = await prisma.manga.create({
        data: {
          userId,
          name: NAME,
          edition: "vizbig",
          byVolume,
          readVolume: 12,
          volumesOwned: 3,
        },
      });
      const shelf = await agent.get("/api/manga").expect(200);
      const one = await agent.get(`/api/manga/${m.id}`).expect(200);
      await prisma.manga.delete({ where: { id: m.id } });
      type Place = { read: number | null; upTo: number | null };
      const fromShelf = (
        shelf.body.manga as { id: number; editionPlace: Place }[]
      ).find((x) => x.id === m.id)!.editionPlace;
      return { fromShelf, fromSeries: one.body.manga.editionPlace as Place };
    };
    // by the volume: read to vol. 12 is VIZBIG 4
    const byVolume = await placeOf(true);
    expect(byVolume.fromShelf).toMatchObject({ read: 4, upTo: 4 });
    expect(byVolume.fromSeries).toMatchObject({ read: 4, upTo: 4 });
    // by chapter: only what they own, VIZBIG 1
    const byChapter = await placeOf(false);
    expect(byChapter.fromShelf).toMatchObject({ read: null, upTo: 1 });
    expect(byChapter.fromSeries).toMatchObject({ read: null, upTo: 1 });
  } finally {
    await prisma.seriesVolumes.deleteMany({ where: { key } });
  }
});

// An edition's book hidden on New (or closed on the series page) is saved
// as that book, apart from single volumes hidden one at a time
test("a hidden edition book is saved as that book, and nothing else is taken", async () => {
  const { agent, userId } = await signedIn();
  const m = await prisma.manga.create({
    data: { userId, name: "Zzhidden Books Series", volumesOwned: 3 },
  });
  await agent
    .patch(`/api/manga/${m.id}/seen`)
    .send({ kind: "volume", number: null, hiddenBooks: ["vizbig:5"] })
    .expect(204);
  const one = await agent.get(`/api/manga/${m.id}`).expect(200);
  expect(one.body.manga.hiddenBooks).toEqual(["vizbig:5"]);
  expect(one.body.manga.hiddenVolumes).toEqual([]);
  // not a line's key and a number: refused
  for (const bad of ["vizbig", "VIZBIG 5", "vizbig:five", "<b>:1"])
    await agent
      .patch(`/api/manga/${m.id}/seen`)
      .send({ kind: "volume", number: null, hiddenBooks: [bad] })
      .expect(400);
  // Unhide clears them, as it clears the volumes
  await agent
    .patch(`/api/manga/${m.id}/seen`)
    .send({ kind: "volume", number: null, hiddenVolumes: [], hiddenBooks: [] })
    .expect(204);
  const after = await agent.get(`/api/manga/${m.id}`).expect(200);
  expect(after.body.manga.hiddenBooks).toEqual([]);
  // an app too old to know books shows the series again without them:
  // they go too. A volume hidden from it keeps them
  const hideBook = () =>
    agent
      .patch(`/api/manga/${m.id}/seen`)
      .send({ kind: "volume", number: null, hiddenBooks: ["vizbig:5"] })
      .expect(204);
  const booksNow = async () =>
    (await agent.get(`/api/manga/${m.id}`).expect(200)).body.manga.hiddenBooks;
  await hideBook();
  await agent
    .patch(`/api/manga/${m.id}/seen`)
    .send({ kind: "volume", number: 37, hiddenVolumes: [37] })
    .expect(204);
  expect(await booksNow()).toEqual(["vizbig:5"]);
  await agent
    .patch(`/api/manga/${m.id}/seen`)
    .send({ kind: "volume", number: null, hiddenVolumes: [] })
    .expect(204);
  expect(await booksNow()).toEqual([]);
});
