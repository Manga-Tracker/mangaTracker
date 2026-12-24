// A series' page made from what a catalog answers, start to finish: books
// named by the volumes they hold are its volumes, and books nothing could
// read are on the owner's Health page rather than quietly gone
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
import { volumesKey } from "../../prices/volumesKey.js";
import { closeDb, emptyDb } from "./testDb.js";

const PAIRS = "Zz Paired Books Test";
const ODD = "Zz Odd Books Test";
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
];

const realFetch = globalThis.fetch;
beforeEach(async () => {
  await emptyDb();
  for (const name of [PAIRS, ODD])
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
});

test("books nothing could read are noted for the owner", async () => {
  const page = await getSeriesWithVolumes(ODD);
  expect(page.volumes).toEqual([]);
  expect((await healthNow()).unread).toMatchObject([
    { name: ODD, titles: [`${ODD}: Part the First`] },
  ]);
});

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
});
