// eBay's daily call budget (prices/providers/ebay.ts): counted in api_usage,
// a row a day. eBay itself is never called: fetch is replaced
import { jest } from "@jest/globals";
import config from "../../config/config.js";
import {
  budgetLabel,
  ebayCallsLeft,
  ebayDay,
  resetEbaySync,
  searchEbay,
  searchFilter,
} from "../../prices/providers/ebay.js";
import { SearchesUsedUp } from "../../prices/providers/serpapiKeys.js";
import { monthOf } from "./testClock.js";
import { closeDb, prisma } from "./testDb.js";

const label = budgetLabel;
// (the month is eBay's Pacific day's, as the app counts it)
const setUsed = (calls: number) =>
  prisma.$executeRaw`
    INSERT INTO api_usage (provider, month, calls)
    VALUES (${label()}, ${monthOf(ebayDay())}::date, ${calls})
    ON CONFLICT (provider, month) DO UPDATE SET calls = ${calls}`;
const used = async () =>
  (
    await prisma.$queryRaw<{ calls: number }[]>`
      SELECT calls FROM api_usage WHERE provider = ${label()}`
  )[0]?.calls ?? 0;
const clear = () =>
  prisma.$executeRaw`DELETE FROM api_usage WHERE provider = ${label()}`;

const realFetch = globalThis.fetch;
let searches: string[] = [];
// eBay's own count of today's calls, as its rate-limit API gives it
let ebaysCount: number | null = null;
// when eBay's daily window resets: by default, the coming midnight Pacific
let ebaysReset: string | null = null;
// (the real one, to within 15 minutes: a fixed few hours ahead would land on
// the next day's window when the tests run late in the Pacific evening)
const pacificDay = (t: number) =>
  new Date(t).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const nextPacificMidnight = () => {
  const today = pacificDay(Date.now());
  let t = Date.now();
  while (pacificDay(t) === today) t += 15 * 60_000;
  return new Date(t).toISOString();
};
let filters: string[] = [];
const fakeEbay = (status = 200) => {
  searches = [];
  filters = [];
  globalThis.fetch = (async (url: string | URL) => {
    const u = String(url);
    if (u.includes("/oauth2/token"))
      return new Response(
        JSON.stringify({ access_token: "t", expires_in: 7200 }),
      );
    if (u.includes("/rate_limit"))
      return ebaysCount === null
        ? new Response("{}", { status: 500 })
        : new Response(
            JSON.stringify({
              rateLimits: [
                {
                  resources: [
                    {
                      name: "buy.browse",
                      rates: [
                        // a short window first, as eBay may list it
                        { count: 1, timeWindow: 300 },
                        {
                          count: ebaysCount,
                          timeWindow: 86_400,
                          reset: ebaysReset ?? nextPacificMidnight(),
                        },
                      ],
                    },
                  ],
                },
              ],
            }),
          );
    searches.push(new URL(u).searchParams.get("q") ?? "");
    filters.push(new URL(u).searchParams.get("filter") ?? "");
    return new Response(JSON.stringify({ itemSummaries: [] }), { status });
  }) as typeof fetch;
};

beforeEach(async () => {
  await clear();
  ebaysCount = null;
  ebaysReset = null;
  resetEbaySync();
});
afterEach(() => {
  globalThis.fetch = realFetch;
});
afterAll(async () => {
  await clear();
  await closeDb();
});

const search = () =>
  searchEbay(
    "9781974710027",
    "Jujutsu Kaisen, Vol. 1",
    "US",
    AbortSignal.timeout(5000),
  );

// two searches a volume: its ISBN and its title. Box sets are the series
// scan's to find (boxSetScan.ts), not every volume's
test("each search takes one call from today's count", async () => {
  fakeEbay();
  await search();
  expect(searches).toHaveLength(2);
  expect(await used()).toBe(2);
});

test("every search names where the copy ships to, in its own country", async () => {
  fakeEbay();
  await search();
  expect(filters).toEqual([searchFilter("US"), searchFilter("US")]);
  expect(filters[0]).toContain("deliveryPostalCode:66101");
  fakeEbay();
  await searchEbay(
    "9781974710027",
    "Jujutsu Kaisen, Vol. 1",
    "CA",
    AbortSignal.timeout(5000),
  );
  expect(filters.length).toBeGreaterThan(0);
  for (const filter of filters) expect(filter).toBe(searchFilter("CA"));
  expect(filters[0]).toContain("deliveryPostalCode:M5V2T6");
});

test("with today's calls used up, eBay isn't asked at all", async () => {
  await setUsed(config.EBAY_DAILY_LIMIT);
  fakeEbay();
  await expect(search()).rejects.toBeInstanceOf(SearchesUsedUp);
  expect(searches).toEqual([]);
  expect(await ebayCallsLeft()).toBe(false);
});

test("past 80%, only the ISBN search runs", async () => {
  await setUsed(Math.floor(config.EBAY_DAILY_LIMIT * 0.8));
  fakeEbay();
  await search();
  expect(searches).toEqual(["9781974710027"]);
});

test("a 429 from eBay marks the day used up", async () => {
  fakeEbay(429);
  jest.spyOn(console, "warn").mockImplementation(() => {});
  await expect(search()).rejects.toBeInstanceOf(SearchesUsedUp);
  expect(await used()).toBeGreaterThanOrEqual(config.EBAY_DAILY_LIMIT);
  expect(await ebayCallsLeft()).toBe(false);
});

test("eBay's own count of today's calls raises ours (other places use the same keys)", async () => {
  ebaysCount = config.EBAY_DAILY_LIMIT;
  fakeEbay();
  await expect(search()).rejects.toBeInstanceOf(SearchesUsedUp);
  expect(searches).toEqual([]);
});

test("if eBay's count can't be read, ours goes on alone", async () => {
  fakeEbay();
  await search();
  expect(searches).toHaveLength(2);
});

test("a count from a daily window that isn't today's is ignored", async () => {
  // a window resetting a day and a half from now belongs to another day
  ebaysCount = config.EBAY_DAILY_LIMIT;
  ebaysReset = new Date(Date.now() + 36 * 60 * 60 * 1000).toISOString();
  fakeEbay();
  await search();
  expect(searches).toHaveLength(2);
});

test("a 429 with calls left on eBay's daily count fails the search, not the day", async () => {
  ebaysCount = 100;
  fakeEbay(429);
  await expect(search()).rejects.toBeInstanceOf(SearchesUsedUp);
  expect(await ebayCallsLeft()).toBe(true);
});
