// The deals page (prices/pagesService.ts getDealsPage, dealsOnShelf): a volume
// now well under its usual new price is a deal, named with its series, and
// "On my shelf" keeps the deals of series the reader has. No price search is
// made here: only prices already stored
import { dealsOnShelf, getDealsPage } from "../../prices/pagesService.js";
import { getNewPriceMedian } from "../../models/priceHistory.js";
import { EBAY_OWN_PRICES_SINCE } from "../../models/priceTables.js";
import { closeDb, prisma } from "./testDb.js";

const ON_SALE = "9781999999962";
const OTHER = "9781999999955";
const EBAY_ONLY = "9781999999948";
// an edition's book: VIZBIG 1 holds vols. 1-3, whatever its number says
const EDITION = "9781999999931";
// eBay alone, lately: its own odd low listing is no deal, as there's no
// store's price to call usual
const EBAY_LOW = "9781999998873";
// a store's price far too low to be a sale: a mislisting
const MISLISTED = "9781999998866";
const BOOKS = [ON_SALE, OTHER, EBAY_ONLY, EDITION, EBAY_LOW, MISLISTED];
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
  await ebayLow(EBAY_LOW, "Zz Deal Series, Vol. 4", now);
  await onSale(MISLISTED, "Zz Deal Series, Vol. 5", now, 300);
});
afterAll(async () => {
  await removeBooks();
  await closeDb();
});

const DAY_MS = 86_400_000;

// two full checks at $15 in the past weeks, and today $9 in stock (or the
// price given): well under its usual price
async function onSale(
  isbn13: string,
  title: string,
  now: number,
  todayCents = 900,
) {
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
      priceCents: todayCents,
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

test("eBay prices saved with shipping don't make the usual price", async () => {
  expect(await getNewPriceMedian(EBAY_ONLY)).toBe(1100);
  const deals = await getDealsPage();
  expect(deals.map((d) => d.isbn13)).not.toContain(EBAY_ONLY);
});

// eBay alone at $15 twice lately, and today $5 on eBay
async function ebayLow(isbn13: string, title: string, now: number) {
  await prisma.book.create({ data: { isbn13, title } });
  const today = new Date(now - 60_000);
  for (const [days, priceCents] of [
    [20, 1500],
    [10, 1500],
  ] as const)
    await prisma.priceSample.create({
      data: {
        isbn13,
        store: "eBay",
        priceCents,
        source: "ebay",
        fetchedAt: new Date(now - days * DAY_MS),
      },
    });
  await prisma.priceSourceCheck.create({
    data: { isbn13, source: "ebay", checkedAt: today },
  });
  await prisma.priceSample.create({
    data: {
      isbn13,
      store: "eBay",
      priceCents: 500,
      source: "ebay",
      fetchedAt: today,
    },
  });
}

test("eBay's prices alone make no usual price, so no deal", async () => {
  const deals = await getDealsPage();
  expect(deals.map((d) => d.isbn13)).not.toContain(EBAY_LOW);
});

test("a price far under the usual one is a mislisting, not a deal", async () => {
  const deals = await getDealsPage();
  expect(deals.map((d) => d.isbn13)).not.toContain(MISLISTED);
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

test("on my shelf: the manga doesn't find its light novel", async () => {
  const mine = await dealsOnShelf([
    { name: "Zz Deal Series", lightNovel: true },
  ]);
  expect(mine.isbns).not.toContain(ON_SALE);
});
