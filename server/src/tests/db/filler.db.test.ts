// Background pricing (collector/filler.ts) with a real database and a fake
// eBay: it prices shelf volumes eBay has never looked at, owned ones first,
// a daily share at a time, and stays off when told to. eBay itself is never
// called: fetch is replaced.
import config from "../../config/config.js";
import {
  fillLabel,
  fillOne,
  fillQueue,
  popularQueue,
  resetFiller,
  staleQueue,
} from "../../collector/filler.js";
import { finalKey } from "../../prices/seriesCache.js";
import { forgetKnownVolumes } from "../../prices/service.js";
import priceQueries from "../../models/priceQueries.js";
import userQueries from "../../models/userQueries.js";
import { budgetLabel, resetEbaySync } from "../../prices/providers/ebay.js";
import { editionsKey, volumesKey } from "../../prices/volumesKey.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const SERIES = "Zzfiller Test Series";
const ISBN = (n: number) => `978199999100${n}`;
const book = (n: number) => ({
  isbn13: ISBN(n),
  title: `${SERIES}, Vol. ${n}`,
  authors: null,
  publisher: null,
  year: 2020,
  volume: n,
  coverUrl: "",
});

const realFetch = globalThis.fetch;
let searched: string[] = [];
const fakeEbay = () => {
  searched = [];
  globalThis.fetch = (async (url: string | URL) => {
    const u = String(url);
    if (u.includes("/oauth2/token"))
      return new Response(
        JSON.stringify({ access_token: "t", expires_in: 7200 }),
      );
    if (u.includes("/rate_limit")) return new Response("{}", { status: 500 });
    const q = new URL(u).searchParams.get("q") ?? "";
    searched.push(q);
    // one used copy, for the ISBN search only
    const items = /^\d{13}$/.test(q)
      ? [
          {
            title: `${SERIES}, Vol. ${Number(q.slice(-1))}`,
            conditionId: "3000",
            price: { value: "6.00", currency: "USD" },
            itemWebUrl: `https://www.ebay.com/itm/${q}`,
          },
        ]
      : [];
    return new Response(JSON.stringify({ itemSummaries: items }));
  }) as typeof fetch;
};

const saved = {
  PRICE_FILL: config.PRICE_FILL,
  PRICE_FILL_DAILY: config.PRICE_FILL_DAILY,
  EBAY_CLIENT_ID: config.EBAY_CLIENT_ID,
  EBAY_CLIENT_SECRET: config.EBAY_CLIENT_SECRET,
  COLLECTOR_TOOLS: config.COLLECTOR_TOOLS,
};
const clean = async () => {
  // every series' edition lists too: the queues take every edition's books,
  // and other test files leave theirs behind
  await prisma.seriesVolumes.deleteMany({
    where: { key: { endsWith: ":editions" } },
  });
  await prisma.seriesVolumes.deleteMany({
    where: {
      key: {
        in: [
          volumesKey(SERIES),
          editionsKey(SERIES),
          finalKey(SERIES),
          `v1:${SERIES.toLowerCase()}:final`,
        ],
      },
    },
  });
  await prisma.book.deleteMany({
    where: { isbn13: { in: [1, 2, 3, 4, 5, 6, 7, 9].map(ISBN) } },
  });
};

beforeEach(async () => {
  await emptyDb();
  await clean();
  resetFiller();
  resetEbaySync();
  Object.assign(config, {
    PRICE_FILL: "on",
    PRICE_FILL_DAILY: 160,
    EBAY_CLIENT_ID: "test-id",
    EBAY_CLIENT_SECRET: "test-secret",
    COLLECTOR_TOOLS: "on",
  });
  await priceQueries.saveSeriesVolumes(volumesKey(SERIES), [
    book(1),
    book(2),
    book(3),
    // a book in the list with no volume number: never priced in the background
    { ...book(9), title: `${SERIES} Official Guidebook`, volume: null },
  ]);
  // a reader owning vol 2: it goes first
  const userId = await userQueries.addUser("filler", "a good password");
  await prisma.manga.create({
    data: { userId: userId!, name: SERIES, ownedList: [2], volumesOwned: 2 },
  });
  fakeEbay();
});
afterEach(() => {
  globalThis.fetch = realFetch;
  Object.assign(config, saved);
});
afterAll(async () => {
  await clean();
  await closeDb();
});

test("the queue: numbered volumes eBay never looked at, owned ones first", async () => {
  // the guidebook (no volume number) isn't in it
  expect(await fillQueue()).toEqual([ISBN(2), ISBN(1), ISBN(3)]);
});

