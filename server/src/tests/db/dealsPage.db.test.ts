// The deals page (prices/pagesService.ts getDealsPage, dealsOnShelf): a volume
// now well under its usual new price is a deal, named with its series, and
// "On my shelf" keeps the deals of series the reader has. No price search is
// made here: only prices already stored
import { dealsOnShelf, getDealsPage } from "../../prices/pagesService.js";
import { isDealPrice } from "../../models/priceLists.js";
import { getNewPriceMedian } from "../../models/priceHistory.js";
import { EBAY_OWN_PRICES_SINCE } from "../../models/priceTables.js";
import { closeDb, prisma } from "./testDb.js";

const ON_SALE = "9781999999962";
const OTHER = "9781999999955";
const EBAY_ONLY = "9781999999948";
// an edition's book: VIZBIG 1 holds vols. 1-3, whatever its number says
const EDITION = "9781999999931";
// eBay today at $9 against a usual $15: a deal only once shipping is counted
// and stays under it
const EBAY_FREE_SHIP = "9781999998880";
const EBAY_DEAR_SHIP = "9781999998897";
const EBAY_SHIP_UNKNOWN = "9781999998903";
const BOOKS = [
  ON_SALE,
  OTHER,
  EBAY_ONLY,
  EDITION,
  EBAY_FREE_SHIP,
  EBAY_DEAR_SHIP,
  EBAY_SHIP_UNKNOWN,
];
// what's saved about each series, so nothing is asked of AniList
const SERIES = {
  "zz-deal-series": { name: "Zz Deal Series", genres: ["Comedy"] },
  "zz-other-deal-series": { name: "Zz Other Deal Series", genres: ["Horror"] },
};
const removeBooks = async () => {
  await prisma.book.deleteMany({ where: { isbn13: { in: BOOKS } } });
  await prisma.seriesInfo.deleteMany({
    where: { slug: { in: Object.keys(SERIES) } },
  });
};

beforeAll(async () => {
  await removeBooks();
  for (const [slug, info] of Object.entries(SERIES))
    await prisma.seriesInfo.create({
      data: { slug, info: { ...info, coverUrl: null } },
    });
  const now = Date.now();
  await onSale(ON_SALE, "Zz Deal Series, Vol. 1", now);
  await onSale(OTHER, "Zz Other Deal Series, Vol. 2", now);
  await ebayWithOldShipping(EBAY_ONLY, "Zz Deal Series, Vol. 3", now);
  await onSale(EDITION, "Zz Deal Series VIZBIG Edition, Vol. 1", now);
  await onEbay(EBAY_FREE_SHIP, "Zz Deal Series, Vol. 4", now, 0);
  await onEbay(EBAY_DEAR_SHIP, "Zz Deal Series, Vol. 5", now, 600);
  await onEbay(EBAY_SHIP_UNKNOWN, "Zz Deal Series, Vol. 6", now, null);
});
afterAll(async () => {
  await removeBooks();
  await closeDb();
});

const DAY_MS = 86_400_000;

// two full checks at $15 in the past weeks, and today $9 in stock: well
// under its usual price
async function onSale(isbn13: string, title: string, now: number) {
  await prisma.book.create({ data: { isbn13, title } });
  for (const days of [20, 10]) {
    await prisma.priceSample.create({
      data: {
        isbn13,
        store: "Amazon",
        priceCents: 1500,
        source: "amazon",
        fetchedAt: new Date(now - days * DAY_MS),
      },
    });
  }
  const today = new Date(now - 60_000);
  await prisma.priceSourceCheck.create({
    data: { isbn13, source: "amazon", checkedAt: today },
  });
  await prisma.priceSample.create({
    data: {
      isbn13,
      store: "Amazon",
      priceCents: 900,
      source: "amazon",
      url: `https://www.amazon.com/dp/${isbn13}`,
      fetchedAt: today,
    },
  });
}

// eBay alone: two prices at $16 saved before eBay's lost their shipping,
// and today $11, the book's own price
async function ebayWithOldShipping(isbn13: string, title: string, now: number) {
  await prisma.book.create({ data: { isbn13, title } });
  for (const days of [20, 10]) {
    await prisma.priceSample.create({
      data: {
        isbn13,
        store: "eBay",
        priceCents: 1600,
        source: "ebay",
        fetchedAt: new Date(EBAY_OWN_PRICES_SINCE.getTime() - days * DAY_MS),
      },
    });
  }
  const today = new Date(now - 60_000);
  await prisma.priceSourceCheck.create({
    data: { isbn13, source: "ebay", checkedAt: today },
  });
  await prisma.priceSample.create({
    data: {
      isbn13,
      store: "eBay",
      priceCents: 1100,
      source: "ebay",
      fetchedAt: today,
    },
  });
}

