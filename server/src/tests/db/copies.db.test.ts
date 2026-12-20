// "See stores" on a series page (prices/copies.ts): each volume's copy and
// its link, and the free look at the ones that need it. The stores here are
// made up: nothing is ever asked for real
import { jest } from "@jest/globals";
import priceQueries from "../../models/priceQueries.js";
import { monthOf } from "../../models/apiAllowance.js";
import { ebayDay } from "../../prices/providers/ebay.js";
import { checkCopies, copiesOf, MOST_CHECKED } from "../../prices/copies.js";
import type { Offer, Provider } from "../../prices/types.js";
import { closeDb, prisma } from "./testDb.js";
import request from "supertest";
import { app } from "../../app.js";

const isbn = (n: number) => `97819999990${String(n).padStart(2, "0")}`;
const ALL = Array.from({ length: 20 }, (_, i) => isbn(i));
const clear = async () => {
  await prisma.book.deleteMany({ where: { isbn13: { in: ALL } } });
  await prisma.$executeRaw`DELETE FROM api_usage WHERE provider LIKE 'ebay:%'`;
};
beforeEach(async () => {
  await clear();
  await prisma.book.createMany({
    data: ALL.map((isbn13, i) => ({ isbn13, title: `Zz Run, Vol. ${i + 1}` })),
  });
});
afterAll(async () => {
  await clear();
  await closeDb();
});

const offer = (over: Partial<Offer> = {}): Offer => ({
  store: "eBay",
  format: "print",
  condition: "new",
  priceCents: 900,
  shippingCents: 0,
  currency: "USD",
  inStock: true,
  url: "https://www.ebay.com/itm/123456",
  ...over,
});
const saved = (isbn13: string, ...offers: Offer[]) =>
  priceQueries.saveCheck(isbn13, ["ebay"], new Map([["ebay", offers]]));
const age = async (isbn13: string, days: number) => {
  const by = `${days} days`;
  await prisma.$executeRaw`UPDATE price_samples SET fetched_at = fetched_at - ${by}::interval WHERE isbn13 = ${isbn13}`;
  await prisma.$executeRaw`UPDATE price_source_checks SET checked_at = checked_at - ${by}::interval WHERE isbn13 = ${isbn13}`;
};
const store = (id: string, offers: Offer[], asked: string[]): Provider =>
  ({
    id,
    store: id,
    enabled: () => true,
    fetchOffers: async (isbn13: string) => {
      asked.push(`${id} ${isbn13}`);
      return offers;
    },
  }) as Provider;

test("an old eBay listing's link is a search for the book; a fresh one's is itself", async () => {
  await saved(isbn(1), offer());
  const fresh = (await copiesOf([isbn(1)], "new"))[isbn(1)]!;
  expect(fresh.url).toContain("/itm/123456");
  expect(fresh).not.toHaveProperty("old");
  await age(isbn(1), 4);
  const old = (await copiesOf([isbn(1)], "new"))[isbn(1)]!;
  expect(old).toMatchObject({ old: true, cents: 900, store: "eBay" });
  expect(old.url).not.toContain("/itm/");
  expect(old.url).toContain(isbn(1));
  // used the same, and the two routes the page asks
  await saved(isbn(2), offer({ condition: "used", priceCents: 500 }));
  await age(isbn(2), 4);
  const res = await request(app).get(
    `/api/prices/copies?isbns=${isbn(2)}&used=1`,
  );
  expect(res.body[isbn(2)]).toMatchObject({ old: true, cents: 500 });
});

test("a check never asks a paid search, even one said to be due", async () => {
  const asked: string[] = [];
  const checked = await checkCopies([isbn(1)], "new", async () => [
    store("serpapi", [offer()], asked),
    store("serpapi-ebay", [offer()], asked),
    store("serpapi-amazon", [offer()], asked),
    store("keepa", [offer()], asked),
    store("ebay", [offer({ priceCents: 800 })], asked),
  ]);
  expect(asked).toEqual([`ebay ${isbn(1)}`]);
  expect(checked).toBe(1);
  expect((await copiesOf([isbn(1)], "new"))[isbn(1)]?.cents).toBe(800);
  // only paid ones due: nothing runs at all
  asked.length = 0;
  expect(
    await checkCopies([isbn(2)], "new", async () => [
      store("serpapi", [offer()], asked),
    ]),
  ).toBe(0);
  expect(asked).toEqual([]);
});

