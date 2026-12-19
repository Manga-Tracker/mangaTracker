// The deals page (prices/pagesService.ts getDealsPage, dealsOnShelf): a volume
// now well under its usual new price is a deal, named with its series, and
// "On my shelf" keeps the deals of series the reader has. No price search is
// made here: only prices already stored
import { dealsOnShelf, getDealsPage } from "../../prices/pagesService.js";
import {
  forgetDealPrices,
  getDeals,
  isDealPrice,
} from "../../models/priceLists.js";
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
// a shop's everyday $10 beside one dear eBay copy, at $18
const SHOP_BY_EBAY = "9781999998910";
// an eBay copy well under the shops, last looked at 9 days ago
const OLD_EBAY = "9781999998927";
// an eBay copy and a shop, each looked at once
const FIRST_LOOK = "9781999998934";
// looked at again and again, nothing changed
const LOOKED_AGAIN = "9781999998943";
// a cheaper copy of it is sold out
const SOLD_OUT = "9781999998950";
// beside it, only a shop nobody knows (Google found it), at $30
const UNKNOWN_SHOP = "9781999998967";
// a shop's everyday $10, beside dear shops Google found
const DEAR_SHOPS = "9781999998974";
// a shop and eBay at the same price
const SAME_PRICE = "9781999998981";
// out of print: its only shop price is an Amazon reseller's
const RESELLER = "9781999998998";
const BOOKS = [
  RESELLER,
  LOOKED_AGAIN,
  SOLD_OUT,
  UNKNOWN_SHOP,
  DEAR_SHOPS,
  SAME_PRICE,
  FIRST_LOOK,
  SHOP_BY_EBAY,
  OLD_EBAY,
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
  const ago = (days: number) => new Date(now - days * DAY_MS);
  for (const [isbn13, title] of [
    [SHOP_BY_EBAY, "Zz Deal Series, Vol. 7"],
    [OLD_EBAY, "Zz Deal Series, Vol. 8"],
    [FIRST_LOOK, "Zz Other Deal Series, Vol. 9"],
    [LOOKED_AGAIN, "Zz Other Deal Series, Vol. 10"],
    [SOLD_OUT, "Zz Other Deal Series, Vol. 11"],
    [UNKNOWN_SHOP, "Zz Other Deal Series, Vol. 12"],
    [DEAR_SHOPS, "Zz Other Deal Series, Vol. 13"],
    [SAME_PRICE, "Zz Other Deal Series, Vol. 14"],
    [RESELLER, "Zz Other Deal Series, Vol. 15"],
  ] as const)
    await prisma.book.create({ data: { isbn13, title } });
  await look(SHOP_BY_EBAY, "ebay", "eBay", 1800, ago(3));
  await look(SHOP_BY_EBAY, "books-a-million", "Books-A-Million", 1000, ago(2));
  await look(OLD_EBAY, "books-a-million", "Books-A-Million", 1500, ago(10));
  await look(OLD_EBAY, "books-a-million", "Books-A-Million", 1500, ago(1));
  await look(OLD_EBAY, "ebay", "eBay", 700, ago(9));
  await look(FIRST_LOOK, "ebay", "eBay", 600, ago(1));
  await look(FIRST_LOOK, "books-a-million", "Books-A-Million", 1200, ago(1));
  const bam = ["books-a-million", "Books-A-Million"] as const;
  for (const days of [5, 4, 3, 2, 1]) {
    await look(LOOKED_AGAIN, "ebay", "eBay", 600, ago(days));
    await look(LOOKED_AGAIN, ...bam, 1200, ago(days));
  }
  for (const days of [6, 5, 4]) {
    await look(SOLD_OUT, ...bam, 1500, ago(days));
    await look(SAME_PRICE, ...bam, 1500, ago(days));
  }
  await look(SOLD_OUT, ...bam, 900, ago(1));
  const bwb = ["better-world-books", "Better World Books"] as const;
  await look(SOLD_OUT, ...bwb, 600, ago(1), false);
  await look(SAME_PRICE, "ebay", "eBay", 900, ago(1));
  await look(SAME_PRICE, ...bam, 900, ago(1));
  await look(UNKNOWN_SHOP, "shopping", "Zz Gifts", 3000, ago(30));
  await look(RESELLER, "ebay", "eBay", 2430, ago(20));
  await look(RESELLER, "ebay", "eBay", 2430, ago(1));
  await look(RESELLER, "amazon", "Amazon", 6959, ago(1));
  await look(UNKNOWN_SHOP, "ebay", "eBay", 1100, ago(1));
  await look(DEAR_SHOPS, "shopping", "Zz Gifts", 1400, ago(40));
  await look(DEAR_SHOPS, "shopping", "Zz Gifts", 1400, ago(35));
  for (const days of [6, 5, 4, 3, 2, 1])
    await look(DEAR_SHOPS, ...bam, 1000, ago(days));
});
// one look at one store, the latest of it
async function look(
  isbn13: string,
  source: string,
  store: string,
  priceCents: number,
  fetchedAt: Date,
  inStock = true,
) {
  await prisma.priceSourceCheck.upsert({
    where: { isbn13_source: { isbn13, source } },
    create: { isbn13, source, checkedAt: fetchedAt },
    update: { checkedAt: fetchedAt },
  });
  await prisma.priceSample.create({
    data: {
      isbn13,
      store,
      source,
      priceCents,
      inStock,
      fetchedAt,
      ...(store === "eBay" && { shippingCents: 0 }),
      url: `https://www.ebay.com/itm/${isbn13}`,
    },
  });
}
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

