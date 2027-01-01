// A series added as an edition (the add form's "Edition"): saved as it, with
// the books of it they ticked theirs by name, as ones ticked on the series
// page are (tickedBooks.db.test.ts). Through the real routes and a real
// database; AniList is never reached.
import request from "supertest";
import { app } from "../../app.js";
import userQueries from "../../models/userQueries.js";
import { editionsKey } from "../../prices/editionSource.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const NAME = "Vagabond";
const book = (label: string, number: number, published?: string) => ({
  number,
  volumes: [number * 3 - 2, number * 3 - 1, number * 3],
  isbn13: null,
  title: `${NAME} ${label} Edition, Vol. ${number}`,
  listed: true,
  ...(published ? { published } : {}),
});
const LINES = [
  {
    key: "vizbig",
    kind: "omnibus",
    label: "VIZBIG",
    books: [
      book("VIZBIG", 1),
      book("VIZBIG", 2),
      book("VIZBIG", 3, "2099-01-01"),
    ],
  },
  {
    key: "definitive",
    kind: "deluxe",
    label: "Definitive",
    books: [1, 2].map((n) => book("Definitive", n)),
  },
];

const realFetch = globalThis.fetch;
let agent: ReturnType<typeof request.agent>;
// (sign-ins are limited to 10 in 5 minutes)
beforeEach(async () => {
  await emptyDb();
  globalThis.fetch = () => Promise.reject(new Error("no network"));
  await userQueries.addUser("adder", "a good password");
  agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: "adder", password: "a good password" })
    .expect(200);
  await prisma.seriesVolumes.upsert({
    where: { key: editionsKey(NAME) },
    create: { key: editionsKey(NAME), volumes: LINES },
    update: { volumes: LINES, fetchedAt: new Date() },
  });
});
afterAll(async () => {
  globalThis.fetch = realFetch;
  await closeDb();
});

const add = async (body: object) => {
  const res = await agent
    .post("/api/manga")
    .send({ name: NAME, status: false, ...body })
    .expect(201);
  const id = res.body.id as number;
  const books = (await agent.get(`/api/manga/${id}/books`)).body.books as {
    label: string | null;
    number: number;
    volumes: number[];
  }[];
  return {
    id,
    manga: await prisma.manga.findUniqueOrThrow({ where: { id } }),
    books: books.map((b) => `${b.label} ${b.number}: ${b.volumes.join(",")}`),
  };
};

test("added as VIZBIG: saved as it, its whole books recorded by name", async () => {
  // vols 1-3 are a book, 4-5 only part of one
  const { manga, books } = await add({ edition: "vizbig", volumesOwned: 5 });
  expect(manga.edition).toBe("vizbig");
  expect(manga.volumesOwned).toBe(5);
  expect(books).toEqual(["VIZBIG 1: 1,2,3"]);
});

test("a book still to come isn't recorded, nor one saved by its own name", async () => {
  const { books } = await add({
    edition: "vizbig",
    volumesOwned: 9,
    named: [1, 2, 3],
  });
  expect(books).toEqual(["VIZBIG 2: 4,5,6"]);
});

test("without one, or as single volumes, nothing is recorded", async () => {
  const plain = await add({ volumesOwned: 6 });
  expect(plain.manga.edition).toBeNull();
  expect(plain.books).toEqual([]);
  await prisma.manga.delete({ where: { id: plain.id } });
  const singles = await add({ edition: "singles", volumesOwned: 6 });
  expect(singles.manga.edition).toBe("singles");
  expect(singles.books).toEqual([]);
});

test("a light novel has no edition; one the series hasn't got still adds it", async () => {
  const novel = await add({
    edition: "vizbig",
    lightNovel: true,
    volumesOwned: 3,
  });
  expect(novel.manga.edition).toBeNull();
  expect(novel.books).toEqual([]);
  const gone = await add({ edition: "nosuchline", volumesOwned: 3 });
  expect(gone.books).toEqual([]);
  await agent
    .post("/api/manga")
    .send({ name: "Other", status: false, edition: "not a key!" })
    .expect(400);
});

test("an edition that isn't words is refused, never an error", async () => {
  for (const edition of [5, true, ["vizbig"]])
    await agent
      .post("/api/manga")
      .send({ name: "Vagabond", status: false, edition })
      .expect(400);
});

test("editing the series afterwards leaves its edition as it is", async () => {
  const { id } = await add({ edition: "definitive", volumesOwned: 3 });
  await agent
    .put(`/api/manga/${id}`)
    .send({ name: NAME, status: false, volumesOwned: 3, ownedList: [] })
    .expect(204);
  const after = await prisma.manga.findUniqueOrThrow({ where: { id } });
  expect(after.edition).toBe("definitive");
});
