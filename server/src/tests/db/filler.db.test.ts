// Background pricing (collector/filler.ts) with a real database and a fake
// eBay: it prices shelf volumes eBay has never looked at, owned ones first,
// a daily share at a time, and stays off when told to. eBay itself is never
// called: fetch is replaced.
import config from "../../config/config.js";
import {
  fillCanadaLabel,
  fillLabel,
  dealsLabel,
  wantedLabel,
  watchedLabel,
  fillOne,
  fillCanadaOne,
  fillQueue,
  popularQueue,
  resetFiller,
  staleQueue,
} from "../../collector/filler.js";
import { finalKey } from "../../prices/seriesCache.js";
import { wantedVolumes, watchedVolumes } from "../../collector/fillShared.js";
import { emailVolumes } from "../../collector/emailVolumes.js";
import { applySetting } from "../../owner/siteSettings.js";
import { forgetKnownVolumes } from "../../prices/service.js";
import priceQueries from "../../models/priceQueries.js";
import userQueries from "../../models/userQueries.js";
import {
  budgetLabel,
  ebayDay,
  resetEbaySync,
} from "../../prices/providers/ebay.js";
import { monthOf } from "../../models/apiAllowance.js";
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
  BACKGROUND_PACE: config.BACKGROUND_PACE,
  PRICE_FILL_DEALS: config.PRICE_FILL_DEALS,
  PRICE_FILL_WANTED: config.PRICE_FILL_WANTED,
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
  const isbns = { isbn13: { in: [1, 2, 3, 4, 5, 6, 7, 9].map(ISBN) } };
  // Canada's looks and prices aren't tied to the book: gone by hand
  await prisma.caPriceSample.deleteMany({ where: isbns });
  await prisma.caPriceSourceCheck.deleteMany({ where: isbns });
  await prisma.caPriceCheck.deleteMany({ where: isbns });
  await prisma.book.deleteMany({ where: isbns });
};

