// Books-A-Million's edition books kept between builds (prices/editionSource.ts
// storeBooksKey): only the background job asks the store, so every other
// build (a page's, or the job's when CJ fails) uses the books it last gave,
// and a rebuild never drops them. A failed CJ search is a half answer, and
// never put over a whole one. Real database, fake catalogs and CJ.
import config from "../../config/config.js";
import {
  editionLinesOf,
  editionsKey,
  halfAnswerKey,
  storeBooksKey,
} from "../../prices/editionSource.js";
import {
  getOmnibusIsbns,
  getSavedVolumeTitles,
  isKnownVolume,
} from "../../models/savedVolumes.js";
import { slugify } from "../../prices/stores/match.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const NAME = "Zzstore Books Manga";
const DAY = 24 * 60 * 60 * 1000;
const realFetch = globalThis.fetch;
const savedConfig = {
  GOOGLE_BOOKS_API_KEY: config.GOOGLE_BOOKS_API_KEY,
  CJ_API_TOKEN: config.CJ_API_TOKEN,
  CJ_COMPANY_ID: config.CJ_COMPANY_ID,
  CJ_BAM_ID: config.CJ_BAM_ID,
  CJ_WEBSITE_ID: config.CJ_WEBSITE_ID,
};
const isbn = (n: number) => `979888777000${n}`;

