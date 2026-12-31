// A resale site's copy found by Google Shopping (AbeBooks, Mercari …) is one
// seller's one copy: shown for 3 days, then nowhere (models/priceTables.ts
// goneSql). Vagabond 37 led with one eleven days old, long sold
import request from "supertest";
import { app } from "../../app.js";
import priceQueries from "../../models/priceQueries.js";
import { getCurrentRows, shownCopies } from "../../models/priceBooks.js";
import { getSitemapEntries } from "../../models/coversAndSitemap.js";
import { cardPrices } from "../../prices/cardPrices.js";
import type { Country } from "../../models/priceTables.js";
import type { Offer } from "../../prices/types.js";
import { closeDb, prisma } from "./testDb.js";

const ISBN = "9781999999931";
const DAY_MS = 24 * 60 * 60 * 1000;
const clear = async () => {
  await prisma.caPriceSample.deleteMany({ where: { isbn13: ISBN } });
  await prisma.caPriceSourceCheck.deleteMany({ where: { isbn13: ISBN } });
  await prisma.caPriceCheck.deleteMany({ where: { isbn13: ISBN } });
  await prisma.book.deleteMany({ where: { isbn13: ISBN } });
};
beforeEach(async () => {
  await clear();
  await prisma.book.create({
    data: { isbn13: ISBN, title: "Zzz Resale, Vol. 37" },
  });
});
afterAll(async () => {
  await clear();
  await closeDb();
});

const offer = (over: Partial<Offer>): Offer => ({
  store: "AbeBooks.com",
  format: "print",
  condition: "marketplace",
  priceCents: 1098,
  currency: "USD",
  inStock: true,
  url: "https://www.abebooks.com/servlet/SearchResults?isbn=9781999999931",
  ...over,
});
// a look `days` ago that found these
const looked = async (
  source: string,
  days: number,
  offers: Offer[],
  country: Country = "us",
) => {
  const at = new Date(Date.now() - days * DAY_MS);
  const samples = offers.map((o) => ({
    ...o,
    isbn13: ISBN,
    source,
    fetchedAt: at,
  }));
  const check = { isbn13: ISBN, source, checkedAt: at };
  if (country === "ca") {
    await prisma.caPriceSample.createMany({ data: samples });
    await prisma.caPriceSourceCheck.create({ data: check });
  } else {
    await prisma.priceSample.createMany({ data: samples });
    await prisma.priceSourceCheck.create({ data: check });
  }
};
// what a page shows, judged as every page judges it
const page = async (country: Country = "us") =>
  shownCopies(
    await priceQueries.getCurrentOffers(ISBN, country),
    null,
    country,
  ).map((o) => `${o.store} ${o.priceCents}`);
const card = async () => {
  const price = (await cardPrices([ISBN], "us")).get(ISBN);
  return [price?.new?.cents ?? null, price?.used?.cents ?? null];
};
const inSitemap = async () =>
  (await getSitemapEntries()).volumes.some((v) => v.isbn13 === ISBN);

const ebay = offer({
  store: "eBay",
  condition: "used",
  priceCents: 7499,
  shippingCents: 1799,
  url: "https://www.ebay.com/itm/307354678287",
});

test("Vagabond 37: the sold copy goes, eBay's leads, the history stays", async () => {
  await looked("shopping", 11, [offer({})]);
  await looked("ebay", 0.5, [ebay]);
  expect(await page()).toEqual(["eBay 7499"]);
  expect(await card()).toEqual([null, 7499 + 1799]);
  const cheapest = await priceQueries.getCheapestCopies([ISBN]);
  expect(cheapest.get(ISBN)?.used?.store).toBe("eBay");
  // it did go for that
  const history = await priceQueries.getPriceHistory(ISBN);
  expect(history.kinds[0]?.lowCents).toBe(1098);
});

test("a resale copy seen in the last 3 days still shows", async () => {
  await looked("shopping", 2.9, [offer({})]);
  expect(await page()).toEqual(["AbeBooks.com 1098"]);
  expect(await card()).toEqual([null, 1098]);
  expect(await inSitemap()).toBe(true);
});

