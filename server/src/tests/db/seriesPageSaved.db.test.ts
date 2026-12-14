// A series with a page already, opened while one of its searches has never
// been done (seriesService.ts seriesVolumes): the page goes ahead, with the
// books it had, and the saved list every other part of the site reads
// (finalKey) isn't replaced by a shorter one. No catalog answers here
import { jest } from "@jest/globals";
import { prisma } from "../../config/prisma.js";
import priceQueries from "../../models/priceQueries.js";
import { finalKey } from "../../prices/seriesCache.js";
import {
  forgetFailedLookups,
  getSeriesWithVolumes,
  rebuildsDone,
  remember,
} from "../../prices/seriesService.js";
import type { CatalogBook } from "../../prices/types.js";
import { volumesKey } from "../../prices/volumesKey.js";
import { closeDb, emptyDb } from "./testDb.js";

const NAME = "Saved Page Test";
const book = (volume: number) =>
  ({
    volume,
    isbn13: `978142151914${volume}`,
    title: `${NAME}, Vol. ${volume}`,
    published: "2020-01-01",
  }) as CatalogBook;

const realFetch = globalThis.fetch;
beforeEach(async () => {
  await emptyDb();
  await prisma.seriesVolumes.deleteMany({
    where: { key: { startsWith: volumesKey(NAME) } },
  });
  forgetFailedLookups();
  jest.spyOn(console, "error").mockImplementation(() => {});
  globalThis.fetch = async () => {
    throw new Error("no catalog in this test");
  };
});
afterEach(async () => {
  await rebuildsDone();
  globalThis.fetch = realFetch;
  jest.restoreAllMocks();
});
afterAll(closeDb);

test("a search never done doesn't take books off the page, or off its saved list", async () => {
  // vols. 3 and 4 came from a search there's no answer saved for any more
  await priceQueries.saveSeriesVolumes(volumesKey(NAME), [book(1), book(2)]);
  const whole = [book(1), book(2), book(3), book(4)];
  await priceQueries.saveSeriesVolumes(finalKey(NAME), whole);

  const page = await getSeriesWithVolumes(NAME);
  expect(page.volumes.map((v) => v.volume)).toEqual([1, 2, 3, 4]);
  expect(page.incomplete).toBe(false);

  // (the list is saved behind the page)
  await new Promise((resolve) => setTimeout(resolve, 200));
  const saved = await priceQueries.getSeriesVolumes(finalKey(NAME));
  expect(saved!.volumes.map((v) => v.volume)).toEqual([1, 2, 3, 4]);
});

test("nor does one that failed, the next time the page is opened", async () => {
  // (a name of its own: answers are kept in memory)
  const OTHER = `${NAME} Two`;
  await priceQueries.saveSeriesVolumes(volumesKey(OTHER), [book(1), book(2)]);
  const whole = [book(1), book(2), book(3), book(4)];
  await priceQueries.saveSeriesVolumes(finalKey(OTHER), whole);
  // Google's day is used up: remembered as failed, so it isn't asked again
  remember(`${volumesKey(OTHER)}:google`, { volumes: [], incomplete: true });

  const page = await getSeriesWithVolumes(OTHER);
  expect(page.volumes.map((v) => v.volume)).toEqual([1, 2, 3, 4]);
  await new Promise((resolve) => setTimeout(resolve, 200));
  const saved = await priceQueries.getSeriesVolumes(finalKey(OTHER));
  expect(saved!.volumes.map((v) => v.volume)).toEqual([1, 2, 3, 4]);
});

// Temppal is sold as Overgeared: with AniList down its other names aren't
// known, and nothing is listed under its own
test("every search empty, with a page saved: its books, not 'no such series'", async () => {
  const THIRD = `${NAME} Three`;
  await priceQueries.saveSeriesVolumes(volumesKey(THIRD), []);
  await priceQueries.saveSeriesVolumes(`${volumesKey(THIRD)}:google`, []);
  await priceQueries.saveSeriesVolumes(finalKey(THIRD), [book(1), book(2)]);

  const page = await getSeriesWithVolumes(THIRD);
  expect(page.volumes.map((v) => v.volume)).toEqual([1, 2]);
});
