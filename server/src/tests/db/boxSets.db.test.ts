// A box set taken off whole is let go; one taken off in part is kept, and
// comes back when its volumes do (models/mangaQueries.ts dropEmptyBoxSets).
// Through the real routes and a real database: the series page's tap, the
// edit form, the phone's offline changes, and an Undo recording it again
import request from "supertest";
import { app } from "../../app.js";
import userQueries from "../../models/userQueries.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

beforeEach(emptyDb);
afterAll(closeDb);

const BOX = {
  isbn13: "9781421580425",
  edition: "boxset",
  number: null,
  title: "Naruto Box Set 2: Volumes 28-48",
  volumes: Array.from({ length: 21 }, (_, i) => 28 + i),
};
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

async function shelfWithBox() {
  await userQueries.addUser("collector", "a long password");
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: "collector", password: "a long password" })
    .expect(200);
  const userId = (await prisma.user.findFirstOrThrow()).id;
  const manga = await prisma.manga.create({
    data: { userId, name: "Naruto", volumesOwned: 48 },
  });
  await agent
    .post(`/api/manga/${manga.id}/books`)
    .send({ books: [BOX] })
    .expect(200);
  const own = (ownedList: number[]) =>
    agent
      .put(`/api/manga/${manga.id}/owned`)
      .send({ volumesOwned: null, ownedList })
      .expect(200);
  const boxes = () =>
    prisma.ownedBook.findMany({ where: { mangaId: manga.id } });
  const shown = async () =>
    (
      (await agent.get(`/api/manga/${manga.id}/books`).expect(200)).body
        .books as { edition: string; paidCents: number | null }[]
    ).filter((b) => b.edition === "boxset");
  return { agent, manga, own, boxes, shown };
}

test("taken off in part, it's kept, and back with its volumes", async () => {
  const { own, boxes, shown } = await shelfWithBox();
  await own(upTo(48).filter((v) => v !== 30));
  expect(await boxes()).toHaveLength(1);
  // hidden meanwhile: its volumes are singles on the series page
  expect(await shown()).toEqual([]);
  await own(upTo(48));
  expect(await shown()).toHaveLength(1);
});

test("taken off whole, it's gone, and ticking the volumes back is singles", async () => {
  const { own, boxes, shown } = await shelfWithBox();
  await own(upTo(27));
  expect(await boxes()).toEqual([]);
  await own(upTo(48));
  expect(await boxes()).toEqual([]);
  expect(await shown()).toEqual([]);
});

test("an Undo records it again as it was, then ticks its volumes", async () => {
  const { agent, manga, own, boxes, shown } = await shelfWithBox();
  const [box] = await boxes();
  await agent
    .patch(`/api/manga/${manga.id}/books/${box!.id}`)
    .send({ paidCents: 9999, boughtOn: "2026-02-03", lentTo: "Kenji" })
    .expect(204);
  const before = (await boxes())[0]!;
  await own(upTo(27));
  expect(await boxes()).toEqual([]);

  // the page's Undo (client lib/books.ts recordedAgain): the book first,
  // then its volumes
  await agent
    .post(`/api/manga/${manga.id}/books`)
    .send({
      books: [
        {
          ...BOX,
          paidCents: 9999,
          boughtOn: "2026-02-03",
          lentTo: "Kenji",
          lentOn: before.lentOn!.toISOString(),
          createdAt: before.createdAt!.toISOString(),
        },
      ],
    })
    .expect(200);
  await own(upTo(48));
  const [again] = await boxes();
  expect(again).toMatchObject({
    isbn13: BOX.isbn13,
    edition: "boxset",
    title: BOX.title,
    volumes: BOX.volumes,
    paidCents: 9999,
    boughtOn: before.boughtOn,
    lentTo: "Kenji",
    lentOn: before.lentOn,
    createdAt: before.createdAt,
  });
  expect(await shown()).toMatchObject([{ paidCents: 9999 }]);
});

test("the edit form's save follows the same rule", async () => {
  const { agent, manga, boxes } = await shelfWithBox();
  const edit = (volumesOwned: number) =>
    agent
      .put(`/api/manga/${manga.id}`)
      .send({ name: "Naruto", status: false, volumesOwned, ownedList: [] })
      .expect(204);
  await edit(40);
  expect(await boxes()).toHaveLength(1);
  await edit(20);
  expect(await boxes()).toEqual([]);
});

test("offline changes: taken off then ticked back is kept; off whole is gone", async () => {
  const { agent, manga, boxes } = await shelfWithBox();
  const send = (started: number[], ended: number[]) =>
    agent
      .post("/api/manga/offline-changes")
      .send({ changes: [{ kind: "owned", mangaId: manga.id, started, ended }] })
      .expect(200);
  // vol. 30 off and on again on the phone: the box never went
  await send(
    upTo(48),
    upTo(48).filter((v) => v !== 30),
  );
  await send(
    upTo(48).filter((v) => v !== 30),
    upTo(48),
  );
  expect(await boxes()).toHaveLength(1);
  // the whole box off, then its volumes back: gone, as online
  await send(upTo(48), upTo(27));
  await send(upTo(27), upTo(48));
  expect(await boxes()).toEqual([]);
});

test("an omnibus taken off whole is kept, as ever", async () => {
  const { agent, manga, own, boxes } = await shelfWithBox();
  await agent
    .post(`/api/manga/${manga.id}/books`)
    .send({
      books: [
        {
          edition: "omnibus",
          number: 1,
          title: "Naruto 3-in-1, Vol. 1",
          volumes: [1, 2, 3],
        },
      ],
    })
    .expect(200);
  await own(upTo(48).filter((v) => v > 3));
  expect((await boxes()).map((b) => b.edition).sort()).toEqual([
    "boxset",
    "omnibus",
  ]);
});

test("an Undo keeps a box set recorded before the day was without one", async () => {
  const { agent, manga, own, boxes } = await shelfWithBox();
  await prisma.ownedBook.updateMany({ data: { createdAt: null } });
  await own(upTo(27));
  await agent
    .post(`/api/manga/${manga.id}/books`)
    .send({ books: [{ ...BOX, createdAt: null }] })
    .expect(200);
  // never read as recorded now: it'd join this year's heavyweights
  expect((await boxes())[0]!.createdAt).toBeNull();
  // a book that says nothing is recorded now, as before
  await agent
    .post(`/api/manga/${manga.id}/books`)
    .send({ books: [{ edition: "single", number: 1, volumes: [1] }] })
    .expect(200);
  const single = (await boxes()).find((b) => b.edition === "single");
  expect(single!.createdAt).toBeInstanceOf(Date);
});

test("a book removed that leaves a box set with none of its volumes lets it go", async () => {
  const { agent, manga, own, boxes } = await shelfWithBox();
  // the box hidden (all but 30 off), and vol. 30 recorded as its own book
  await own([...upTo(27), 30]);
  await agent
    .post(`/api/manga/${manga.id}/books`)
    .send({ books: [{ edition: "single", number: 30, volumes: [30] }] })
    .expect(200);
  expect(await boxes()).toHaveLength(2);
  const single = (await boxes()).find((b) => b.edition === "single")!;
  await agent
    .delete(`/api/manga/${manga.id}/books/${single.id}`)
    .expect(200);
  expect(await boxes()).toEqual([]);
});