test("old listings first, then no price, a dozen at most; the rest left alone", async () => {
  await saved(isbn(0), offer());
  for (const n of [18, 19]) {
    await saved(isbn(n), offer());
    await age(isbn(n), 5);
  }
  const asked: string[] = [];
  const checked = await checkCopies(ALL, "new", async () => [
    store("ebay", [offer()], asked),
  ]);
  expect(checked).toBe(MOST_CHECKED);
  expect(asked).toHaveLength(MOST_CHECKED);
  expect(asked).toEqual(
    expect.arrayContaining([`ebay ${isbn(18)}`, `ebay ${isbn(19)}`]),
  );
  // one looked at today isn't asked again
  expect(asked).not.toContain(`ebay ${isbn(0)}`);
});

test("a copy that has sold is gone after the check; a failed look keeps it", async () => {
  await saved(isbn(1), offer());
  await saved(isbn(2), offer());
  await age(isbn(1), 5);
  await age(isbn(2), 5);
  const asked: string[] = [];
  const broken = {
    ...store("ebay", [], asked),
    fetchOffers: async () => {
      throw new Error("eBay is down");
    },
  } as Provider;
  const said = jest.spyOn(console, "error").mockImplementation(() => {});
  await checkCopies([isbn(1), isbn(2)], "new", async (i) => [
    i === isbn(1) ? store("ebay", [], asked) : broken,
  ]);
  said.mockRestore();
  const after = await copiesOf([isbn(1), isbn(2)], "new");
  expect(after[isbn(1)]).toBeUndefined();
  expect(after[isbn(2)]).toMatchObject({ old: true });
});

test("eBay's day nearly spent: no extra looks", async () => {
  const { default: config } = await import("../../config/config.js");
  const day = ebayDay();
  await priceQueries.markApiSpent(
    `ebay:${day}`,
    Math.floor(config.EBAY_DAILY_LIMIT * 0.9),
    monthOf(day),
  );
  const asked: string[] = [];
  expect(
    await checkCopies([isbn(1)], "new", async () => [
      store("ebay", [offer()], asked),
    ]),
  ).toBeNull();
  expect(asked).toEqual([]);
});

test("the route: a crawler, and Canada, keep the saved prices", async () => {
  const path = `/api/prices/copies/check?isbns=${isbn(1)}`;
  const bot = await request(app).get(path).set("User-Agent", "Googlebot/2.1");
  expect(bot.body).toEqual({ looked: false, copies: null });
  const ca = await request(app).get(`${path}&country=ca`);
  expect(ca.body).toEqual({ looked: false, copies: null });
  expect(
    (await request(app).get("/api/prices/copies/check?isbns=1")).status,
  ).toBe(400);
});

test("a store's price over a week old is looked at too, after the others; its link stays", async () => {
  const bam = offer({
    store: "Books-A-Million",
    shippingCents: undefined,
    url: "https://www.booksamillion.com/p/9781999999001",
  });
  const keep = (isbn13: string) =>
    priceQueries.saveCheck(
      isbn13,
      ["books-a-million"],
      new Map([["books-a-million", [bam]]]),
    );
  await keep(isbn(1));
  expect((await copiesOf([isbn(1)], "new"))[isbn(1)]).not.toHaveProperty("old");
  await age(isbn(1), 8);
  const aged = (await copiesOf([isbn(1)], "new"))[isbn(1)]!;
  expect(aged.old).toBe(true);
  expect(aged.url).toContain("booksamillion.com");
  await saved(isbn(2), offer());
  await age(isbn(2), 4);
  const order: string[] = [];
  // due is asked in the order they're wanted
  await checkCopies([isbn(1), isbn(3), isbn(2)], "new", async (i) => {
    order.push(i);
    return [];
  });
  expect(order).toEqual([isbn(2), isbn(3), isbn(1)]);
});
