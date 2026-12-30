// The price on a book's card, single or edition alike: a recent one, else
// the last its own page still shows, up to 90 days old (prices/cardPrices.ts),
// and "See stores", which has to agree with it (prices/copies.ts)
import { ON_ITS_OWN_PAGE_FOR_MS } from "../../models/priceAge.js";
import priceQueries from "../../models/priceQueries.js";
import type { Request, Response } from "express";
import {
  cardPrices,
  recentPricesForApps,
  withoutRecentPrice,
} from "../../prices/cardPrices.js";
import { copiesOf } from "../../prices/copies.js";
import { restOfLine } from "../../prices/editionBooks.js";
import { closeDb, prisma } from "./testDb.js";

const OLD = "9781999999801";
const RECENT = "9781999999818";
const MIXED = "9781999999825";
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

const copy = (priceCents: number, condition: "new" | "used" = "new") => ({
  store: "Books-A-Million",
  url: `https://example.com/${condition}/${priceCents}`,
  priceCents,
  currency: "USD",
  condition,
  format: "print" as const,
  inStock: true,
});

// a check's prices and its time, moved to that many days ago
async function checked(
  isbn: string,
  days: number,
  offers: ReturnType<typeof copy>[],
) {
  const started = new Date();
  await priceQueries.saveCheck(
    isbn,
    ["books-a-million"],
    new Map([["books-a-million", offers]]),
  );
  const at = daysAgo(days);
  await prisma.$executeRaw`UPDATE price_samples SET fetched_at = ${at}
    WHERE isbn13 = ${isbn} AND fetched_at >= ${started}`;
  await prisma.$executeRaw`UPDATE price_source_checks SET checked_at = ${at}
    WHERE isbn13 = ${isbn}`;
  await prisma.$executeRaw`UPDATE price_checks SET checked_at = ${at}
    WHERE isbn13 = ${isbn}`;
}

// test books of its own, removed before and after (their prices go with them)
const removeBooks = () =>
  prisma.book.deleteMany({ where: { isbn13: { in: [OLD, RECENT, MIXED] } } });

beforeEach(async () => {
  await removeBooks();
  await prisma.book.createMany({
    data: [OLD, RECENT, MIXED].map((isbn13, i) => ({
      isbn13,
      title: `Vagabond Definitive Edition, Vol. ${i + 1}`,
    })),
  });
});
afterAll(async () => {
  await removeBooks();
  await closeDb();
});

test("a book last checked six weeks ago keeps its last price", async () => {
  await checked(OLD, 42, [copy(4400), copy(4000, "used")]);
  const price = (await cardPrices([OLD], "us")).get(OLD);
  expect(price?.new).toMatchObject({ cents: 4400, store: "Books-A-Million" });
  expect(price?.used?.cents).toBe(4000);
  // with its own day, so a total counting it can say "About"
  const age = Date.now() - price!.new!.checkedAt.getTime();
  expect(Math.round(age / DAY)).toBe(42);
  expect(await withoutRecentPrice([OLD], "us")).toEqual([OLD]);
});

test("past what its own page shows, there's none", async () => {
  await checked(OLD, ON_ITS_OWN_PAGE_FOR_MS / DAY + 1, [copy(4400)]);
  expect((await cardPrices([OLD], "us")).size).toBe(0);
});

test("a recent price goes before an older, cheaper one", async () => {
  await checked(MIXED, 42, [copy(2000)]);
  await checked(MIXED, 1, [copy(4398)]);
  await checked(RECENT, 1, [copy(4395)]);
  await checked(OLD, 42, [copy(4400)]);
  const prices = await cardPrices([MIXED, RECENT, OLD], "us");
  expect(
    [MIXED, RECENT, OLD].map((isbn) => prices.get(isbn)?.new?.cents),
  ).toEqual([4398, 4395, 4400]);
});

test("the rest of an edition on a book's page shows it too", async () => {
  await checked(OLD, 42, [copy(4400)]);
  const book = (number: number, isbn13: string) => ({
    number,
    volumes: [number],
    isbn13,
    title: null,
    listed: true,
  });
  const line = {
    key: "definitive",
    kind: "deluxe" as const,
    label: "Definitive",
    books: [book(1, RECENT), book(2, OLD)],
  };
  const rest = await restOfLine(
    "Vagabond",
    { line, book: line.books[0]! },
    "us",
  );
  expect(rest).toHaveLength(1);
  expect(rest[0]!.knownPriceCents).toBe(4400);
});

test("See stores has the copy behind each of those prices, marked old", async () => {
  await checked(OLD, 42, [copy(4400), copy(4000, "used")]);
  await checked(RECENT, 1, [copy(4395)]);
  const found = await copiesOf([OLD, RECENT], "new");
  expect(found[OLD]).toMatchObject({ cents: 4400, old: true });
  expect(found[RECENT]!.cents).toBe(4395);
  expect(found[RECENT]!.old).toBeUndefined();
  expect((await copiesOf([OLD], "used"))[OLD]!.cents).toBe(4000);
});

test("a phone app gets the last 30 days only, a browser the older ones", async () => {
  await checked(OLD, 42, [copy(4400)]);
  await checked(RECENT, 1, [copy(4395)]);
  const asked = (app?: string) =>
    new Promise<number>((resolve, reject) =>
      recentPricesForApps(
        { get: () => app } as unknown as Request,
        {} as Response,
        () =>
          void cardPrices([OLD, RECENT], "us").then(
            (prices) => resolve(prices.size),
            reject,
          ),
      ),
    );
  expect(await asked("ios")).toBe(1);
  expect(await asked("android")).toBe(1);
  expect(await asked()).toBe(2);
});

test("a known store's old price still goes before a cheaper unknown shop's", async () => {
  await checked(OLD, 42, [
    copy(4400),
    { ...copy(3000), store: "Zz Unheard Of Books" },
  ]);
  expect((await cardPrices([OLD], "us")).get(OLD)?.new).toMatchObject({
    cents: 4400,
    store: "Books-A-Million",
  });
});
