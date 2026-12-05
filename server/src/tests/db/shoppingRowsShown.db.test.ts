// Google Shopping rows saved before they had to link straight to the store
// (models/priceBooks.ts currentOf): one that can't is never shown, so no
// price is one a reader can't click through to
import {
  currentOf,
  shownCopies,
  type CurrentRow,
} from "../../models/priceBooks.js";
import { shownSamples, tablesOf } from "../../models/priceTables.js";
import { isHiddenRow } from "../../prices/canada/canadaLinks.js";
import type { Country } from "../../models/priceTables.js";
import {
  getNewPriceMedian,
  getNewSightings,
  getPriceHistory,
} from "../../models/priceHistory.js";
import { closeDb, prisma } from "./testDb.js";

const GOOGLE = "https://www.google.com/search?ibp=oshop&q=x";
const row = (store: string, over: Partial<CurrentRow> = {}): CurrentRow =>
  ({
    isbn13: "9781642755077",
    source: "shopping",
    store,
    format: "print",
    condition: "new",
    priceCents: 1000,
    currency: "USD",
    inStock: true,
    url: GOOGLE,
    fetchedAt: new Date(),
    ...over,
  }) as CurrentRow;

const ISBN = "9799999990777";
afterAll(async () => {
  await prisma.caPriceSample.deleteMany({ where: { isbn13: ISBN } });
  await prisma.book.deleteMany({ where: { isbn13: ISBN } });
  await closeDb();
});

test("old Google-only rows from unknown shops, and ebooks, aren't shown", () => {
  const shown = currentOf([
    row("Solaris Japan"),
    row("BookWalker", { format: "ebook" }),
    row("Amazon.com"),
    row("Google Play Books", {
      format: "ebook",
      url: "https://play.google.com/store/books/details?id=x",
    }),
    row("eBay", { source: "ebay", url: "https://www.ebay.com/itm/1" }),
  ]).map((r) => r.store);
  expect(shown.sort()).toEqual(["Amazon.com", "Google Play Books", "eBay"]);
});

test("in Canada, Canada's own stores are the known ones", () => {
  const shown = currentOf(
    [
      row("Indigo Books & Music", { currency: "CAD" }),
      row("Solaris Japan", { currency: "CAD" }),
      // a US store, not one of Canada's: Google's page only, so not shown
      row("Barnes & Noble", { currency: "CAD" }),
    ],
    new Set(),
    "ca",
  ).map((r) => r.store);
  expect(shown).toEqual(["Indigo Books & Music"]);
});

test("price history doesn't count old rows that can't link straight", async () => {
  await prisma.book.deleteMany({ where: { isbn13: ISBN } });
  await prisma.book.create({
    data: { isbn13: ISBN, title: "Zz Straight Links, Vol. 2" },
  });
  const at = new Date();
  const sample = (store: string, priceCents: number, url: string) =>
    prisma.priceSample.create({
      data: {
        isbn13: ISBN,
        store,
        priceCents,
        url,
        source: "shopping",
        fetchedAt: at,
      },
    });
  await sample("Solaris Japan", 1517, GOOGLE);
  await sample("Amazon.com", 1099, GOOGLE);
  await sample("Some Shop", 1050, "https://shop.example/x");
  const history = await getPriceHistory(ISBN, null);
  const newCopies = history.kinds.find((k) => k.kind === "new")!;
  expect(newCopies.listings).toBe(2);
  expect(newCopies.highCents).toBe(1099);
});

test("rows from other sources are never hidden, even with no link", async () => {
  const shown = currentOf([
    row("Better World Books", { source: "better-world-books", url: null }),
    row("Google Books", { source: "ebooks", format: "ebook", url: null }),
  ]).map((r) => r.store);
  expect(shown.sort()).toEqual(["Better World Books", "Google Books"]);
});

