// What a visitor to a series waits for (seriesVolumes): never a search that
// found nothing last time, once the series has a page. Attack on Titan took
// 30 seconds to open, waiting to hear again that nothing is sold as
// "Shingeki no Kyojin"
import { jest } from "@jest/globals";
import { pool } from "../../config/prisma.js";
import priceQueries from "../../models/priceQueries.js";
import {
  forgetFailedLookups,
  rebuildsDone,
  seriesVolumes,
} from "../../prices/seriesService.js";
import type { CatalogBook } from "../../prices/types.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const longAgo = () => Date.now() - 5 * DAY_MS;

const realFetch = globalThis.fetch;
let asked = 0;
// the catalog answers only when told to
let answer: () => void;

beforeEach(() => {
  asked = 0;
  forgetFailedLookups();
  const answered = new Promise<void>((resolve) => (answer = resolve));
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(priceQueries, "saveSeriesVolumes").mockResolvedValue(undefined);
  globalThis.fetch = (async () => {
    asked++;
    await answered;
    return new Response(JSON.stringify({ docs: [], items: [], numFound: 0 }), {
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
});
afterEach(async () => {
  answer();
  await rebuildsDone();
  globalThis.fetch = realFetch;
  jest.restoreAllMocks();
});
afterAll(() => pool.end());

const saved = (at: number, volumes: CatalogBook[]) =>
  jest
    .spyOn(priceQueries, "getSeriesVolumes")
    .mockResolvedValue({ at, volumes } as never);

// whether it answered without the catalog
const answersAtOnce = async (lookup: Promise<unknown>) => {
  const waited = Symbol();
  const first = await Promise.race([
    lookup,
    new Promise((resolve) => setTimeout(() => resolve(waited), 200)),
  ]);
  return first !== waited;
};

test("a name that found nothing last time doesn't hold up a page", async () => {
  saved(longAgo(), []);
  const lookup = seriesVolumes("Wait Test One", {
    hasPage: true,
    besides: true,
  });
  expect(await answersAtOnce(lookup)).toBe(true);
  expect(await lookup).toEqual({ volumes: [], incomplete: false });
  // and it's looked up again behind the page
  answer();
  await rebuildsDone();
  expect(asked).toBeGreaterThan(0);
});

test("nor does one never looked up, which is said", async () => {
  jest.spyOn(priceQueries, "getSeriesVolumes").mockResolvedValue(null as never);
  const lookup = seriesVolumes("Wait Test Two", {
    hasPage: true,
    besides: true,
  });
  expect(await answersAtOnce(lookup)).toBe(true);
  expect((await lookup).skipped).toBe(true);
  // (its turn with the catalog can come a moment later)
  answer();
  await rebuildsDone();
  expect(asked).toBeGreaterThan(0);
});

test("a series with no page yet is waited for: its books may be there now", async () => {
  saved(longAgo(), []);
  const lookup = seriesVolumes("Wait Test Three");
  expect(await answersAtOnce(lookup)).toBe(false);
  answer();
  await lookup;
});

test("the series' own name, never looked up, is waited for", async () => {
  jest.spyOn(priceQueries, "getSeriesVolumes").mockResolvedValue(null as never);
  const lookup = seriesVolumes("Wait Test Four", { hasPage: true });
  expect(await answersAtOnce(lookup)).toBe(false);
  answer();
  await lookup;
});
