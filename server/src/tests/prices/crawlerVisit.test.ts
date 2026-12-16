// A search engine's visit to a series (crawlerVisit.ts): what's saved, and
// never a catalog lookup. Applebot's crawl of 240 series pages used up
// Google's day of lookups and set AniList turning us away
import { jest } from "@jest/globals";
import type { Request, Response } from "express";
import { pool } from "../../config/prisma.js";
import priceQueries from "../../models/priceQueries.js";
import {
  asCrawlerVisit,
  inCrawlerVisit,
  markCrawlerVisits,
} from "../../prices/crawlerVisit.js";
import {
  forgetFailedLookups,
  rebuildsDone,
  seriesVolumes,
} from "../../prices/seriesService.js";
import { isAniListWait } from "../../prices/sources/anilist.js";
import type { CatalogBook } from "../../prices/types.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const realFetch = globalThis.fetch;
let asked = 0;

beforeEach(() => {
  asked = 0;
  forgetFailedLookups();
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(priceQueries, "saveSeriesVolumes").mockResolvedValue(undefined);
  globalThis.fetch = (async () => {
    asked++;
    return new Response(JSON.stringify({ docs: [], items: [], numFound: 0 }), {
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
});
afterEach(async () => {
  await rebuildsDone();
  globalThis.fetch = realFetch;
  jest.restoreAllMocks();
});
afterAll(() => pool.end());

const book = (volume: number) =>
  ({
    isbn13: `978000000000${volume}`,
    volume,
    title: `Test ${volume}`,
  }) as CatalogBook;

const saved = (at: number, volumes: CatalogBook[]) =>
  jest
    .spyOn(priceQueries, "getSeriesVolumes")
    .mockResolvedValue({ at, volumes } as never);

test("a crawler gets a list past its time, with no lookup behind it", async () => {
  saved(Date.now() - 5 * DAY_MS, [book(1), book(2)]);
  const list = await asCrawlerVisit(() => seriesVolumes("Crawler Test One"));
  expect(list).toEqual({ volumes: [book(1), book(2)], incomplete: false });
  await rebuildsDone();
  expect(asked).toBe(0);
});

test("a crawler on a series never looked up asks no catalog", async () => {
  jest.spyOn(priceQueries, "getSeriesVolumes").mockResolvedValue(null as never);
  const list = await asCrawlerVisit(() =>
    seriesVolumes("Crawler Test Two", { google: true }),
  );
  // skipped: the page's saved list stands in, and nothing is saved over it
  expect(list).toEqual({ volumes: [], incomplete: false, skipped: true });
  await rebuildsDone();
  expect(asked).toBe(0);
});

test("a person's visit still rebuilds a list past its time", async () => {
  saved(Date.now() - 5 * DAY_MS, [book(1)]);
  await seriesVolumes("Crawler Test Three");
  await rebuildsDone();
  expect(asked).toBeGreaterThan(0);
});

test("the middleware marks a crawler's request, and only a crawler's", () => {
  const seen = (userAgent: string) => {
    let crawler: boolean | undefined;
    const req = { get: () => userAgent } as unknown as Request;
    markCrawlerVisits(req, {} as Response, () => {
      crawler = inCrawlerVisit();
    });
    return crawler;
  };
  expect(
    seen(
      "Mozilla/5.0 (Macintosh) Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)",
    ),
  ).toBe(true);
  expect(seen("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
  expect(seen("Mozilla/5.0 (Macintosh) Chrome/158.0.0.0 Safari/537.36")).toBe(
    false,
  );
  expect(inCrawlerVisit()).toBe(false);
});

test("AniList's own 429 counts as its wait, said once by the pause", () => {
  expect(isAniListWait(new Error("AniList responded 429"))).toBe(true);
  expect(
    isAniListWait(
      new Error("AniList responded 429 (waiting before asking again)"),
    ),
  ).toBe(true);
  expect(isAniListWait(new Error("AniList responded 500"))).toBe(false);
});