test("a volume on someone's To buy list goes before the shelves", async () => {
  const reader = await prisma.user.findFirstOrThrow();
  await prisma.book.create({
    data: { isbn13: ISBN(3), title: `${SERIES}, Vol. 3` },
  });
  await prisma.toBuy.create({ data: { userId: reader.id, isbn13: ISBN(3) } });
  expect(await fillQueue()).toEqual([ISBN(3), ISBN(2), ISBN(1)]);
});

test("an edition's books come after the shelves, once its series' list is final", async () => {
  const line = (isbns: string[]) => [
    {
      key: "vizbig",
      kind: "omnibus",
      label: "VIZBIG",
      books: isbns.map((isbn13, i) => ({
        number: i + 1,
        volumes: [i * 3 + 1, i * 3 + 2, i * 3 + 3],
        isbn13,
        title: null,
        listed: true,
      })),
    },
  ];
  // its edition lines, but no final list yet: an omnibus row could pass for
  // a volume (fillShared.ts editionBooks), so they wait
  await prisma.seriesVolumes.create({
    data: {
      key: editionsKey(SERIES),
      volumes: line(["9781999999200", ISBN(1)]),
    },
  });
  expect(await fillQueue()).toEqual([ISBN(2), ISBN(1), ISBN(3)]);
  // a final list from an older version doesn't settle it: still waiting
  await prisma.seriesVolumes.create({
    data: { key: `v1:${SERIES.toLowerCase()}:final`, volumes: [book(1)] },
  });
  expect(await fillQueue()).toEqual([ISBN(2), ISBN(1), ISBN(3)]);
  // the page built its final list: its edition books join, after the
  // shelves, and a book already queued isn't queued twice
  await prisma.seriesVolumes.create({
    data: { key: finalKey(SERIES), volumes: [book(1), book(2), book(3)] },
  });
  expect(await fillQueue()).toEqual([
    ISBN(2),
    ISBN(1),
    ISBN(3),
    "9781999999200",
  ]);
});

test("each run prices one volume as a page visit would, then moves on", async () => {
  expect(await fillOne()).toEqual({ isbn13: ISBN(2) });
  // saved like any eBay check: its price and the group's look
  const offers = await priceQueries.getCurrentOffers(ISBN(2));
  expect(offers.map((o) => [o.store, o.condition, o.priceCents])).toEqual([
    ["eBay", "used", 600],
  ]);
  expect((await priceQueries.getSourceChecks(ISBN(2))).has("ebay")).toBe(true);
  // its ISBN search, plus the two title searches
  expect(searched).toContain(ISBN(2));
  // looked at now: out of the queue once it's rebuilt
  resetFiller();
  expect(await fillQueue()).toEqual([ISBN(1), ISBN(3)]);
  expect(await fillOne()).toEqual({ isbn13: ISBN(1) });
});

test("the daily share stops it", async () => {
  config.PRICE_FILL_DAILY = 1;
  expect(await fillOne()).toEqual({ isbn13: ISBN(2) });
  expect(await fillOne()).toBe("done");
  const [row] = await prisma.$queryRaw<{ calls: number }[]>`
    SELECT calls FROM api_usage WHERE provider = ${fillLabel()}`;
  expect(row?.calls).toBe(1);
});

test("with eBay's calls used up for today, it waits", async () => {
  await priceQueries.markApiSpent(budgetLabel(), config.EBAY_DAILY_LIMIT);
  expect(await fillOne()).toBe("budget");
  expect(searched).toEqual([]);
});

test("off: by the switch, without eBay keys, or outside production by default", async () => {
  config.PRICE_FILL = "off";
  expect(await fillOne()).toBe("off");
  config.PRICE_FILL = "on";
  config.EBAY_CLIENT_ID = undefined;
  expect(await fillOne()).toBe("off");
  config.EBAY_CLIENT_ID = "test-id";
  config.PRICE_FILL = undefined;
  // the tests run as DEV
  expect(await fillOne()).toBe("off");
  config.COLLECTOR_TOOLS = "off";
  config.PRICE_FILL = "on";
  expect(await fillOne()).toBe("off");
  expect(searched).toEqual([]);
});

test("a background check stays out of the home page's recently checked", async () => {
  // a new copy too, so it would otherwise qualify for the row
  await fillOne();
  await priceQueries.saveCheck(
    ISBN(2),
    ["ebay", "fill"],
    new Map([
      [
        "ebay",
        [
          {
            store: "eBay",
            format: "print",
            condition: "new",
            priceCents: 999,
            currency: "USD",
            inStock: true,
            url: "https://www.ebay.com/itm/1",
          },
        ],
      ],
    ]),
  );
  const recent = await priceQueries.getRecentBestPrices(200);
  expect(recent.map((r) => r.isbn13.trim())).not.toContain(ISBN(2));
  // once someone opens it (a check without the mark), it shows
  await priceQueries.saveCheck(
    ISBN(2),
    ["ebay"],
    new Map([
      [
        "ebay",
        [
          {
            store: "eBay",
            format: "print",
            condition: "new",
            priceCents: 998,
            currency: "USD",
            inStock: true,
            url: "https://www.ebay.com/itm/2",
          },
        ],
      ],
    ]),
  );
});

