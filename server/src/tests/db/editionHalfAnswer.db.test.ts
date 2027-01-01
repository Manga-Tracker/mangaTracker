// Edition lines built while a catalog wasn't answering (prices/editionSource.ts):
// saved, so the shelf shows them too, with a marker to ask again in an hour;
// never put over a whole answer saved before. With a real database and fake
// catalogs: Open Library is the one that's down.
import { jest } from "@jest/globals";
import config from "../../config/config.js";
import {
  editionLinesOf,
  editionsKey,
  halfAnswerKey,
  OWN_BOOKS_FROM,
} from "../../prices/editionSource.js";
import { editionQueue } from "../../collector/editionFiller.js";
import { slugify } from "../../prices/stores/match.js";
import { closeDb, prisma } from "./testDb.js";

const NAME = "Zzhalf Answer Manga";
const HOUR = 60 * 60 * 1000;
const realFetch = globalThis.fetch;
const savedConfig = { GOOGLE_BOOKS_API_KEY: config.GOOGLE_BOOKS_API_KEY };

let openLibraryUp = false;
let googleUp = true;
let calls = 0;
// Google: two omnibus books. Open Library: down, or one more book
function fakeCatalogs() {
  globalThis.fetch = (async (url: string | URL) => {
    const u = new URL(String(url));
    calls++;
    if (u.hostname === "openlibrary.org") {
      if (!openLibraryUp) return new Response("down", { status: 500 });
      const docs = [1, 2, 3].map((n) => ({
        title: `${NAME} Omnibus, Vol. ${n}`,
        isbn: [`978142159990${n}`],
        publisher: ["VIZ Media"],
        number_of_pages_median: 600,
      }));
      return new Response(JSON.stringify({ docs }));
    }
    if (u.hostname === "www.googleapis.com") {
      if (!googleUp) return new Response("down", { status: 500 });
      const items = [1, 2].map((n) => ({
        volumeInfo: {
          title: `${NAME} Omnibus, Vol. ${n}`,
          language: "en",
          publisher: "VIZ Media",
          pageCount: 600,
          industryIdentifiers: [
            { type: "ISBN_13", identifier: `978142159990${n}` },
          ],
        },
      }));
      return new Response(JSON.stringify({ items }));
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
}

const clean = () =>
  prisma.seriesVolumes.deleteMany({
    where: { key: { in: [editionsKey(NAME), halfAnswerKey(NAME)] } },
  });
const saved = (key: string) =>
  prisma.seriesVolumes.findUnique({ where: { key } });
const age = (key: string, ms: number) =>
  prisma.seriesVolumes.update({
    where: { key },
    data: { fetchedAt: new Date(Date.now() - ms) },
  });
const booksIn = (lines: { books: unknown[] }[]) =>
  lines.reduce((n, line) => n + line.books.length, 0);

beforeEach(async () => {
  await clean();
  openLibraryUp = false;
  googleUp = true;
  calls = 0;
  // a key, so Google is one of the catalogs asked
  Object.assign(config, { GOOGLE_BOOKS_API_KEY: "test-key" });
  fakeCatalogs();
});
afterEach(() => {
  globalThis.fetch = realFetch;
  Object.assign(config, savedConfig);
});
afterAll(async () => {
  await clean();
  await prisma.seriesInfo.deleteMany({ where: { slug: slugify(NAME) } });
  await closeDb();
});

test("a half answer is saved, so the shelf has it too, and marked", async () => {
  const lines = await editionLinesOf(NAME, []);
  expect(booksIn(lines)).toBe(2);
  expect(await saved(editionsKey(NAME))).not.toBeNull();
  expect(await saved(halfAnswerKey(NAME))).not.toBeNull();
  // within the hour: what's saved, nothing asked
  calls = 0;
  expect(booksIn(await editionLinesOf(NAME, []))).toBe(2);
  expect(calls).toBe(0);
});

test("an hour on it's asked again, and a whole answer clears the marker", async () => {
  await editionLinesOf(NAME, []);
  await age(halfAnswerKey(NAME), HOUR + 60_000);
  openLibraryUp = true;
  const lines = await editionLinesOf(NAME, []);
  expect(booksIn(lines)).toBe(3);
  expect(await saved(halfAnswerKey(NAME))).toBeNull();
  // now a whole answer: fresh for the week, nothing asked
  calls = 0;
  await editionLinesOf(NAME, []);
  expect(calls).toBe(0);
});

test("a whole answer saved before is never replaced by a half one", async () => {
  openLibraryUp = true;
  await editionLinesOf(NAME, []);
  // a week and more on, and Open Library down this time
  await age(editionsKey(NAME), 8 * 24 * HOUR);
  openLibraryUp = false;
  const lines = await editionLinesOf(NAME, []);
  expect(booksIn(lines)).toBe(3);
  const kept = (await saved(editionsKey(NAME)))?.volumes as {
    books: unknown[];
  }[];
  expect(booksIn(kept)).toBe(3);
  // and it's asked about again in an hour
  expect(await saved(halfAnswerKey(NAME))).not.toBeNull();
  // an hour on, still down: the whole answer is still kept
  await age(halfAnswerKey(NAME), HOUR + 60_000);
  expect(booksIn(await editionLinesOf(NAME, []))).toBe(3);
  const still = (await saved(editionsKey(NAME)))?.volumes as {
    books: unknown[];
  }[];
  expect(booksIn(still)).toBe(3);
});

test("the daily job picks up a half answer an hour on", async () => {
  await prisma.seriesInfo.upsert({
    where: { slug: slugify(NAME) },
    update: {},
    create: {
      slug: slugify(NAME),
      info: { name: NAME, anilistId: 990199, popularityRank: 900009 },
    },
  });
  await editionLinesOf(NAME, []);
  const waiting = async () =>
    (await editionQueue()).some((series) => series.name === NAME);
  expect(await waiting()).toBe(false);
  await age(halfAnswerKey(NAME), HOUR + 60_000);
  expect(await waiting()).toBe(true);
});

// A line saved before the series' own books were vouched for lacks its
// 979-8 ones (editionSource.ts missesOwnBooks): built again, and only once
describe("a line that lacks the series' own 979-8 books", () => {
  // (past the catalogs' three books, which hold vols 1–6)
  const own = [7, 8, 9, 10].map((volume) => {
    const book = Math.ceil(volume / 2);
    return {
      volume,
      title: `${NAME}, Book ${book}`,
      isbn13: `979888843054${book}`,
      inBook: { book, from: book * 2 - 1, to: book * 2 },
    };
  }) as unknown as Parameters<typeof editionLinesOf>[1];
  const OWN_ISBNS = ["9798888430544", "9798888430545"];
  const ownIn = (lines: { books: { isbn13?: string | null }[] }[]) =>
    lines
      .flatMap((line) => line.books.map((book) => book.isbn13))
      .filter((isbn) => isbn?.startsWith("9798"))
      .sort();
  const savedLines = async () =>
    ((await saved(editionsKey(NAME)))?.volumes ?? []) as unknown as {
      books: { isbn13?: string | null }[];
    }[];
  const savedBefore = () =>
    prisma.seriesVolumes.update({
      where: { key: editionsKey(NAME) },
      data: { fetchedAt: new Date(OWN_BOOKS_FROM - 60_000) },
    });

  test("is built again on the next visit, then left alone", async () => {
    openLibraryUp = true;
    await editionLinesOf(NAME, []);
    await savedBefore();
    // without the series' own books nothing is missing: nothing asked (the
    // clock set just after, as a line is asked about again after a week)
    calls = 0;
    const clock = jest.spyOn(Date, "now").mockReturnValue(OWN_BOOKS_FROM);
    try {
      await editionLinesOf(NAME, []);
    } finally {
      clock.mockRestore();
    }
    expect(calls).toBe(0);
    // with them it's asked about, and saved anew
    await editionLinesOf(NAME, own);
    expect(calls).toBeGreaterThan(0);
    const at = (await saved(editionsKey(NAME)))!.fetchedAt.getTime();
    expect(at).toBeGreaterThanOrEqual(OWN_BOOKS_FROM);
    calls = 0;
    // and it has them now, as what's saved does
    expect(ownIn(await editionLinesOf(NAME, own))).toEqual(OWN_ISBNS);
    expect(calls).toBe(0);
    expect(ownIn(await savedLines())).toEqual(OWN_ISBNS);
    // a crawler's visit reads the same, nothing asked
    expect(ownIn(await editionLinesOf(NAME, own, false))).toEqual(OWN_ISBNS);
    expect(calls).toBe(0);
  });

  test("a crawler's visit never builds it: what's saved, as it is", async () => {
    openLibraryUp = true;
    await editionLinesOf(NAME, []);
    await savedBefore();
    calls = 0;
    expect(ownIn(await editionLinesOf(NAME, own, false))).toEqual([]);
    expect(calls).toBe(0);
  });

  test("a half answer that has them and all it had is taken over the whole one", async () => {
    openLibraryUp = true;
    await editionLinesOf(NAME, []);
    await savedBefore();
    // Google down: Open Library's three books again, and the series' own
    googleUp = false;
    const lines = await editionLinesOf(NAME, own);
    expect(ownIn(lines)).toEqual(OWN_ISBNS);
    expect(booksIn(lines)).toBeGreaterThanOrEqual(3 + OWN_ISBNS.length);
    expect(ownIn(await savedLines())).toEqual(OWN_ISBNS);
    // still a half answer: asked again in an hour, not before
    expect(await saved(halfAnswerKey(NAME))).not.toBeNull();
    calls = 0;
    await editionLinesOf(NAME, own);
    expect(calls).toBe(0);
  });

  test("a half answer with fewer of its books leaves the whole one, and waits its hour", async () => {
    openLibraryUp = true;
    await editionLinesOf(NAME, []);
    await savedBefore();
    // Open Library down: Google has two of its three books
    openLibraryUp = false;
    const kept = await editionLinesOf(NAME, own);
    expect(calls).toBeGreaterThan(0);
    expect(booksIn(kept)).toBe(3);
    expect(ownIn(kept)).toEqual([]);
    calls = 0;
    await editionLinesOf(NAME, own);
    await editionLinesOf(NAME, own);
    expect(calls).toBe(0);
    // the hour up and Open Library back: built with them
    await age(halfAnswerKey(NAME), HOUR + 60_000);
    openLibraryUp = true;
    expect(ownIn(await editionLinesOf(NAME, own))).toEqual(OWN_ISBNS);
  });
});
