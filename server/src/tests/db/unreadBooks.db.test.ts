// A series' page made from what a catalog answers, start to finish: books
// named by the volumes they hold stand in when it has no numbered volume
// (and only then), and books nothing could read are on the owner's Health
// page rather than quietly gone
import { jest } from "@jest/globals";
import { prisma } from "../../config/prisma.js";
import { healthNow } from "../../owner/health.js";
import { forgetUnread } from "../../prices/bookTitles.js";
import {
  forgetFailedLookups,
  getSeriesWithVolumes,
  rebuildsDone,
  TITLES_READ_FROM,
} from "../../prices/seriesService.js";
import priceQueries from "../../models/priceQueries.js";
import { asStoresNameIt, heldIn } from "../../prices/heldVolumes.js";
import { fetchProviders, getOrCreateBook } from "../../prices/volumeService.js";
import type { CatalogBook, Provider } from "../../prices/types.js";
import { finalKey, seriesVolumesCache } from "../../prices/seriesCache.js";
import { slugify } from "../../prices/stores/match.js";
import { volumesKey } from "../../prices/volumesKey.js";
import { closeDb, emptyDb } from "./testDb.js";

const PAIRS = "Zz Paired Books Test";
const ODD = "Zz Odd Books Test";
const MIXED = "Zz Mixed Books Test";
const doc = (title: string, isbn: string) => ({
  key: `/works/${isbn}`,
  title,
  isbn: [isbn],
  publisher: ["Seven Seas"],
});
const DOCS = [
  doc(`${PAIRS} Vol. 1-2`, "9781648274916"),
  doc(`${PAIRS} Vol. 3-4`, "9781648274954"),
  doc(`${ODD}: Part the First`, "9781648275074"),
  doc(`${MIXED} Vol. 1-2`, "9781638587385"),
  doc(`${MIXED}, Vol. 1`, "9781685795030"),
  doc(`${MIXED} Vol. 3-4`, "9781638583241"),
];

const realFetch = globalThis.fetch;
beforeEach(async () => {
  await emptyDb();
  for (const name of [PAIRS, ODD, MIXED])
    await prisma.seriesVolumes.deleteMany({
      where: { key: { startsWith: volumesKey(name) } },
    });
  forgetFailedLookups();
  forgetUnread();
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "warn").mockImplementation(() => {});
  // Open Library's search answers; nothing else does
  globalThis.fetch = async (input) => {
    if (!String(input).startsWith("https://openlibrary.org/search.json"))
      throw new Error("only the search answers in this test");
    return Response.json({ docs: DOCS });
  };
});
afterEach(async () => {
  await rebuildsDone();
  globalThis.fetch = realFetch;
  jest.restoreAllMocks();
});
afterAll(closeDb);

test("books of two volumes each are the page's volumes", async () => {
  const page = await getSeriesWithVolumes(PAIRS);
  expect(page.volumes.map((v) => [v.volume, v.inBook?.book])).toEqual([
    [1, 1],
    [2, 1],
    [3, 2],
    [4, 2],
  ]);
  expect((await healthNow()).unread).toEqual([]);

  // "nothing" is never saved for the search, and the page's own list has
  // the books, so they outlast a restart with the catalog down
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(await priceQueries.getSeriesVolumes(volumesKey(PAIRS))).toBeNull();
  const saved = await priceQueries.getSeriesVolumes(finalKey(PAIRS));
  expect(saved!.volumes.map((v) => v.volume)).toEqual([1, 2, 3, 4]);
  // a price check learns from it which volumes a book holds
  const second = saved!.volumes.find((v) => v.volume === 3)!;
  expect(await heldIn(second)).toEqual({
    from: 3,
    to: 4,
    book: 2,
    byRun: true,
  });
  expect(await heldIn({ ...second, title: `${PAIRS}, Vol. 3` })).toBeNull();
  // and every price check, a visitor's or the background's, hands them to
  // its stores
  const book = (await getOrCreateBook(second.isbn13))!;
  expect(book.title).toBe(`${PAIRS}, Book 2`);
  for (const background of [false, true]) {
    let given: unknown;
    const store: Provider = {
      id: "ebay",
      store: "eBay",
      enabled: () => true,
      fetchOffers: async (_isbn, _signal, asked) => ((given = asked.held), []),
    };
    await fetchProviders(second.isbn13, book, [store], { background });
    expect(given).toEqual({ from: 3, to: 4, book: 2, byRun: true });
  }
  seriesVolumesCache.clear();
  forgetFailedLookups();
  globalThis.fetch = async () => {
    throw new Error("no catalog now");
  };
  const again = await getSeriesWithVolumes(PAIRS);
  expect(again.volumes.map((v) => v.volume)).toEqual([1, 2, 3, 4]);
}, 60_000);