beforeEach(async () => {
  await emptyDb();
  await clean();
  resetFiller();
  resetEbaySync();
  Object.assign(config, {
    PRICE_FILL: "on",
    PRICE_FILL_DAILY: 160,
    BACKGROUND_PACE: "normal" as const,
    // each tried on its own below
    PRICE_FILL_DEALS: 0,
    PRICE_FILL_WANTED: 0,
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

test("a book with a named price goes first, up to half the day's share", async () => {
  // half of 4 a day: two looks at watched books, then the queue as usual
  config.PRICE_FILL_DAILY = 4;
  const watcher = await userQueries.addUser("watcher", "a good password");
  await prisma.pushSubscription.create({
    data: {
      userId: watcher!,
      endpoint: "ExponentPushToken[filler-test]",
      p256dh: "",
      auth: "",
    },
  });
  await prisma.toBuy.create({
    data: { userId: watcher!, isbn13: ISBN(3), alertCents: 500 },
  });
  const start = Date.now();
  const later = (hours: number) => start + hours * 60 * 60_000;
  // its stores' last look, made 7 hours old: due again on its shorter wait
  const ageItsCheck = () =>
    prisma.priceSourceCheck.updateMany({
      where: { isbn13: ISBN(3) },
      data: { checkedAt: new Date(Date.now() - 7 * 60 * 60_000) },
    });
  const watchedLooks = async () =>
    (
      await prisma.apiUsage.findFirst({
        where: { provider: watchedLabel("us") },
      })
    )?.calls ?? 0;
  // watched first, though vol 2 is owned and would lead the queue
  expect(await fillOne(start)).toEqual({ isbn13: ISBN(3) });
  expect(await watchedLooks()).toBe(1);
  // looked at again once its 6 hours are up
  await ageItsCheck();
  expect(await fillOne(later(7))).toEqual({ isbn13: ISBN(3) });
  expect(await watchedLooks()).toBe(2);
  // watched books have had their half of the day (2 of 4): the queue goes
  // on, the watched book waits
  await ageItsCheck();
  expect(await fillOne(later(14))).toEqual({ isbn13: ISBN(2) });
  expect(await watchedLooks()).toBe(2);
});

test("watched: only books whose reader would see the alert", async () => {
  // a reader with a price named on book n, their prefs, and their device
  const reader = async (
    n: number,
    prefs: object,
    device: {
      priceChannel?: boolean;
      mutedReleases?: boolean;
      mutedPrices?: boolean;
    } | null,
  ) => {
    const id = (await userQueries.addUser(`watcher${n}`, "a good password"))!;
    await prisma.user.update({ where: { id }, data: { prefs } });
    if (device)
      await prisma.pushSubscription.create({
        data: {
          userId: id,
          endpoint: `ExponentPushToken[watched-${n}]`,
          p256dh: "",
          auth: "",
          ...device,
        },
      });
    await prisma.toBuy.create({
      data: { userId: id, isbn13: ISBN(n), alertCents: 500 },
    });
  };
  await reader(1, {}, { priceChannel: true });
  await reader(2, { alertPrices: "off" }, { priceChannel: true });
  await reader(3, {}, null);
  await reader(4, { country: "ca" }, { priceChannel: true });
  await reader(5, {}, { priceChannel: true, mutedPrices: true });
  // an older build shows prices on its releases channel
  await reader(6, {}, { mutedReleases: true });
  await reader(7, {}, { mutedPrices: true });
  expect((await watchedVolumes("us")).sort()).toEqual([ISBN(1), ISBN(7)]);
  expect(await watchedVolumes("ca")).toEqual([ISBN(4)]);
});

test("a share of one a day: a book with a named price still has its look", async () => {
  config.PRICE_FILL_DAILY = 1;
  const watcher = await userQueries.addUser("watcher", "a good password");
  await prisma.pushSubscription.create({
    data: {
      userId: watcher!,
      endpoint: "ExponentPushToken[filler-test]",
      p256dh: "",
      auth: "",
    },
  });
  await prisma.toBuy.create({
    data: { userId: watcher!, isbn13: ISBN(3), alertCents: 500 },
  });
  expect(await fillOne()).toEqual({ isbn13: ISBN(3) });
  // looked at as a watched book, not as the next in the queue
  expect(
    (
      await prisma.apiUsage.findFirst({
        where: { provider: watchedLabel("us") },
      })
    )?.calls,
  ).toBe(1);
});

// a reader with a phone and a named price on vol. 3 (Canada: `ca`)
async function watchingVol3(ca = false) {
  const watcher = await userQueries.addUser("watcher", "a good password");
  if (ca)
    await prisma.user.update({
      where: { id: watcher! },
      data: { prefs: { country: "ca" } },
    });
  await prisma.pushSubscription.create({
    data: {
      userId: watcher!,
      endpoint: `ExponentPushToken[filler-give-back${ca ? "-ca" : ""}]`,
      p256dh: "",
      auth: "",
    },
  });
  await prisma.toBuy.create({
    data: { userId: watcher!, isbn13: ISBN(3), alertCents: 500 },
  });
}
const watchedSpent = async (country: "us" | "ca") =>
  (
    await prisma.apiUsage.findFirst({
      where: { provider: watchedLabel(country) },
    })
  )?.calls ?? 0;

// the day's share of looks all used, by the ordinary queue (`label`):
// the watched part is still free
async function dayUsedUp(label: string) {
  const day = ebayDay();
  await prisma.apiUsage.create({
    data: { provider: label, month: new Date(monthOf(day)), calls: 1000 },
  });
}

test("the day's share used up: a watched book's own part is given back, unspent", async () => {
  config.PRICE_FILL_DAILY = 4;
  await watchingVol3();
  await dayUsedUp(fillLabel());
  expect(await fillOne()).toBe("done");
  expect(await watchedSpent("us")).toBe(0);
});

test("in Canada too, a watched book's part is given back when the day is used up", async () => {
  const savedCa = {
    CANADA_PRICES: config.CANADA_PRICES,
    CANADA_FILL_DAILY: config.CANADA_FILL_DAILY,
  };
  Object.assign(config, { CANADA_PRICES: "on", CANADA_FILL_DAILY: 4 });
  try {
    await watchingVol3(true);
    await dayUsedUp(fillCanadaLabel());
    expect(await fillCanadaOne()).toBe("done");
    expect(await watchedSpent("ca")).toBe(0);
  } finally {
    Object.assign(config, savedCa);
  }
});

test("in Canada too: a named price first, up to half the day's share", async () => {
  const savedCa = {
    CANADA_PRICES: config.CANADA_PRICES,
    CANADA_FILL_DAILY: config.CANADA_FILL_DAILY,
  };
  Object.assign(config, { CANADA_PRICES: "on", CANADA_FILL_DAILY: 4 });
  try {
    const watcher = await userQueries.addUser("watcher", "a good password");
    await prisma.user.update({
      where: { id: watcher! },
      data: { prefs: { country: "ca" } },
    });
    await prisma.pushSubscription.create({
      data: {
        userId: watcher!,
        endpoint: "ExponentPushToken[filler-test-ca]",
        p256dh: "",
        auth: "",
      },
    });
    await prisma.toBuy.create({
      data: { userId: watcher!, isbn13: ISBN(3), alertCents: 500 },
    });
    const start = Date.now();
    const later = (hours: number) => start + hours * 60 * 60_000;
    // (Canada's looks are kept apart from the US ones)
    const ageItsCheck = () =>
      prisma.caPriceSourceCheck.updateMany({
        where: { isbn13: ISBN(3) },
        data: { checkedAt: new Date(Date.now() - 7 * 60 * 60_000) },
      });
    const watchedLooks = async () =>
      (
        await prisma.apiUsage.findFirst({
          where: { provider: watchedLabel("ca") },
        })
      )?.calls ?? 0;
    expect(await fillCanadaOne(start)).toEqual({ isbn13: ISBN(3) });
    expect(await watchedLooks()).toBe(1);
    // not due yet (its look was just now): nothing spent on it
    expect(await fillCanadaOne(later(7))).toEqual({ isbn13: ISBN(3) });
    expect(await watchedLooks()).toBe(1);
    await ageItsCheck();
    expect(await fillCanadaOne(later(14))).toEqual({ isbn13: ISBN(3) });
    expect(await watchedLooks()).toBe(2);
    // its half used: the queue goes on
    await ageItsCheck();
    expect(await fillCanadaOne(later(21))).toEqual({ isbn13: ISBN(2) });
    expect(await watchedLooks()).toBe(2);
  } finally {
    Object.assign(config, savedCa);
  }
});

// A background look that finds a price someone named: the alert goes from
// the look itself (prices/volumeService.ts, canada/canadaPrices.ts), not
// only when something else asks. The reader's phone is fake (Expo's
// address), eBay's copy ships free, and it's midday where the reader is
async function alertFromALook(country: "us" | "ca") {
  const ebay = globalThis.fetch;
  const phone: { title: string }[] = [];
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    if (u.startsWith("https://exp.host/")) {
      if (u.includes("/push/send"))
        phone.push(JSON.parse(String(init?.body)) as { title: string });
      return new Response(JSON.stringify({ data: { status: "ok", id: "t" } }));
    }
    const res = await ebay(url, init);
    if (!u.includes("item_summary")) return res;
    const body = (await res.json()) as {
      itemSummaries: { price: { currency: string } }[];
    };
    for (const item of body.itemSummaries) {
      item.price.currency = country === "ca" ? "CAD" : "USD";
      Object.assign(item, {
        shippingOptions: [
          { shippingCost: { value: "0.00", currency: item.price.currency } },
        ],
      });
    }
    return new Response(JSON.stringify(body));
  }) as typeof fetch;
  // the zone where it's noon now (Etc/GMT-5 is five hours ahead of UTC)
  const ahead = 12 - new Date().getUTCHours();
  const timeZone =
    ahead === 0 ? "UTC" : `Etc/GMT${ahead > 0 ? "-" : "+"}${Math.abs(ahead)}`;
  const watcher = (await userQueries.addUser("watcher", "a good password"))!;
  await prisma.user.update({
    where: { id: watcher },
    data: { prefs: { country, timeZone } },
  });
  await prisma.pushSubscription.create({
    data: {
      userId: watcher,
      endpoint: "ExponentPushToken[filler-alert]",
      p256dh: "",
      auth: "",
      priceChannel: true,
    },
  });
  await prisma.toBuy.create({
    data: { userId: watcher, isbn13: ISBN(3), alertCents: 1000 },
  });
  const savedPush = config.PUSH_ALERTS;
  Object.assign(config, { PUSH_ALERTS: "on" });
  try {
    expect(await (country === "ca" ? fillCanadaOne() : fillOne())).toEqual({
      isbn13: ISBN(3),
    });
    // (the look doesn't wait on alerts: they follow it)
    for (let i = 0; i < 50 && !phone.length; i++)
      await new Promise((done) => setTimeout(done, 100));
    return phone.map((p) => p.title);
  } finally {
    Object.assign(config, { PUSH_ALERTS: savedPush });
    globalThis.fetch = ebay;
  }
}

test("a background look that finds a named price alerts the reader", async () => {
  expect(await alertFromALook("us")).toEqual([`${SERIES}, Vol. 3: $6.00`]);
});

test("in Canada too, a look that finds a named price alerts the reader", async () => {
  const savedCa = config.CANADA_PRICES;
  Object.assign(config, { CANADA_PRICES: "on" });
  try {
    expect(await alertFromALook("ca")).toEqual([`${SERIES}, Vol. 3: CA$6.00`]);
  } finally {
    Object.assign(config, { CANADA_PRICES: savedCa });
  }
});

test("with eBay's calls used up for today, it waits", async () => {
  await priceQueries.markApiSpent(
    budgetLabel(),
    config.EBAY_DAILY_LIMIT,
    monthOf(ebayDay()),
  );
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

test("a deal is looked at again after a day, ahead of the queue, on its own share", async () => {
  config.PRICE_FILL_DEALS = 5;
  const isbn13 = ISBN(5);
  const now = Date.now();
  const ago = (days: number) => new Date(now - days * 24 * 60 * 60_000);
  await prisma.book.create({ data: { isbn13, title: `${SERIES}, Vol. 5` } });
  for (const days of [20, 10])
    await prisma.priceSample.create({
      data: {
        isbn13,
        store: "Amazon",
        source: "amazon",
        priceCents: 1500,
        fetchedAt: ago(days),
      },
    });
  const onEbay = async (at: Date) => {
    await prisma.priceSourceCheck.upsert({
      where: { isbn13_source: { isbn13, source: "ebay" } },
      create: { isbn13, source: "ebay", checkedAt: at },
      update: { checkedAt: at },
    });
    await prisma.priceSample.create({
      data: {
        isbn13,
        store: "eBay",
        source: "ebay",
        priceCents: 700,
        shippingCents: 0,
        fetchedAt: at,
      },
    });
  };
  // checked an hour ago: the shelf goes first, as ever
  await onEbay(ago(1 / 24));
  expect(await fillOne()).toEqual({ isbn13: ISBN(2) });
  await prisma.priceSample.deleteMany({ where: { isbn13, source: "ebay" } });
  await onEbay(ago(2));
  resetFiller();
  expect(await fillOne()).toEqual({ isbn13 });
  // the copy had sold: no new price is left, so it's no deal any more
  expect(
    (await priceQueries.getKnownOffers([isbn13])).get(isbn13)?.store,
  ).not.toBe("eBay");
  // counted on the deals' own part, not the shelves'
  const spent = (label: string) =>
    prisma.apiUsage.findFirst({ where: { provider: label } });
  expect((await spent(dealsLabel()))?.calls).toBe(1);
  expect((await spent(fillLabel()))?.calls).toBe(1);
});

test("the volume readers need next is looked at first, on its own share", async () => {
  // vol. 3 is next for the reader who has vol. 2; vol. 1 is a gap before it
  expect(await wantedVolumes()).toEqual([ISBN(3)]);
  // another reader is on To read with none of it: vol. 1, then 2 and 3
  const other = await userQueries.addUser("other", "a good password");
  await prisma.manga.create({
    data: { userId: other!, name: SERIES, ownedList: [1], volumesOwned: 1 },
  });
  // everyone's next one first (3 and 2), however many come after
  expect((await wantedVolumes()).slice(0, 2).sort()).toEqual([
    ISBN(2),
    ISBN(3),
  ]);
  config.PRICE_FILL_WANTED = 1;
  const first = (await fillOne()) as { isbn13: string };
  expect([ISBN(2), ISBN(3)]).toContain(first.isbn13);
  const spent = async (label: string) =>
    (await prisma.apiUsage.findFirst({ where: { provider: label } }))?.calls ??
    0;
  expect(await spent(wantedLabel())).toBe(1);
  expect(await spent(fillLabel())).toBe(0);
  // its part used up: the ordinary queue goes on
  await fillOne();
  expect(await spent(wantedLabel())).toBe(1);
  expect(await spent(fillLabel())).toBe(1);
});

// the weekly email tells a drop on a shelf's next volume only from a price
// looked at in the last 3 days (digestRules.ts PRICE_FRESH_DAYS): for a
// reader it goes to, that volume goes first and is looked at again after 2
// days, so whenever Saturday's email goes its price is fresh enough
// (collector/emailVolumes.ts; its own cases are in emailVolumes.db.test.ts)
test("a volume the weekly email can quote is looked at again after 2 days, the rest after 3", async () => {
  // out on a known day, as the email needs before it calls a volume out
  await priceQueries.saveSeriesVolumes(
    volumesKey(SERIES),
    [1, 2, 3].map((n) => ({ ...book(n), published: "2020-01-01" })),
  );
  forgetKnownVolumes();
  const reader = await prisma.user.findFirstOrThrow({
    where: { manga: { some: { name: SERIES } } },
  });
  // another reader with vol. 1: vol. 2 is next for them
  const other = await userQueries.addUser("other", "a good password");
  await prisma.manga.create({
    data: { userId: other!, name: SERIES, ownedList: [1], volumesOwned: 1 },
  });
  await prisma.user.update({
    where: { id: reader.id },
    data: {
      weeklyEmail: true,
      emailConfirmed: true,
      recoveryEmail: "filler@example.com",
      emailCode: "filler-code",
    },
  });
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
  try {
    // their next volume, vol. 3, by the email's own rule
    expect(await emailVolumes()).toEqual([ISBN(3)]);
    // every one looked at already: vol. 3 (the email's) and the other
    // reader's vol. 2 two and a half days ago, vol. 1 yesterday
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000);
    for (const n of [1, 2, 3])
      await prisma.book.upsert({
        where: { isbn13: ISBN(n) },
        create: { isbn13: ISBN(n), title: `${SERIES}, Vol. ${n}` },
        update: {},
      });
    for (const [n, days] of [
      [1, 1],
      [2, 2.5],
      [3, 2.5],
    ] as const)
      await prisma.priceSourceCheck.create({
        data: { isbn13: ISBN(n), source: "ebay", checkedAt: ago(days) },
      });
    config.PRICE_FILL_WANTED = 2;
    // the email's is due after 2 days; the other waits for its 3
    expect(await fillOne()).toEqual({ isbn13: ISBN(3) });
    expect(await fillOne()).not.toEqual({ isbn13: ISBN(2) });
  } finally {
    applySetting("MAILING_ADDRESS", "");
  }
});

test("slow pace leaves the readers' part whole, off stops it; a To buy book goes before it", async () => {
  config.PRICE_FILL_WANTED = 3;
  config.BACKGROUND_PACE = "slow";
  const reader = await prisma.user.findFirstOrThrow({
    where: { manga: { some: { name: SERIES } } },
  });
  await prisma.toBuy.create({ data: { userId: reader.id, isbn13: ISBN(1) } });
  expect(await fillOne()).toEqual({ isbn13: ISBN(1) });
  // the next one they need, then
  expect(await fillOne()).toEqual({ isbn13: ISBN(3) });
  const spent = await prisma.apiUsage.findFirst({
    where: { provider: wantedLabel() },
  });
  expect(spent?.calls).toBe(1);
  config.BACKGROUND_PACE = "off";
  resetFiller();
  expect(typeof (await fillOne())).toBe("string");
});

test("an edition's book with no recent price takes turns with the opened pages", async () => {
  const now = new Date();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
  // nothing on a shelf: those go before all of these
  await prisma.manga.deleteMany();
  // 1 and 2: opened pages; 3 and 4: an edition's, nothing recent; 5: an
  // edition's, priced a week ago; 6: an edition's, looked at 10 days ago
  const looks = [
    { n: 1, days: 5, openedAt: daysAgo(1) },
    { n: 2, days: 4, openedAt: daysAgo(1) },
    { n: 3, days: 29 },
    { n: 4, days: 20 },
    { n: 5, days: 16 },
    { n: 6, days: 10 },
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
  await priceQueries.saveCheck(
    ISBN(5),
    ["books-a-million"],
    new Map([
      [
        "books-a-million",
        [
          {
            store: "Books-A-Million",
            format: "print",
            condition: "new",
            priceCents: 4400,
            currency: "USD",
            inStock: true,
            url: "https://example.com/5",
          },
        ],
      ],
    ]),
  );
  await prisma.seriesVolumes.create({
    data: {
      key: editionsKey(SERIES),
      volumes: [
        {
          key: "deluxe",
          kind: "deluxe",
          label: "Deluxe",
          books: [3, 4, 5, 6].map((n) => ({
            number: n,
            volumes: [n],
            isbn13: ISBN(n),
            title: null,
            listed: true,
            published: "2020-01-01",
          })),
        },
      ],
    },
  });
  await prisma.seriesVolumes.upsert({
    where: { key: finalKey(SERIES) },
    create: { key: finalKey(SERIES), volumes: [] },
    update: {},
  });
  const queue = await staleQueue(now);
  expect(queue.slice(0, 4)).toEqual([ISBN(3), ISBN(1), ISBN(4), ISBN(2)]);
  // the rest in the usual order: over 5 days old, the oldest first
  expect(queue.slice(4)).toEqual([ISBN(5), ISBN(6)]);
});
