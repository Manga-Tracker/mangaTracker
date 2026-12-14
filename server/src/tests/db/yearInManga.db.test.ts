// /api/history/year, with a real database: only the reader's own shelf
import request from "supertest";
import { app } from "../../app.js";
import { prisma } from "../../config/prisma.js";
import bookQueries from "../../models/bookQueries.js";
import mangaQueries from "../../models/mangaQueries.js";
import userQueries from "../../models/userQueries.js";
import { closeDb, emptyDb } from "./testDb.js";

beforeEach(emptyDb);
afterAll(closeDb);

async function reader(name: string) {
  const id = (await userQueries.addUser(name, "a long password"))!;
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: name, password: "a long password" });
  return { agent, id };
}

test("a reader's year comes from their own shelf only", async () => {
  const me = await reader("reader");
  const other = await reader("other");
  const mine = await mangaQueries.addManga(me.id, {
    name: "Blue Box",
    status: false,
    volumesOwned: 2,
  });
  await mangaQueries.setBookmark(mine, 12);
  await mangaQueries.addManga(other.id, {
    name: "Berserk",
    status: false,
    volumesOwned: 41,
  });

  const res = await me.agent.get("/api/history/year");
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({
    year: new Date().getUTCFullYear(),
    volumesAdded: 2,
    seriesAdded: 1,
    chaptersRead: 12,
    shelf: { series: 1, volumes: 2 },
  });
  // a year before the history began is answered as this one
  const early = await me.agent.get("/api/history/year?year=1999");
  expect(early.body.year).toBe(new Date().getUTCFullYear());
});

test("signed out: refused", async () => {
  expect((await request(app).get("/api/history/year")).status).toBe(401);
});

// A box set bought to hold volumes they had already: none is ticked that
// year, and it still joins the year's heavyweights, the year it's recorded
test("a box set joins the year it's recorded; an imported one doesn't", async () => {
  const me = await reader("reader");
  const id = await mangaQueries.addManga(me.id, {
    name: "Demon Slayer: Kimetsu no Yaiba",
    status: false,
    volumesOwned: 23,
  });
  const volumes = Array.from({ length: 23 }, (_, i) => i + 1);
  const set = {
    isbn13: "9781974725953",
    edition: "boxset",
    number: null,
    title: "Demon Slayer Complete Box Set",
    volumes,
  };
  await bookQueries.addBooks(id, [set], { imported: true });
  const imported = await me.agent.get("/api/history/year");
  expect(imported.body.collector.editions).toEqual([]);

  await prisma.ownedBook.deleteMany({ where: { mangaId: id } });
  const saved = await me.agent.post(`/api/manga/${id}/books`).send({
    books: [set],
  });
  expect(saved.status).toBe(200);
  const res = await me.agent.get("/api/history/year");
  expect(res.body.collector.editions).toMatchObject([
    {
      series: "Demon Slayer: Kimetsu no Yaiba",
      label: "Box set",
      box: true,
      books: 1,
      firstVolume: 1,
      lastVolume: 23,
    },
  ]);
});

// A book is kept when one of its volumes is unticked, so ticking it again
// brings it back (isShown). Until then it's on no list, their year included:
// Vagabond's year said VIZBIG 5 to 12 while the shelf had 12 still to buy
test("a big book they unticked isn't in their year", async () => {
  const me = await reader("reader");
  const id = await mangaQueries.addManga(me.id, {
    name: "Vagabond",
    status: false,
  });
  const vizbig = (number: number, volumes: number[]) => ({
    edition: "omnibus",
    number,
    title: `Vagabond (VIZBIG Edition), Vol. ${number}`,
    isbn13: null,
    volumes,
  });
  // (the app ticks their volumes, then records the books)
  const owning = (ownedList: number[]) =>
    mangaQueries.setVolumesOwned(id, { volumesOwned: null, ownedList });
  await owning([1, 2, 3, 4, 5, 6]);
  await bookQueries.addBooks(id, [vizbig(1, [1, 2, 3]), vizbig(2, [4, 5, 6])]);
  const both = await me.agent.get("/api/history/year");
  expect(both.body.collector.editions).toMatchObject([{ books: 2, to: 2 }]);

  await owning([1, 2, 3]);
  const res = await me.agent.get("/api/history/year");
  expect(res.body.collector.editions).toMatchObject([
    { books: 1, from: 1, to: 1, firstVolume: 1, lastVolume: 3 },
  ]);
});
