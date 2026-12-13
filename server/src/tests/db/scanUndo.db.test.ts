// A scan taken back off the shelf: the page's own steps (client/src/lib/
// scanUndo.ts) run against the real routes and a real database. Found by
// scanning as a collector would: two editions of the same volumes, and one
// undone. No catalog or store is called.
import request from "supertest";
import { app } from "../../app.js";
import { addBooks } from "../../models/bookQueries.js";
import userQueries from "../../models/userQueries.js";
import {
  takeBack,
  takeBackSeries,
  type Shelf,
} from "../../../../client/src/lib/scanUndo.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const PASSWORD = "a good password";
const VIZBIG = { isbn13: "9781421520544", volumes: [1, 2, 3] };
const DEFINITIVE = { isbn13: "9781974752584", volumes: [1, 2, 3] };

beforeEach(emptyDb);
afterAll(closeDb);

// signed in, with the shelf an undo reads and saves through the routes
const collector = async () => {
  const userId = (await userQueries.addUser("collector", PASSWORD))!;
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: "collector", password: PASSWORD })
    .expect(200);
  const shelf: Shelf = {
    ownedNow: async (id) => (await agent.get(`/api/manga/${id}`)).body.manga,
    setOwned: (id, owned) =>
      agent.put(`/api/manga/${id}/owned`).send(owned).expect(200),
    books: async (id) => (await agent.get(`/api/manga/${id}/books`)).body.books,
    removeBook: async (id, bookId) =>
      (await agent.delete(`/api/manga/${id}/books/${bookId}`).expect(200)).body,
    removeSeries: async (id) => {
      await agent.delete(`/api/manga/${id}`).expect(204);
    },
  };
  return { userId, shelf };
};

// Vagabond on the shelf with these volumes and books
const vagabond = (
  userId: number,
  ownedList: number[],
  books: { isbn13?: string; title: string; volumes: number[] }[],
) =>
  prisma.manga.create({
    data: {
      userId,
      name: "Vagabond",
      ownedList,
      books: {
        create: books.map((b) => ({
          ...b,
          edition: b.volumes.length > 1 ? "deluxe" : "single",
        })),
      },
    },
  });

const now = async (id: number) => {
  const manga = await prisma.manga.findUnique({
    where: { id },
    include: { books: true },
  });
  return (
    manga && {
      // a run from vol. 1 is saved as "up to" its last (ownedList.ts)
      owned: manga.ownedList.length ? manga.ownedList : manga.volumesOwned,
      books: manga.books.map((b) => b.title).sort(),
    }
  );
};

test("undoing one edition's book keeps the volumes another edition holds", async () => {
  const { userId, shelf } = await collector();
  const { id } = await vagabond(
    userId,
    [1, 2, 3],
    [
      { ...VIZBIG, title: "Vagabond (VIZBIG Edition), Vol. 1" },
      { ...DEFINITIVE, title: "Vagabond Definitive Edition, Vol. 1" },
      { title: "Vagabond, Vol. 2", volumes: [2] },
    ],
  );

  // the VIZBIG scan had put the series on the shelf
  await takeBackSeries(shelf, id, VIZBIG);

  expect(await now(id)).toEqual({
    owned: 3,
    books: ["Vagabond Definitive Edition, Vol. 1", "Vagabond, Vol. 2"],
  });
});

test("the series goes when the scanned book is all there is of it", async () => {
  const { userId, shelf } = await collector();
  const { id } = await vagabond(
    userId,
    [1, 2, 3],
    [{ ...VIZBIG, title: "Vagabond (VIZBIG Edition), Vol. 1" }],
  );

  await takeBackSeries(shelf, id, VIZBIG);

  expect(await now(id)).toBeNull();
});

test("a later scan's volume keeps the series, less the book undone", async () => {
  const { userId, shelf } = await collector();
  const { id } = await vagabond(
    userId,
    [1, 2, 3, 4],
    [
      { ...VIZBIG, title: "Vagabond (VIZBIG Edition), Vol. 1" },
      { title: "Vagabond, Vol. 4", volumes: [4] },
    ],
  );

  await takeBackSeries(shelf, id, VIZBIG);

  expect(await now(id)).toEqual({ owned: [4], books: ["Vagabond, Vol. 4"] });
});

test("a volume ticked by hand before the scan stays theirs", async () => {
  const { userId, shelf } = await collector();
  // vol. 2 was theirs; the VIZBIG scan added 1 and 3
  const { id } = await vagabond(
    userId,
    [1, 2, 3],
    [{ ...VIZBIG, title: "Vagabond (VIZBIG Edition), Vol. 1" }],
  );

  await takeBack(shelf, id, VIZBIG, [1, 3]);

  expect(await now(id)).toEqual({ owned: [2], books: [] });
});

test("a scan whose book was never saved still takes its volumes back", async () => {
  const { userId, shelf } = await collector();
  const { id } = await vagabond(
    userId,
    [1, 2, 3],
    [{ ...DEFINITIVE, title: "Vagabond Definitive Edition, Vol. 1" }],
  );

  // the VIZBIG's volumes are all held by the Definitive: nothing to take
  await takeBack(shelf, id, VIZBIG, [1, 2, 3]);

  expect(await now(id)).toEqual({
    owned: 3,
    books: ["Vagabond Definitive Edition, Vol. 1"],
  });
});

// fix: a Definitive saved by its barcode as "Vagabond, Vol. 8" before its
// edition was known. Scanned again it brings 22 to 24, and its undo took the
// 8 and left those three behind
test("a book saved as one volume, scanned again as an edition's, is put right and undone whole", async () => {
  const { userId, shelf } = await collector();
  const eighth = { isbn13: "9781974763023", volumes: [22, 23, 24] };
  const { id } = await vagabond(
    userId,
    [1, 8],
    [{ isbn13: eighth.isbn13, title: "Vagabond, Vol. 8", volumes: [8] }],
  );
  // as the scan saves it: the volumes, then the book
  await shelf.setOwned(id, { volumesOwned: 24, ownedList: [1, 8, 22, 23, 24] });
  await addBooks(id, [
    {
      isbn13: eighth.isbn13,
      edition: "deluxe",
      number: 8,
      title: "Vagabond Definitive Edition, Vol. 8",
      volumes: eighth.volumes,
    },
  ]);
  expect(await prisma.ownedBook.findMany({ where: { mangaId: id } })).toEqual([
    expect.objectContaining({
      edition: "deluxe",
      number: 8,
      title: "Vagabond Definitive Edition, Vol. 8",
      volumes: [22, 23, 24],
    }),
  ]);
  await takeBack(shelf, id, eighth, eighth.volumes);
  expect((await shelf.ownedNow(id)).ownedList).toEqual([1, 8]);
  expect(await shelf.books(id)).toEqual([]);
});

// a record that couldn't be put right (an older one of another edition)
test("an undo takes off what the scan put on, whatever its record held", async () => {
  const { userId, shelf } = await collector();
  const book = { isbn13: "9781685798024", volumes: [15, 16] };
  const { id } = await vagabond(
    userId,
    [1, 15, 16, 29, 30, 31],
    [{ isbn13: book.isbn13, title: "Omnibus", volumes: [29, 30, 31] }],
  );
  await takeBack(shelf, id, book, [15, 16]);
  expect((await shelf.ownedNow(id)).volumesOwned).toBe(1);
});