test("another server pricing the same volume holds it: no second check", async () => {
  // another server holds the volume's lock for the length of this test
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  const other = prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`price-fill:${ISBN(2)}`}))`;
      await held;
    },
    { timeout: 20_000 },
  );
  await new Promise((r) => setTimeout(r, 200));
  expect(await fillOne()).toEqual({ isbn13: ISBN(2) });
  // it stood aside: nothing searched, nothing saved
  expect(searched).toEqual([]);
  expect((await priceQueries.getSourceChecks(ISBN(2))).has("ebay")).toBe(false);
  release();
  await other;
});

test("then priced volumes whose eBay look is over 3 days old, oldest first", async () => {
  const now = new Date();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
  for (const n of [1, 2, 3]) {
    await prisma.book.upsert({
      where: { isbn13: ISBN(n) },
      create: { isbn13: ISBN(n), title: `${SERIES}, Vol. ${n}` },
      update: {},
    });
  }
  await prisma.priceSourceCheck.createMany({
    data: [
      { isbn13: ISBN(1), source: "ebay", checkedAt: daysAgo(4) },
      { isbn13: ISBN(2), source: "ebay", checkedAt: daysAgo(10) },
      // looked at yesterday: still fresh
      { isbn13: ISBN(3), source: "ebay", checkedAt: daysAgo(1) },
    ],
  });
  expect(await staleQueue(now)).toEqual([ISBN(2), ISBN(1)]);
  // and a volume eBay has looked at lately isn't asked again
  expect(await fillQueue(now)).toEqual([]);
});

test("keeping fresh: To buy lists, then shelves, then pages a person opened, then the rest", async () => {
  const now = new Date();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
  // vol 2 is on the shelf; 4 to 7 are on nobody's
  const looks = [
    // on a To buy list
    { n: 4, days: 4 },
    { n: 2, days: 10 },
    // a person opened its page two days ago
    { n: 5, days: 4, openedAt: daysAgo(2) },
    // nobody has opened it: it waits until 5 days
    { n: 6, days: 4 },
    { n: 7, days: 6 },
  ];
  for (const { n, days, openedAt } of looks) {
    await prisma.book.upsert({
      where: { isbn13: ISBN(n) },
      create: { isbn13: ISBN(n), title: `${SERIES}, Vol. ${n}`, openedAt },
      update: { openedAt },
    });
    await prisma.priceSourceCheck.create({
      data: { isbn13: ISBN(n), source: "ebay", checkedAt: daysAgo(days) },
    });
  }
  const reader = await prisma.user.findFirstOrThrow();
  await prisma.toBuy.create({ data: { userId: reader.id, isbn13: ISBN(4) } });
  expect(await staleQueue(now)).toEqual([ISBN(4), ISBN(2), ISBN(5), ISBN(7)]);
});

test("opening a volume's page is remembered on its book, once an hour", async () => {
  await prisma.book.create({
    data: { isbn13: ISBN(5), title: `${SERIES}, Vol. 5` },
  });
  expect(await priceQueries.noteOpened(ISBN(5))).toBe(1);
  const book = await prisma.book.findUniqueOrThrow({
    where: { isbn13: ISBN(5) },
  });
  expect(book.openedAt).not.toBeNull();
  // asked again as the page loads: already noted
  expect(await priceQueries.noteOpened(ISBN(5))).toBe(0);
});

test("then the most popular series' unpriced volumes, in order, out now only", async () => {
  const slug = "zzfiller-test-series";
  await prisma.seriesInfo.upsert({
    where: { slug },
    create: {
      slug,
      info: { anilistId: -991, name: SERIES, popularityRank: 0, altNames: [] },
    },
    update: {
      info: { anilistId: -991, name: SERIES, popularityRank: 0, altNames: [] },
    },
  });
  await priceQueries.saveSeriesVolumes(volumesKey(SERIES), [
    book(2),
    book(1),
    // not out yet: not priced
    { ...book(3), published: "2999-01-01" },
  ]);
  forgetKnownVolumes();
  try {
    const queue = await popularQueue();
    const ours = queue.filter((i) => [1, 2, 3].map(ISBN).includes(i));
    expect(ours).toEqual([ISBN(1), ISBN(2)]);
  } finally {
    await prisma.seriesInfo.delete({ where: { slug } });
  }
});
