// What someone owns, changed from two places: each save says only what it
// changed, so neither writes over the other (controllers/manga/shelf.ts
// changeOwned). And what a merge, a delete's undo and a mistaken tap keep
import request from "supertest";
import { app } from "../../app.js";
import userQueries from "../../models/userQueries.js";
import { editionsKey } from "../../prices/editionSource.js";
import { restorable } from "../../../../client/src/lib/restorePieces.js";
import type { Manga } from "../../../../client/src/lib/types.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const PASSWORD = "a good password";
const NAME = "Zzowned Vagabond";

beforeEach(emptyDb);
afterAll(async () => {
  await prisma.seriesVolumes.deleteMany({ where: { key: editionsKey(NAME) } });
  await emptyDb();
  await closeDb();
});

async function reader(manga: object = {}) {
  const userId = (await userQueries.addUser("twoplaces", PASSWORD))!;
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: "twoplaces", password: PASSWORD })
    .expect(200);
  const { id } = await prisma.manga.create({
    data: { userId, name: NAME, ...manga },
  });
  const change = (add: number[], take: number[] = [], more = {}) =>
    agent.patch(`/api/manga/${id}/owned`).send({ add, take, ...more });
  const owned = async () => {
    const m = await prisma.manga.findUniqueOrThrow({ where: { id } });
    return m.ownedList.length ? m.ownedList : m.volumesOwned;
  };
  return { userId, agent, id, change, owned };
}

test("a page open since before another device added some keeps them", async () => {
  const { change, owned } = await reader({ volumesOwned: 3 });
  // the phone adds 4 to 6; the laptop, still showing 1 to 3, ticks 10
  await change([4, 5, 6]).expect(200);
  const { body } = await change([10]).expect(200);
  expect(body.ownedList).toEqual([1, 2, 3, 4, 5, 6, 10]);
  // and unticking takes off only that one
  await change([], [2]).expect(200);
  expect(await owned()).toEqual([1, 3, 4, 5, 6, 10]);
});

test("saves landing together all count", async () => {
  const { agent, id, change, owned } = await reader();
  await Promise.all([1, 2, 3, 5, 8].map((v) => change([v]).expect(200)));
  expect(await owned()).toEqual([1, 2, 3, 5, 8]);
  await Promise.all(
    [10, 11, 12].map((v) =>
      agent
        .put(`/api/manga/${id}/ordered`)
        .send({ volumes: [v], ordered: true })
        .expect(200),
    ),
  );
  expect(
    (await prisma.manga.findUniqueOrThrow({ where: { id } })).orderedList,
  ).toEqual([10, 11, 12]);
  // one book sent twice at once is one book
  const book = {
    isbn13: "9781421520544",
    edition: "omnibus",
    number: 1,
    title: "Vagabond VIZBIG Edition, Vol. 1",
    volumes: [1, 2, 3],
  };
  await Promise.all(
    [0, 1].map(() =>
      agent
        .post(`/api/manga/${id}/books`)
        .send({ books: [book] })
        .expect(200),
    ),
  );
  expect(await prisma.ownedBook.count({ where: { mangaId: id } })).toBe(1);
});

test("an app from before still saves its whole list", async () => {
  const { agent, id, owned } = await reader({ volumesOwned: 3 });
  await agent
    .put(`/api/manga/${id}/owned`)
    .send({ volumesOwned: null, ownedList: [1, 3] })
    .expect(200);
  expect(await owned()).toEqual([1, 3]);
});

const LINES = ["VIZBIG", "Definitive"].map((label) => ({
  key: label.toLowerCase(),
  kind: label === "VIZBIG" ? "omnibus" : "deluxe",
  label,
  books: [1, 2].map((n) => ({
    number: n,
    volumes: [n * 3 - 2, n * 3 - 1, n * 3],
    isbn13: null,
    title: `${NAME} ${label} Edition, Vol. ${n}`,
    listed: true,
  })),
}));
const withLines = () =>
  prisma.seriesVolumes.upsert({
    where: { key: editionsKey(NAME) },
    create: { key: editionsKey(NAME), volumes: LINES },
    update: { volumes: LINES, fetchedAt: new Date() },
  });

test("a scanned book isn't also recorded as the edition they collect", async () => {
  await withLines();
  const { id, change } = await reader({ edition: "definitive" });
  // a VIZBIG 1 scanned: its volumes, and its own name saved beside them
  await change([1, 2, 3], [], { named: true }).expect(200);
  expect(await prisma.ownedBook.count({ where: { mangaId: id } })).toBe(0);
  // the next ticked by hand is theirs, as before
  await change([4, 5, 6]).expect(200);
  expect(await prisma.ownedBook.count({ where: { mangaId: id } })).toBe(1);
});

test("a tap and its correction keep what was paid and who has it", async () => {
  await withLines();
  const { id, change } = await reader({
    edition: "definitive",
    volumesOwned: 3,
    books: {
      create: {
        edition: "omnibus",
        number: 1,
        title: `${NAME} VIZBIG Edition, Vol. 1`,
        volumes: [1, 2, 3],
        paidCents: 1999,
        lentTo: "Sam",
      },
    },
  });
  await change([], [2]).expect(200);
  await change([2]).expect(200);
  expect(await prisma.ownedBook.findMany({ where: { mangaId: id } })).toEqual([
    expect.objectContaining({ number: 1, paidCents: 1999, lentTo: "Sam" }),
  ]);
});

test("a merge keeps both entries' orders and all their notes", async () => {
  const { userId, agent, id } = await reader({
    volumesOwned: 2,
    orderedList: [3],
    description: "a".repeat(300),
  });
  const other = await prisma.manga.create({
    data: {
      userId,
      name: `${NAME} VIZBIG Edition`,
      ownedList: [5],
      orderedList: [4, 8],
      description: "b".repeat(300),
    },
  });
  await agent
    .post(`/api/manga/${id}/merge`)
    .send({ otherId: other.id })
    .expect(204);
  const merged = await prisma.manga.findUniqueOrThrow({ where: { id } });
  expect(merged.orderedList).toEqual([3, 4, 8]);
  expect(merged.description).toHaveLength(601);
});

test("deleted and brought back: what's ordered, lent and when come too", async () => {
  const { agent, id } = await reader({
    volumesOwned: 3,
    orderedList: [4, 5],
    description: "n".repeat(600),
    updatedAt: new Date("2026-03-01T10:00:00Z"),
    books: {
      create: {
        edition: "single",
        number: 1,
        volumes: [1],
        paidCents: 999,
        lentTo: "Sam",
        lentOn: new Date("2026-05-02"),
        createdAt: new Date("2026-04-01T00:00:00Z"),
      },
    },
  });
  const was = (await agent.get(`/api/manga/${id}`)).body.manga as Manga;
  const { books } = (await agent.get(`/api/manga/${id}/books`)).body;
  await agent.delete(`/api/manga/${id}`).expect(204);
  const { body } = await agent
    .post("/api/manga/restore")
    .send(restorable({ ...was, books }))
    .expect(201);
  const back = await prisma.manga.findUniqueOrThrow({
    where: { id: body.id },
    include: { books: true },
  });
  expect(back.orderedList).toEqual([4, 5]);
  expect(back.description).toHaveLength(600);
  expect(back.updatedAt.toISOString()).toBe("2026-03-01T10:00:00.000Z");
  expect(back.books).toEqual([
    expect.objectContaining({
      paidCents: 999,
      lentTo: "Sam",
      lentOn: new Date("2026-05-02"),
      createdAt: new Date("2026-04-01T00:00:00Z"),
    }),
  ]);
});