// the catalogs know omnibus 1 and 2; only the store has 3 (too new for them)
let cjUp = true;
let cjUsedUp = false;
let cjCalls = 0;
function fakeEveryone() {
  globalThis.fetch = (async (url: string | URL) => {
    const u = new URL(String(url));
    if (u.hostname === "ads.api.cj.com") {
      cjCalls++;
      if (cjUsedUp) return new Response("slow down", { status: 429 });
      if (!cjUp) return new Response("down", { status: 500 });
      const resultList = [
        {
          title: `${NAME} Omnibus, Vol. 3`,
          advertiserId: "bam",
          gtin: isbn(3),
          price: { amount: "19.99", currency: "USD" },
          salePrice: null,
          availability: "in stock",
          link: `https://www.booksamillion.com/p/${isbn(3)}`,
          linkCode: { clickUrl: "https://www.anrdoezrs.net/links/1/x" },
        },
      ];
      return new Response(
        JSON.stringify({ data: { products: { resultList } } }),
      );
    }
    if (u.hostname === "openlibrary.org") {
      const docs = [1, 2].map((n) => ({
        title: `${NAME} Omnibus, Vol. ${n}`,
        isbn: [isbn(n)],
        publisher: ["VIZ Media"],
        number_of_pages_median: 600,
      }));
      return new Response(JSON.stringify({ docs }));
    }
    if (u.hostname === "www.googleapis.com") {
      const items = [1, 2].map((n) => ({
        volumeInfo: {
          title: `${NAME} Omnibus, Vol. ${n}`,
          language: "en",
          publisher: "VIZ Media",
          pageCount: 600,
          industryIdentifiers: [{ type: "ISBN_13", identifier: isbn(n) }],
        },
      }));
      return new Response(JSON.stringify({ items }));
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
}

const keys = [editionsKey(NAME), halfAnswerKey(NAME), storeBooksKey(NAME)];
const saved = (key: string) =>
  prisma.seriesVolumes.findUnique({ where: { key } });
const age = (key: string, ms: number) =>
  prisma.seriesVolumes.update({
    where: { key },
    data: { fetchedAt: new Date(Date.now() - ms) },
  });
const isbnsIn = (lines: { books: { isbn13: string | null }[] }[]) =>
  lines.flatMap((line) => line.books.map((b) => b.isbn13)).filter(Boolean);

beforeEach(async () => {
  await emptyDb();
  await prisma.seriesVolumes.deleteMany({ where: { key: { in: keys } } });
  cjUp = true;
  cjUsedUp = false;
  cjCalls = 0;
  Object.assign(config, {
    GOOGLE_BOOKS_API_KEY: "test-key",
    CJ_API_TOKEN: "token",
    CJ_COMPANY_ID: "company",
    CJ_BAM_ID: "bam",
    CJ_WEBSITE_ID: "1",
  });
  fakeEveryone();
});
afterEach(() => {
  globalThis.fetch = realFetch;
  Object.assign(config, savedConfig);
});
afterAll(async () => {
  await prisma.seriesVolumes.deleteMany({ where: { key: { in: keys } } });
  await prisma.seriesInfo.deleteMany({ where: { slug: slugify(NAME) } });
  await closeDb();
});

test("a page's rebuild a week on keeps the store's book", async () => {
  // the background job: the store asked, its book kept
  const first = await editionLinesOf(NAME, [], true, true);
  expect(isbnsIn(first)).toContain(isbn(3));
  expect(await saved(storeBooksKey(NAME))).not.toBeNull();
  // a week and more on, a visitor opens the page: the store isn't asked
  await age(editionsKey(NAME), 8 * DAY);
  cjCalls = 0;
  const rebuilt = await editionLinesOf(NAME, [], true, false);
  expect(cjCalls).toBe(0);
  expect(isbnsIn(rebuilt)).toContain(isbn(3));
  expect(await saved(halfAnswerKey(NAME))).toBeNull();
});

test("a failed store search keeps the whole answer and asks again later", async () => {
  await editionLinesOf(NAME, [], true, true);
  await age(editionsKey(NAME), 8 * DAY);
  cjUp = false;
  const lines = await editionLinesOf(NAME, [], true, true);
  // the whole answer from before stands, the store's book in it
  expect(isbnsIn(lines)).toContain(isbn(3));
  // marked half: asked again in an hour, by the job or a page
  expect(await saved(halfAnswerKey(NAME))).not.toBeNull();
});

test("the first build with the store down still saves, as a half answer", async () => {
  cjUp = false;
  const lines = await editionLinesOf(NAME, [], true, true);
  expect(isbnsIn(lines)).not.toContain(isbn(3));
  expect(await saved(halfAnswerKey(NAME))).not.toBeNull();
});

test("the kept store books are never read as a series' volumes", async () => {
  await editionLinesOf(NAME, [], true, true);
  // the store's book is kept, wrapped
  expect(await saved(storeBooksKey(NAME))).not.toBeNull();
  const titles = await getSavedVolumeTitles();
  expect(titles.map((t) => t.isbn13)).not.toContain(isbn(3));
  // the scans that read every saved list, whatever its key
  expect(await isKnownVolume(isbn(3))).toBe(false);
  expect(await getOmnibusIsbns()).not.toContain(isbn(3));
});

test("without CJ's keys the store isn't asked, and its kept books stand", async () => {
  await editionLinesOf(NAME, [], true, true);
  await age(editionsKey(NAME), 8 * DAY);
  config.CJ_API_TOKEN = undefined;
  cjCalls = 0;
  const lines = await editionLinesOf(NAME, [], true, true);
  expect(cjCalls).toBe(0);
  expect(isbnsIn(lines)).toContain(isbn(3));
  // the kept books weren't wiped: a page after this still has them
  await age(editionsKey(NAME), 8 * DAY);
  expect(isbnsIn(await editionLinesOf(NAME, [], true, false))).toContain(
    isbn(3),
  );
});

test("CJ's day used up is a half answer too", async () => {
  await editionLinesOf(NAME, [], true, true);
  await age(editionsKey(NAME), 8 * DAY);
  cjUsedUp = true;
  const lines = await editionLinesOf(NAME, [], true, true);
  expect(isbnsIn(lines)).toContain(isbn(3));
  expect(await saved(halfAnswerKey(NAME))).not.toBeNull();
});

test("kept books a month old send the job back to the store, fresh lines or not", async () => {
  await editionLinesOf(NAME, [], true, true);
  await age(storeBooksKey(NAME), 31 * DAY);
  // a page doesn't ask the store: fresh lines are used as they are
  cjCalls = 0;
  await editionLinesOf(NAME, [], true, false);
  expect(cjCalls).toBe(0);
  // the job does
  await editionLinesOf(NAME, [], true, true);
  expect(cjCalls).toBe(1);
  const kept = await saved(storeBooksKey(NAME));
  expect(Date.now() - kept!.fetchedAt.getTime()).toBeLessThan(60_000);
});

test("kept books two months old aren't used: a book the store dropped goes", async () => {
  await editionLinesOf(NAME, [], true, true);
  await age(storeBooksKey(NAME), 61 * DAY);
  await age(editionsKey(NAME), 8 * DAY);
  const lines = await editionLinesOf(NAME, [], true, false);
  expect(isbnsIn(lines)).not.toContain(isbn(3));
});