test("a book with only an old resale copy has no price, anywhere", async () => {
  await looked("shopping", 3.1, [offer({})]);
  expect(await page()).toEqual([]);
  expect(await card()).toEqual([null, null]);
  // nor on the owner's page, which shows what readers see
  expect(await getCurrentRows(ISBN)).toEqual([]);
  // and search engines aren't sent to an empty page
  expect(await inSitemap()).toBe(false);
});

test("stores' own prices keep their time, from Google Shopping or not", async () => {
  const store = {
    condition: "new",
    priceCents: 1274,
    url: "https://www.barnesandnoble.com/w/x",
  };
  await looked("shopping", 25, [
    offer({}),
    offer({ store: "Barnes & Noble", ...store }),
  ]);
  // eBay's own resold copies are looked at every few days: not this rule's
  await looked("ebay", 5, [{ ...ebay, condition: "marketplace" }]);
  expect(await page()).toEqual(["Barnes & Noble 1274", "eBay 7499"]);
  expect((await card())[0]).toBe(1274);
  expect(await inSitemap()).toBe(true);
});

test("Canada goes by the same rule", async () => {
  const cad = { currency: "CAD", store: "AbeBooks.com" };
  await looked("shopping", 11, [offer(cad)], "ca");
  expect(await page("ca")).toEqual([]);
  await prisma.caPriceSample.deleteMany({ where: { isbn13: ISBN } });
  await prisma.caPriceSourceCheck.deleteMany({ where: { isbn13: ISBN } });
  await looked("shopping", 1, [offer(cad)], "ca");
  expect(await page("ca")).toEqual(["AbeBooks.com 1098"]);
});

test("an old resale box set leaves the series page too", async () => {
  const set = offer({ format: "set", priceCents: 9000 });
  await looked("shopping", 11, [set]);
  expect(await priceQueries.getCollectionOffers([ISBN])).toEqual([]);
  await prisma.priceSample.deleteMany({ where: { isbn13: ISBN } });
  await prisma.priceSourceCheck.deleteMany({ where: { isbn13: ISBN } });
  await looked("shopping", 1, [set]);
  expect(await priceQueries.getCollectionOffers([ISBN])).toHaveLength(1);
});

test("a dear new copy the old resale copies vouch for stays", async () => {
  // a new copy over $35 at a shop we don't know is believed beside two others
  // (retailers.ts unlikelyNewTest): they still say what the book goes for
  await looked("shopping", 11, [
    offer({
      store: "Boswell Books",
      condition: "new",
      priceCents: 4500,
      url: "https://boswellbooks.example/book",
    }),
    offer({ priceCents: 4000 }),
    offer({
      store: "ThriftBooks",
      priceCents: 3800,
      url: "https://www.thriftbooks.com/w/x",
    }),
  ]);
  expect(await page()).toEqual(["Boswell Books 4500"]);
  expect(await card()).toEqual([4500, null]);
});

test("a page's date is of the prices it shows, or else the last look", async () => {
  const daysSince = async (country: Country) => {
    const path = country === "ca" ? `ca/${ISBN}` : ISBN;
    const { body } = await request(app)
      .get(`/api/prices/${path}?stored=1`)
      .expect(200);
    // nothing internal goes out with an offer
    for (const o of body.offers) expect(o).not.toHaveProperty("gone");
    const ms = Date.now() - new Date(body.checkedAt).getTime();
    return [body.offers.length, Math.round(ms / DAY_MS)];
  };
  // the resale copy gone, and eBay asked today: nothing there
  await looked("shopping", 11, [offer({})]);
  await looked("ebay", 0, []);
  expect(await daysSince("us")).toEqual([0, 0]);
  const cad = { currency: "CAD" };
  await looked("shopping", 11, [offer(cad)], "ca");
  await looked("ebay", 1, [{ ...ebay, ...cad, store: "eBay.ca" }], "ca");
  expect(await daysSince("ca")).toEqual([1, 1]);
});