test("a series with even one numbered volume is listed as it always was", async () => {
  const page = await getSeriesWithVolumes(MIXED);
  expect(page.volumes.map((v) => [v.volume, v.inBook ?? null])).toEqual([
    [1, null],
  ]);
  // and the owner is told its books of two hold more than it lists
  expect((await healthNow()).unread).toMatchObject([
    { name: MIXED, listed: 1 },
  ]);
}, 60_000);

test("books nothing could read are noted for the owner", async () => {
  const page = await getSeriesWithVolumes(ODD);
  expect(page.volumes).toEqual([]);
  expect((await healthNow()).unread).toMatchObject([
    { name: ODD, titles: [`${ODD}: Part the First`] },
  ]);
}, 60_000);

test("a search saved as empty before its books could be read is asked again", async () => {
  const SAVED = `${PAIRS} Saved`;
  DOCS.push(doc(`${SAVED} Vol. 1-2`, "9781638583240"));
  await prisma.seriesVolumes.create({
    data: {
      key: volumesKey(SAVED),
      volumes: [],
      fetchedAt: new Date(TITLES_READ_FROM - 60_000),
    },
  });
  const page = await getSeriesWithVolumes(SAVED);
  expect(page.volumes.map((v) => v.volume)).toEqual([1, 2]);
}, 60_000);

test("only a book its publisher names by its volumes is searched for by them", async () => {
  const entry = (isbn13: string, more: Partial<CatalogBook>) =>
    ({ isbn13, title: `${PAIRS}, Book 1`, volume: 1, ...more }) as CatalogBook;
  const two = { book: 1, from: 1, to: 2 };
  await priceQueries.saveSeriesVolumes(finalKey(PAIRS), [
    // stores name it by its number (Vinland Saga's)
    entry("9781648274916", { inBook: two }),
    // a whole manga in its one book (Solanin)
    entry("9781648274954", { inBook: two, standIn: true, whole: true }),
    // too many volumes for one book
    entry("9781648275074", { inBook: { book: 1, from: 1, to: 12 } }),
  ]);
  const held = (isbn13: string) =>
    heldIn({ isbn13, title: `${PAIRS}, Book 1` });
  expect(await held("9781648274916")).toEqual({ ...two, byRun: false });
  expect(await held("9781648274954")).toEqual({ ...two, byRun: false });
  expect(await held("9781648275074")).toBeNull();
  expect(await held("9781638587385")).toBeNull();
  // and the whole manga is known for one, with its author
  const whole = async (isbn13: string) =>
    (
      await asStoresNameIt({
        isbn13,
        title: `${PAIRS}, Book 1`,
        authors: "Jo Author",
      })
    ).whole;
  expect(await whole("9781648274954")).toEqual({ authors: "Jo Author" });
  expect(await whole("9781648274916")).toBeNull();
  // a one-volume manga's page is "…, Vol. 1": known for whole from there
  // too, with the catalog's author when the book's row has none
  await priceQueries.saveSeriesVolumes(finalKey(ODD), [
    {
      isbn13: "9781638583241",
      title: `${ODD}, Vol. 1`,
      volume: 1,
      authors: "Catalog Author",
      standIn: true,
    } as CatalogBook,
  ]);
  const first = (title: string) =>
    asStoresNameIt({ isbn13: "9781638583241", title });
  expect(await first(`${ODD}, Vol. 1`)).toEqual({
    held: null,
    whole: { authors: "Catalog Author" },
  });
  // and the series' own author beside it: a catalog's record can name the
  // author in Japanese only, and most shops say "by Tatsuki Fujimoto"
  const slug = slugify(ODD);
  await prisma.seriesInfo.deleteMany({ where: { slug } });
  await prisma.seriesInfo.create({
    data: { slug, info: { name: ODD, authors: ["Series Author"] } },
  });
  expect((await first(`${ODD}, Vol. 1`)).whole).toEqual({
    authors: "Catalog Author, Series Author",
  });
  await prisma.seriesInfo.deleteMany({ where: { slug } });
  // (a name ending in a number is looked up whole: "… 21, Vol. 1")
  const numbered = `${ODD} 21`;
  await prisma.seriesInfo.deleteMany({ where: { slug: slugify(numbered) } });
  await prisma.seriesInfo.create({
    data: {
      slug: slugify(numbered),
      info: { name: numbered, authors: ["Numbered Author"] },
    },
  });
  expect((await first(`${numbered}, Vol. 1`)).whole).toEqual({
    authors: "Catalog Author, Numbered Author",
  });
  await prisma.seriesInfo.deleteMany({ where: { slug: slugify(numbered) } });
  // (no other volume is ever looked up)
  expect(await first(`${ODD}, Vol. 2`)).toEqual({ held: null, whole: null });
}, 60_000);