test("the usual price and Hard to find new don't count hidden rows", async () => {
  await prisma.book.deleteMany({ where: { isbn13: ISBN } });
  await prisma.book.create({
    data: { isbn13: ISBN, title: "Zz Straight Links, Vol. 2" },
  });
  const at = new Date();
  await prisma.priceSample.create({
    data: {
      isbn13: ISBN,
      store: "Solaris Japan",
      priceCents: 1517,
      url: GOOGLE,
      source: "shopping",
      fetchedAt: at,
    },
  });
  // a row with no link from Better World Books itself: counted
  await prisma.priceSample.create({
    data: {
      isbn13: ISBN,
      store: "Better World Books",
      priceCents: 999,
      url: null,
      source: "better-world-books",
      fetchedAt: at,
    },
  });
  expect(await getNewPriceMedian(ISBN)).toBe(999);
  await prisma.priceSample.deleteMany({
    where: { isbn13: ISBN, store: "Better World Books" },
  });
  expect(await getNewPriceMedian(ISBN)).toBeNull();
  await prisma.priceSourceCheck.create({
    data: { isbn13: ISBN, source: "shopping", checkedAt: at },
  });
  // the only new copy seen is a hidden one: no new copy seen at all
  expect((await getNewSightings([ISBN])).get(ISBN)?.lastNewAt).toBeNull();
});

test("price history keeps rows from other sources with no link", async () => {
  await prisma.book.deleteMany({ where: { isbn13: ISBN } });
  await prisma.book.create({
    data: { isbn13: ISBN, title: "Zz Straight Links, Vol. 2" },
  });
  await prisma.priceSample.create({
    data: {
      isbn13: ISBN,
      store: "Better World Books",
      priceCents: 999,
      url: null,
      source: "better-world-books",
      fetchedAt: new Date(),
    },
  });
  const history = await getPriceHistory(ISBN, null);
  expect(history.kinds.find((k) => k.kind === "new")?.listings).toBe(1);
});

// what a US page shows of these rows: every display path goes through
// shownCopies after currentOf
const shownUs = (rows: CurrentRow[], usual: number | null = null) =>
  shownCopies(currentOf(rows), usual, "us");

test("known stores first across sources: eBay's copy pushes out an unknown shop's", () => {
  const shown = shownUs([
    row("eBay", {
      source: "ebay",
      url: "https://www.ebay.com/itm/1",
      shippingCents: 0,
    }),
    row("Some Shop", { url: "https://shop.example/x" }),
    // a used copy from an unknown shop stays: nothing known has a used one
    row("Used Shop", { condition: "used", url: "https://used.example/x" }),
  ]).map((r) => r.store);
  expect(shown.sort()).toEqual(["Used Shop", "eBay"]);
});

test("a known copy a reader can't buy never pushes another shop out", () => {
  const old = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000);
  const shown = (known: Partial<CurrentRow>) =>
    shownUs([
      row("Books-A-Million", {
        source: "books-a-million",
        url: "https://www.booksamillion.com/p/x",
        ...known,
      }),
      row("Indie Comics", { url: "https://indie.example/x" }),
    ])
      .map((r) => r.store)
      .sort();
  expect(shown({ inStock: false })).toEqual([
    "Books-A-Million",
    "Indie Comics",
  ]);
  expect(shown({ fetchedAt: old })).toEqual([
    "Books-A-Million",
    "Indie Comics",
  ]);
  expect(shown({})).toEqual(["Books-A-Million"]);
});

test("a known copy that won't be shown (shipping unknown, unbelievable) never pushes another out", () => {
  const shown = (known: Partial<CurrentRow>) =>
    shownUs([
      row("eBay", {
        source: "ebay",
        url: "https://www.ebay.com/itm/1",
        priceCents: 900,
        ...known,
      }),
      row("Indie Comics", { url: "https://indie.example/x", priceCents: 1199 }),
    ])
      .map((r) => r.store)
      .sort();
  expect(shown({ shippingCents: null })).toEqual(["Indie Comics", "eBay"]);
  expect(shown({ shippingCents: 0 })).toEqual(["eBay"]);
});

