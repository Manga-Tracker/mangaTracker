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

// Taken off the shelf, a book isn't shown anywhere in their year: a deleted
// series was still under Read most, in the title's line and on the cover;
// one emptied still counted as new; the milestone kept a volume since gone
test("a series they deleted is named nowhere in their year", async () => {
  const me = await reader("reader");
  const add = (name: string, volumesOwned: number) =>
    mangaQueries.addManga(me.id, { name, status: false, volumesOwned });
  const gone = await add("Gone Series", 3);
  const kept = await add("Blue Box", 2);
  await mangaQueries.setBookmark(gone, 90);
  await mangaQueries.setBookmark(kept, 12);
  const before = await me.agent.get("/api/history/year");
  expect(JSON.stringify(before.body)).toContain("Gone Series");

  expect((await me.agent.delete(`/api/manga/${gone}`)).status).toBeLessThan(
    300,
  );
  const { body } = await me.agent.get("/api/history/year");
  expect(JSON.stringify(body)).not.toContain("Gone Series");
  expect(body.topSeries).toMatchObject([{ name: "Blue Box", chapters: 12 }]);
  // it was read all the same: the total keeps it
  expect(body.chaptersRead).toBe(102);
});

test("volumes taken off leave the milestone and the new series too", async () => {
  const me = await reader("reader");
  await mangaQueries.addManga(me.id, {
    name: "One Piece",
    status: false,
    volumesOwned: 49,
  });
  const id = await mangaQueries.addManga(me.id, {
    name: "Blue Box",
    status: false,
    volumesOwned: 1,
  });
  const owning = (ownedList: number[]) =>
    mangaQueries.setVolumesOwned(id, { volumesOwned: null, ownedList });
  const year = async () => (await me.agent.get("/api/history/year")).body;
  expect(await year()).toMatchObject({
    seriesAdded: 2,
    collector: { milestone: { number: 50, series: "Blue Box" } },
  });
  await owning([]);
  const after = await year();
  expect(after).toMatchObject({ seriesAdded: 1, volumesAdded: 49 });
  expect(after.collector.newSeries).toEqual(["One Piece"]);
  expect(after.collector.milestone).toBeNull();
  expect(JSON.stringify(after)).not.toContain("Blue Box");
});

// A manga read by its volumes was called the "First light novel of the year":
// the page went by how the year was read, not by the book
test("the first book of the year is called what it is", async () => {
  const me = await reader("reader");
  const add = async (name: string, lightNovel: boolean) => {
    const id = await mangaQueries.addManga(me.id, {
      name,
      lightNovel,
      status: false,
    });
    await mangaQueries.setVolumesOwned(id, {
      volumesOwned: null,
      ownedList: [1],
    });
    return id;
  };
  const first = async () =>
    (await me.agent.get("/api/history/year")).body.collector.firstVolume;
  const manga = await add("Chainsaw Man", false);
  expect(await first()).toMatchObject({ volume: 1, lightNovel: false });
  // its light novel, under the same name, came later
  await add("Chainsaw Man", true);
  expect(await first()).toMatchObject({ lightNovel: false });
  // and with the manga gone, the light novel is the first
  await me.agent.delete(`/api/manga/${manga}`);
  expect(await first()).toMatchObject({ lightNovel: true });
});