// two full checks at $15, and today eBay alone at $9 with this shipping
async function onEbay(
  isbn13: string,
  title: string,
  now: number,
  shippingCents: number | null,
) {
  await prisma.book.create({ data: { isbn13, title } });
  for (const days of [20, 10])
    await prisma.priceSample.create({
      data: {
        isbn13,
        store: "Amazon",
        priceCents: 1500,
        source: "amazon",
        fetchedAt: new Date(now - days * DAY_MS),
      },
    });
  const today = new Date(now - 60_000);
  await prisma.priceSourceCheck.create({
    data: { isbn13, source: "ebay", checkedAt: today },
  });
  await prisma.priceSample.create({
    data: {
      isbn13,
      store: "eBay",
      priceCents: 900,
      shippingCents,
      source: "ebay",
      url: `https://www.ebay.com/itm/${isbn13}`,
      fetchedAt: today,
    },
  });
}

test("an eBay copy shipped free under the usual price is a deal", async () => {
  const deal = (await getDealsPage()).find((d) => d.isbn13 === EBAY_FREE_SHIP);
  expect(deal).toMatchObject({
    priceCents: 900,
    shippingCents: 0,
    store: "eBay",
  });
});

test("eBay's shipping counts: $9 plus $6 is no deal on a $15 book", async () => {
  const deals = await getDealsPage();
  expect(deals.map((d) => d.isbn13)).not.toContain(EBAY_DEAR_SHIP);
});

test("an eBay copy whose shipping isn't known is never a deal", async () => {
  const deals = await getDealsPage();
  expect(deals.map((d) => d.isbn13)).not.toContain(EBAY_SHIP_UNKNOWN);
});

test("eBay prices saved with shipping don't make the usual price", async () => {
  expect(await getNewPriceMedian(EBAY_ONLY)).toBe(1100);
  const deals = await getDealsPage();
  expect(deals.map((d) => d.isbn13)).not.toContain(EBAY_ONLY);
});

test("a volume well under its usual price is a deal, with its series", async () => {
  const deal = (await getDealsPage()).find((d) => d.isbn13 === ON_SALE);
  expect(deal).toMatchObject({
    series: "Zz Deal Series",
    volume: 1,
    priceCents: 900,
    genres: ["Comedy"],
  });
});

test("a deal links straight to the store with that price", async () => {
  const deal = (await getDealsPage()).find((d) => d.isbn13 === ON_SALE);
  expect(deal?.store).toBe("Amazon");
  expect(deal?.url).toMatch(/^https:\/\/www\.amazon\.com\/dp\//);
});

test("on my shelf: only the deals of series the reader has", async () => {
  const mine = await dealsOnShelf([{ name: "zz deal series" }]);
  expect(mine.isbns).toContain(ON_SALE);
  expect(mine.isbns).not.toContain(OTHER);
});

test("yours: a volume they own, never an edition's book by its number", async () => {
  const mine = await dealsOnShelf([
    { name: "Zz Deal Series", volumesOwned: 1, ownedList: [1] },
  ]);
  // vol. 1 is theirs; VIZBIG 1 is numbered 1 but holds vols. 1-3
  expect(mine.owned).toContain(ON_SALE);
  expect(mine.isbns).toContain(EDITION);
  expect(mine.owned).not.toContain(EDITION);
});

test("first on the home page: a volume of theirs to get, never one they own", async () => {
  // owning vol. 1 (on sale too), vol. 4 is the deal to show them
  const mine = await dealsOnShelf([
    { name: "Zz Deal Series", volumesOwned: 1 },
  ]);
  expect(mine.first.map((d) => d.isbn13)).toEqual([EBAY_FREE_SHIP]);
});

test("a price near the usual one is no deal", async () => {
  // a fifth off, or nothing
  expect(isDealPrice(1200, 1500)).toBe(true);
  expect(isDealPrice(1250, 1500)).toBe(false);
});

test("on my shelf: the manga doesn't find its light novel", async () => {
  const mine = await dealsOnShelf([
    { name: "Zz Deal Series", lightNovel: true },
  ]);
  expect(mine.isbns).not.toContain(ON_SALE);
});