test("a known copy the usual price rules out never pushes another out", () => {
  // an Amazon seller's "new" copy at half the usual price isn't believed
  const shown = shownUs(
    [
      row("Amazon.com - Bookseller", {
        url: "https://www.amazon.com/dp/x",
        priceCents: 700,
      }),
      row("Corner Comics", {
        url: "https://corner.example/x",
        priceCents: 1300,
      }),
    ],
    1400,
  ).map((r) => r.store);
  expect(shown).toEqual(["Corner Comics"]);
});

// the code's rule and the database's, on the same rows, in both countries
test.each(["us", "ca"] as Country[])(
  "isHiddenRow and shownSamples agree (%s)",
  async (country) => {
    const table = country === "us" ? prisma.priceSample : prisma.caPriceSample;
    await prisma.caPriceSample.deleteMany({ where: { isbn13: ISBN } });
    await prisma.book.deleteMany({ where: { isbn13: ISBN } });
    await prisma.book.create({
      data: { isbn13: ISBN, title: "Zz Straight Links, Vol. 2" },
    });
    const rows = [
      ["Solaris Japan", "print", GOOGLE, "shopping"],
      ["Amazon.com", "print", GOOGLE, "shopping"],
      ["Amazon.ca", "print", GOOGLE, "shopping"],
      ["Indigo Books & Music", "print", GOOGLE, "shopping"],
      [" Barnes & Noble ", "print", GOOGLE, "shopping"],
      ["Barnes and Noble", "print", GOOGLE, "shopping"],
      ["Powell’s Books", "print", GOOGLE, "shopping"],
      ["eBay - seller", "print", GOOGLE, "shopping"],
      ["Walmart", "print", GOOGLE, "shopping"],
      ["Amazon.com", "ebook", GOOGLE, "shopping"],
      ["BookWalker", "ebook", GOOGLE, "shopping"],
      [
        "Google Play Books",
        "ebook",
        "https://play.google.com/store/books/x",
        "shopping",
      ],
      ["Some Shop", "print", "https://shop.example/x", "shopping"],
      ["Some Shop", "print", null, "shopping"],
      ["Some Shop", "print", "", "shopping"],
      [
        "Some Shop",
        "print",
        "https://googleads.g.doubleclick.net/aclk?x",
        "shopping",
      ],
      ["Some Shop", "print", "https://ad.doubleclick.net/ddm/x", "shopping"],
      [
        "Google Books",
        "ebook",
        "https://www.google.com/books/edition/_/abc",
        "shopping",
      ],
      ["Barnes & Noble", "print", null, "shopping"],
      [
        "Some Shop",
        "print",
        "https://www.googleadservices.com/pagead/aclk?x",
        "shopping",
      ],
      ["Better World Books", "print", null, "better-world-books"],
      ["Google Books", "ebook", null, "ebooks"],
      ["Some Old Shop", "print", null, null],
      ["Some Old Shop", "print", GOOGLE, null],
      ["eBay", "print", "https://www.ebay.com/itm/1", "ebay"],
    ] as const;
    const made = [];
    for (const [store, format, url, source] of rows)
      made.push(
        await (table as typeof prisma.priceSample).create({
          data: {
            isbn13: ISBN,
            store: store.slice(0, 60),
            format,
            url,
            source,
            priceCents: 999,
          },
        }),
      );
    const shownInDb = await prisma.$queryRaw<{ id: bigint }[]>`
      SELECT id FROM ${tablesOf(country).samples}
      WHERE isbn13 = ${ISBN} AND ${shownSamples(country)}`;
    const dbShown = new Set(shownInDb.map((r) => r.id));
    for (const sample of made) {
      const hidden = isHiddenRow(sample, country);
      expect([sample.store, sample.format, sample.url, hidden]).toEqual([
        sample.store,
        sample.format,
        sample.url,
        !dbShown.has(sample.id),
      ]);
    }
  },
);