test("a shop's everyday price beside a dear eBay copy is no deal", async () => {
  const found = [await getDeals(480), await getDealsPage()].flat();
  expect(found.map((d) => d.isbn13.trim())).not.toContain(SHOP_BY_EBAY);
});

test("a deal last checked over a week ago is known, but not shown", async () => {
  const known = (await getDeals(480)).find((d) => d.isbn13 === OLD_EBAY);
  expect(known).toMatchObject({ priceCents: 700, onEbay: true });
  // its age is its own store's, whenever the others were looked at
  const days = (Date.now() - known!.fetchedAt.getTime()) / DAY_MS;
  expect(Math.round(days)).toBe(9);
  const shown = await getDealsPage();
  expect(shown.map((d) => d.isbn13)).not.toContain(OLD_EBAY);
});

test("the usual price is never more than the cover price", async () => {
  await prisma.trustedBook.create({
    data: {
      isbn13: ON_SALE,
      source: "test",
      trust: 1,
      series: "Zz Deal Series",
      seriesKey: "zz deal series",
      kind: "single",
      title: "Zz Deal Series, Vol. 1",
      listCents: 1199,
    },
  });
  try {
    forgetDealPrices();
    const deal = (await getDeals(480)).find((d) => d.isbn13 === ON_SALE);
    expect(deal).toMatchObject({ priceCents: 900, avgCents: 1199 });
  } finally {
    await prisma.trustedBook.delete({ where: { isbn13: ON_SALE } });
    forgetDealPrices();
  }
});

test("an eBay copy well under a shop's price is a deal from the first look", async () => {
  // both looked at in the one check: one price to go by, the shop's
  const deal = (await getDealsPage()).find((d) => d.isbn13 === FIRST_LOOK);
  expect(deal).toMatchObject({
    store: "eBay",
    priceCents: 600,
    avgCents: 1200,
  });
});

const shownDeal = async (isbn13: string) =>
  (await getDealsPage()).find((d) => d.isbn13 === isbn13);

test("a deal looked at again at the same prices stays one", async () => {
  expect(await shownDeal(LOOKED_AGAIN)).toMatchObject({
    store: "eBay",
    priceCents: 600,
    avgCents: 1200,
  });
});

test("a cheaper copy that's sold out doesn't hide a shop's deal", async () => {
  expect(await shownDeal(SOLD_OUT)).toMatchObject({
    store: "Books-A-Million",
    priceCents: 900,
  });
});

test("at the same price, the shop's copy is the deal", async () => {
  expect(await shownDeal(SAME_PRICE)).toMatchObject({
    store: "Books-A-Million",
    priceCents: 900,
  });
});

test("one unknown shop's price isn't a usual price, nor are a few dear ones", async () => {
  expect(await shownDeal(UNKNOWN_SHOP)).toBeUndefined();
  expect(await shownDeal(DEAR_SHOPS)).toBeUndefined();
  expect(await shownDeal(RESELLER)).toBeUndefined();
});
