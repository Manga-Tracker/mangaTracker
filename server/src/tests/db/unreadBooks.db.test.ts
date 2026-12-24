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
import { heldIn } from "../../prices/heldVolumes.js";
import { finalKey, seriesVolumesCache } from "../../prices/seriesCache.js";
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
