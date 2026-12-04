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
import { getSavedVolumeTitles } from "../../models/savedVolumes.js";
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
let cjCalls = 0;
function fakeEveryone() {
  globalThis.fetch = (async (url: string | URL) => {
    const u = new URL(String(url));
    if (u.hostname === "ads.api.cj.com") {
      cjCalls++;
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
  const titles = await getSavedVolumeTitles();
  expect(titles.map((t) => t.isbn13)).not.toContain(isbn(3));
});
