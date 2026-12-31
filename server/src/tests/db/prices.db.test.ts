// A volume's prices, by source group (models/priceQueries.ts): each group's
// last check replaces only that group's prices, a store's own listing wins
// over Google Shopping's row for it, and the shelf, series and home page
// prices all read the same "prices now". No price search is ever made here.
import priceQueries from "../../models/priceQueries.js";
import { fetchProviders, freshForMs, groupOf } from "../../prices/service.js";
import type { Offer, Provider } from "../../prices/types.js";
import { closeDb, prisma } from "./testDb.js";
import request from "supertest";
import { app } from "../../app.js";

// a test book of its own, removed before and after (its prices go with it)
const ISBN = "9781999999993";
const removeBook = () => prisma.book.deleteMany({ where: { isbn13: ISBN } });

beforeEach(async () => {
  await removeBook();
  await prisma.book.create({
    data: { isbn13: ISBN, title: "Test Series, Vol. 1" },
  });
});
afterAll(async () => {
  await removeBook();
  await closeDb();
});

// (an eBay copy ships free unless a test says otherwise, so its price is what
// a reader pays: prices/shipping.ts)
const offer = (over: Partial<Offer>): Offer => ({
  ...(over.store?.startsWith("eBay") && { shippingCents: 0 }),
  store: "Kinokuniya",
  format: "print",
  condition: "new",
  priceCents: 1200,
  currency: "USD",
  inStock: true,
  url: "https://kinokuniya.example/book",
  ...over,
});

const prices = async () =>
  (await priceQueries.getCurrentOffers(ISBN)).map(
    (o) => `${o.store} ${o.condition} ${o.priceCents}`,
  );

const tick = () => new Promise((r) => setTimeout(r, 5));

test("a group's new check replaces only that group's prices", async () => {
  await priceQueries.saveCheck(
    ISBN,
    ["serpapi", "ebay"],
    new Map([
      // a known store: an unknown shop's copy would give way to eBay's
      // (models/priceBooks.ts currentOf, known stores first)
      ["shopping", [offer({ store: "Barnes & Noble" })]],
      [
        "ebay",
        [
          offer({
            store: "eBay",
            priceCents: 900,
            url: "https://www.ebay.com/itm/1",
          }),
        ],
      ],
    ]),
  );
  await tick();
  // three days on, only eBay looks again
  await priceQueries.saveCheck(
    ISBN,
    ["ebay"],
    new Map([
      [
        "ebay",
        [
          offer({
            store: "eBay",
            priceCents: 800,
            url: "https://www.ebay.com/itm/2",
          }),
        ],
      ],
    ]),
  );
  expect(await prices()).toEqual(["eBay new 800", "Barnes & Noble new 1200"]);
  const checks = await priceQueries.getSourceChecks(ISBN);
  expect([...checks.keys()].sort()).toEqual(["ebay", "shopping"]);
  expect(checks.get("ebay")!.getTime()).toBeGreaterThan(
    checks.get("shopping")!.getTime(),
  );
});

test("a group that looked and found nothing clears its old prices", async () => {
  await priceQueries.saveCheck(
    ISBN,
    ["serpapi"],
    new Map([["shopping", [offer({})]]]),
  );
  await tick();
  await priceQueries.saveCheck(ISBN, [], new Map([["shopping", []]]));
  expect(await prices()).toEqual([]);
});

test("a store's own listing wins over Google Shopping's row for that store", async () => {
  await priceQueries.saveCheck(
    ISBN,
    ["serpapi", "serpapi-amazon"],
    new Map([
      [
        "shopping",
        [
          offer({
            store: "Amazon",
            priceCents: 1000,
            url: "https://www.google.com/shopping/x",
          }),
        ],
      ],
      [
        "amazon",
        [
          offer({
            store: "Amazon",
            priceCents: 1100,
            url: "https://www.amazon.com/dp/1",
          }),
        ],
      ],
    ]),
  );
  const [only] = await priceQueries.getCurrentOffers(ISBN);
  expect(only?.url).toBe("https://www.amazon.com/dp/1");
  expect(await prices()).toEqual(["Amazon new 1100"]);
});

test("shelf and series prices read the prices now, across groups", async () => {
  await priceQueries.saveCheck(
    ISBN,
    ["serpapi"],
    new Map([["shopping", [offer({ priceCents: 1300 })]]]),
  );
  await tick();
  await priceQueries.saveCheck(
    ISBN,
    ["ebay"],
    new Map([
      [
        "ebay",
        [
          offer({
            store: "eBay",
            priceCents: 1250,
            url: "https://www.ebay.com/itm/3",
          }),
        ],
      ],
    ]),
  );
  const known = (await priceQueries.getKnownPrices([ISBN])).get(ISBN);
  expect(known?.priceCents).toBe(1250);
});

test("the copies route gives the store behind that price, and the way to it", async () => {
  await priceQueries.saveCheck(
    ISBN,
    ["ebay", "books-a-million"],
    new Map([
      ["ebay", [offer({ store: "eBay", priceCents: 1250 })]],
      [
        "books-a-million",
        [offer({ store: "Books-A-Million", priceCents: 999 })],
      ],
    ]),
  );
  const known = await request(app).get(`/api/prices/known?isbns=${ISBN}`);
  const res = await request(app).get(`/api/prices/copies?isbns=${ISBN}`);
  expect(res.status).toBe(200);
  expect(res.body[ISBN]).toMatchObject({
    cents: (known.body as Record<string, number>)[ISBN],
    store: "Books-A-Million",
    inStock: true,
  });
  expect(res.body[ISBN].url).toMatch(/^https:/);
  expect(typeof res.body[ISBN].affiliate).toBe("boolean");
  // its shipping isn't known: nothing is said of it
  expect(res.body[ISBN]).not.toHaveProperty("shippingCents");
  const bad = await request(app).get("/api/prices/copies?isbns=123");
  expect(bad.status).toBe(400);
});

test("the copies route gives the used copy when it's asked for", async () => {
  await priceQueries.saveCheck(
    ISBN,
    ["ebay"],
    new Map([
      [
        "ebay",
        [
          offer({ store: "eBay", priceCents: 1250 }),
          offer({ store: "eBay", priceCents: 700, condition: "used" }),
        ],
      ],
    ]),
  );
  const used = (await priceQueries.getCheapestCopies([ISBN])).get(ISBN)!.used!;
  const res = await request(app).get(`/api/prices/copies?isbns=${ISBN}&used=1`);
  expect(res.status).toBe(200);
  expect(res.body[ISBN]).toMatchObject({ cents: used.cents, store: "eBay" });
  // left out, the new one, as before
  const fresh = await request(app).get(`/api/prices/copies?isbns=${ISBN}`);
  expect(fresh.body[ISBN].cents).toBeGreaterThan(used.cents);
});

test("the known-price route gives Buy next's price, by ISBN", async () => {
  await priceQueries.saveCheck(
    ISBN,
    ["ebay"],
    new Map([["ebay", [offer({ store: "eBay", priceCents: 1250 })]]]),
  );
  const res = await request(app).get(`/api/prices/known?isbns=${ISBN}`);
  expect(res.status).toBe(200);
  expect(res.body).toEqual({
    [ISBN]: (await priceQueries.getKnownPrices([ISBN])).get(ISBN)!.priceCents,
  });
  // a volume with no saved price is left out; a bad list is turned away
  const none = await request(app).get("/api/prices/known?isbns=9780000000002");
  expect(none.body).toEqual({});
  const bad = await request(app).get("/api/prices/known?isbns=123");
  expect(bad.status).toBe(400);
  // a big shelf's next volumes in one ask; past 200 is turned away
  const many = (n: number) =>
    Array.from(
      { length: n },
      (_, i) => `978000000${String(i).padStart(4, "0")}`,
    ).join(",");
  expect(
    (await request(app).get(`/api/prices/known?isbns=${many(150)}`)).status,
  ).toBe(200);
  expect(
    (await request(app).get(`/api/prices/known?isbns=${many(201)}`)).status,
  ).toBe(400);
});

test("eBay's free API looks again after 3 days, every paid search after 20", () => {
  const DAY = 24 * 60 * 60 * 1000;
  expect(groupOf({ id: "ebay" })).toBe("ebay");
  expect(groupOf({ id: "serpapi-ebay" })).toBe("ebay");
  expect(groupOf({ id: "serpapi" })).toBe("shopping");
  expect(groupOf({ id: "serpapi-amazon" })).toBe("amazon");
  expect(freshForMs({ id: "ebay" })).toBe(3 * DAY);
  // eBay through SerpApi is a paid search: it keeps to the 20 days
  expect(freshForMs({ id: "serpapi-ebay" })).toBe(20 * DAY);
  expect(freshForMs({ id: "serpapi" })).toBe(20 * DAY);
  expect(freshForMs({ id: "serpapi-amazon" })).toBe(20 * DAY);
});

test("with no live price, the free stores look again after an hour", () => {
  const HOUR = 60 * 60 * 1000;
  const DAY = 24 * HOUR;
  const unpriced = false;
  expect(freshForMs({ id: "ebay" }, unpriced)).toBe(HOUR);
  expect(freshForMs({ id: "books-a-million" }, unpriced)).toBe(HOUR);
  expect(freshForMs({ id: "better-world-books" }, unpriced)).toBe(HOUR);
  // paid searches keep their 20 days, so a sold-out book can't spend them
  expect(freshForMs({ id: "serpapi" }, unpriced)).toBe(20 * DAY);
  expect(freshForMs({ id: "serpapi-ebay" }, unpriced)).toBe(20 * DAY);
  // a volume with prices keeps the usual wait
  expect(freshForMs({ id: "ebay" }, true)).toBe(3 * DAY);
});

// ---------- a live check, with stand-in sources (no network) ----------

const source = (id: string, offers: Offer[] | Error): Provider => ({
  id,
  store: id,
  enabled: () => true,
  fetchOffers: async () => {
    if (offers instanceof Error) throw offers;
    return offers;
  },
});

const book = () => prisma.book.findUniqueOrThrow({ where: { isbn13: ISBN } });

test("Google Shopping's own old prices don't stop it looking again", async () => {
  await priceQueries.saveCheck(
    ISBN,
    ["serpapi"],
    new Map([
      ["shopping", [offer({ store: "Barnes & Noble", priceCents: 1099 })]],
    ]),
  );
  await tick();
  // eBay finds nothing, so only Google Shopping has a print copy: it's asked
  let asked = false;
  const shopping = source("serpapi", [
    offer({ store: "Barnes & Noble", priceCents: 1050 }),
  ]);
  const spy = {
    ...shopping,
    fetchOffers: async () => (
      (asked = true),
      shopping.fetchOffers("", AbortSignal.timeout(1000), await book())
    ),
  };
  await fetchProviders(ISBN, await book(), [source("ebay", []), spy]);
  expect(asked).toBe(true);
  expect(await prices()).toEqual(["Barnes & Noble new 1050"]);
});

test("when no source answers, prices stay and the check date doesn't move", async () => {
  await priceQueries.saveCheck(
    ISBN,
    ["serpapi", "serpapi-amazon"],
    new Map([
      ["shopping", [offer({ store: "Barnes & Noble", priceCents: 1099 })]],
      [
        "amazon",
        [
          offer({
            store: "Amazon",
            priceCents: 999,
            url: "https://www.amazon.com/dp/1",
          }),
        ],
      ],
    ]),
  );
  const lastBefore = await priceQueries.getLastCheck(ISBN);
  await tick();
  // eBay fails: no source answers, so nothing is saved
  await fetchProviders(ISBN, await book(), [
    source("ebay", new Error("timed out")),
  ]);
  expect(await priceQueries.getLastCheck(ISBN)).toEqual(lastBefore);
  expect(await prices()).toEqual(["Amazon new 999", "Barnes & Noble new 1099"]);
});

test("Google Shopping found not needed is marked as looked at, without moving the check date", async () => {
  await priceQueries.saveCheck(
    ISBN,
    ["serpapi-amazon"],
    new Map([
      [
        "amazon",
        [
          offer({
            store: "Amazon",
            priceCents: 999,
            url: "https://www.amazon.com/dp/1",
          }),
        ],
      ],
    ]),
  );
  const lastBefore = await priceQueries.getLastCheck(ISBN);
  await tick();
  // only Shopping is due, and Amazon has a print copy: it isn't asked
  let asked = false;
  await fetchProviders(ISBN, await book(), [
    { ...source("serpapi", []), fetchOffers: async () => ((asked = true), []) },
  ]);
  expect(asked).toBe(false);
  expect((await priceQueries.getSourceChecks(ISBN)).has("shopping")).toBe(true);
  expect(await priceQueries.getLastCheck(ISBN)).toEqual(lastBefore);
  expect(await prices()).toEqual(["Amazon new 999"]);
});

test("once eBay's own source has looked, Google Shopping's old eBay row stops showing", async () => {
  await priceQueries.saveCheck(
    ISBN,
    ["serpapi"],
    new Map([
      [
        "shopping",
        [
          offer({
            store: "eBay",
            condition: "used",
            priceCents: 500,
            url: "https://www.google.com/shopping/e",
          }),
        ],
      ],
    ]),
  );
  await tick();
  // eBay's API finds no used copy any more
  await priceQueries.saveCheck(ISBN, ["ebay"], new Map([["ebay", []]]));
  expect(await prices()).toEqual([]);
});

test("an eBay-only check still drops a 'new' copy far above the big stores'", async () => {
  await priceQueries.saveCheck(
    ISBN,
    ["serpapi-amazon"],
    new Map([
      [
        "amazon",
        [
          offer({
            store: "Amazon",
            priceCents: 1000,
            url: "https://www.amazon.com/dp/1",
          }),
        ],
      ],
    ]),
  );
  await tick();
  await fetchProviders(ISBN, await book(), [
    source("ebay", [
      offer({
        store: "eBay",
        priceCents: 3000,
        url: "https://www.ebay.com/itm/9",
      }),
    ]),
  ]);
  expect(await prices()).toEqual(["Amazon new 1000"]);
  // eBay still looked, and found nothing it believes
  expect((await priceQueries.getSourceChecks(ISBN)).has("ebay")).toBe(true);
});

test("an out-of-stock print copy doesn't stop Google Shopping looking", async () => {
  await priceQueries.saveCheck(
    ISBN,
    ["walmart"],
    new Map([
      [
        "walmart",
        [
          offer({
            store: "Walmart",
            inStock: false,
            url: "https://www.walmart.com/ip/1",
          }),
        ],
      ],
    ]),
  );
  await tick();
  let asked = false;
  await fetchProviders(ISBN, await book(), [
    { ...source("serpapi", []), fetchOffers: async () => ((asked = true), []) },
  ]);
  expect(asked).toBe(true);
});

test("one store spelled two ways is one row, named as the store links name it", async () => {
  await priceQueries.saveCheck(
    ISBN,
    ["serpapi"],
    new Map([
      [
        "shopping",
        [
          offer({ store: "Barnes and Noble", priceCents: 1100 }),
          offer({ store: "Barnes & Noble", priceCents: 1050 }),
        ],
      ],
    ]),
  );
  // and of the two copies from the same look, the cheaper
  expect(await prices()).toEqual(["Barnes & Noble new 1050"]);
});

test("a box set is listed, but never counts as the volume's price", async () => {
  await priceQueries.saveCheck(
    ISBN,
    ["ebay"],
    new Map([
      [
        "ebay",
        [
          offer({
            store: "eBay",
            priceCents: 1300,
            url: "https://www.ebay.com/itm/1",
          }),
          // cheaper than the single copy, as a pick-one listing would be
          offer({
            store: "eBay",
            format: "set",
            priceCents: 900,
            url: "https://www.ebay.com/itm/2",
          }),
        ],
      ],
    ]),
  );
  expect(await prices()).toEqual(["eBay new 900", "eBay new 1300"]);
  expect(
    (await priceQueries.getKnownPrices([ISBN])).get(ISBN)?.priceCents,
  ).toBe(1300);
  expect(await priceQueries.getNewPriceMedian(ISBN)).toBe(1300);
  const history = await priceQueries.getPriceHistory(ISBN);
  expect(history.kinds.map((k) => k.lowCents)).toEqual([1300]);
});

test("with a Books-A-Million price, Google Shopping isn't asked", async () => {
  let asked = false;
  const spy = {
    ...source("serpapi", []),
    fetchOffers: async () => ((asked = true), []),
  };
  const bam = offer({
    store: "Books-A-Million",
    priceCents: 959,
    url: "https://www.jdoqocy.com/click-1",
  });
  // found in this same check
  await fetchProviders(ISBN, await book(), [
    source("books-a-million", [bam]),
    spy,
  ]);
  expect(asked).toBe(false);
  // or saved from its last check, with only Google Shopping due now
  await tick();
  await fetchProviders(ISBN, await book(), [spy]);
  expect(asked).toBe(false);
  expect(await prices()).toEqual(["Books-A-Million new 959"]);
});

test("a cover only Google Books has still counts as a cover", async () => {
  const { hasNoCover, getCoverIds } =
    await import("../../models/coversAndSitemap.js");
  // Open Library has none for either; Google Books has one for the first
  // (a volume that isn't out yet is often only there)
  // (this file keeps its rows between runs: start from none of these two)
  const isbns = ["9780000000141", "9780000000142"];
  await prisma.editionCover.deleteMany({ where: { isbn13: { in: isbns } } });
  await prisma.editionCover.createMany({
    data: [
      {
        isbn13: "9780000000141",
        coverId: null,
        fallbackUrl: "https://books.google.com/books/content?id=x",
        fallbackCheckedAt: new Date(),
      },
      { isbn13: "9780000000142", coverId: null, fallbackCheckedAt: new Date() },
    ],
  });
  const rows = await getCoverIds(isbns);
  const row = (isbn13: string) => rows.find((r) => r.isbn13.trim() === isbn13);
  expect(hasNoCover(row("9780000000141"))).toBe(false);
  expect(hasNoCover(row("9780000000142"))).toBe(true);
  // never looked up: not known to have none
  expect(hasNoCover(undefined)).toBe(false);
  await prisma.editionCover.deleteMany({ where: { isbn13: { in: isbns } } });
});

test("the cheapest copy counts eBay's shipping, and passes over unknown shipping", async () => {
  const check = async (shippingCents: number | null) => {
    await removeBook();
    await prisma.book.create({
      data: { isbn13: ISBN, title: "Test Series, Vol. 1" },
    });
    await priceQueries.saveCheck(
      ISBN,
      ["serpapi", "ebay"],
      new Map([
        ["shopping", [offer({ store: "Barnes & Noble", priceCents: 1000 })]],
        [
          "ebay",
          [
            offer({
              store: "eBay",
              priceCents: 700,
              shippingCents,
              url: "https://www.ebay.com/itm/9",
            }),
          ],
        ],
      ]),
    );
    const copies = await priceQueries.getCheapestCopies([ISBN]);
    const known = await priceQueries.getKnownPrices([ISBN]);
    return {
      cheapest: copies.get(ISBN)?.new,
      known: known.get(ISBN)?.priceCents,
    };
  };
  // $7 shipped free: eBay's the cheapest, at what a reader pays
  expect(await check(0)).toMatchObject({
    cheapest: { store: "eBay", cents: 700, shippingCents: 0 },
    known: 700,
  });
  // $7 + $5 shipping: Barnes & Noble's $10 is cheaper
  expect(await check(500)).toMatchObject({
    cheapest: { store: "Barnes & Noble", cents: 1000 },
    known: 1000,
  });
  // shipping at checkout: never the cheapest
  expect(await check(null)).toMatchObject({
    cheapest: { store: "Barnes & Noble", cents: 1000 },
    known: 1000,
  });
});

test("an eBay box set's old listing is gone, another store's stays", async () => {
  const set = (store: string, url: string) =>
    offer({ store, url, format: "set", priceCents: 9999 });
  await priceQueries.saveCheck(
    ISBN,
    ["ebay", "books-a-million"],
    new Map([
      ["ebay", [set("eBay", "https://www.ebay.com/itm/1")]],
      [
        "books-a-million",
        [set("Books-A-Million", "https://www.booksamillion.com/p/1")],
      ],
    ]),
  );
  const stores = async () =>
    (await priceQueries.getCollectionOffers([ISBN])).map((o) => o.store).sort();
  expect(await stores()).toEqual(["Books-A-Million", "eBay"]);
  await prisma.$executeRaw`UPDATE price_samples SET fetched_at = fetched_at - interval '5 days'`;
  await prisma.$executeRaw`UPDATE price_source_checks SET checked_at = checked_at - interval '5 days'`;
  expect(await stores()).toEqual(["Books-A-Million"]);
});

// ---------- another book's price, in this one's answer ----------

const OTHER = "9781999999986";
const amazon = (cents: number) =>
  offer({
    store: "Amazon",
    priceCents: cents,
    url: "https://www.amazon.com/dp/1",
  });
const amazonGiving = (own: Offer[], other: Offer[]): Provider => ({
  ...source("serpapi-amazon", own),
  fetchOffers: async (_isbn, _signal, _book, noteOther) => {
    noteOther?.(OTHER, other);
    return own;
  },
});
const removeOther = () => prisma.book.deleteMany({ where: { isbn13: OTHER } });

// (saved without the check waiting on it)
const othersSaved = () => new Promise((r) => setTimeout(r, 300));

test("a price found for another book is saved as that book's own look", async () => {
  await removeOther();
  try {
    // a book we don't know is never made from a store's answer
    await fetchProviders(ISBN, await book(), [
      amazonGiving([amazon(1874)], [amazon(3240)]),
    ]);
    await othersSaved();
    expect(await prices()).toEqual(["Amazon new 1874"]);
    expect(await priceQueries.getBook(OTHER)).toBeNull();

    await prisma.book.create({
      data: { isbn13: OTHER, title: "Test Series Deluxe Edition, Vol. 1" },
    });
    await priceQueries.saveCheck(
      OTHER,
      ["ebay"],
      new Map([["ebay", [offer({ store: "eBay", priceCents: 3500 })]]]),
    );
    await tick();
    await fetchProviders(ISBN, await book(), [
      amazonGiving([], [amazon(3240)]),
    ]);
    await othersSaved();
    // this book had none; the other keeps its other stores' prices
    expect(await prices()).toEqual([]);
    const theirs = await priceQueries.getCurrentOffers(OTHER);
    expect(theirs.map((o) => `${o.store} ${o.priceCents}`)).toEqual([
      "Amazon 3240",
      "eBay 3500",
    ]);
    // so its own paid search waits its 20 days
    const looks = await priceQueries.getSourceChecks(OTHER);
    expect(Date.now() - looks.get("amazon")!.getTime()).toBeLessThan(60_000);
    expect((await priceQueries.getLastCheck(OTHER))?.sources).toContain("fill");

    // one showing a Kindle price keeps it: this answer says nothing of it
    await tick();
    await priceQueries.saveCheck(
      OTHER,
      ["serpapi-amazon"],
      new Map([["amazon", [{ ...amazon(999), format: "ebook" }]]]),
    );
    await tick();
    await fetchProviders(ISBN, await book(), [
      amazonGiving([], [amazon(3000)]),
    ]);
    await othersSaved();
    const kept = await priceQueries.getCurrentOffers(OTHER);
    expect(
      kept.filter((o) => o.store === "Amazon").map((o) => o.priceCents),
    ).toEqual([999]);
  } finally {
    await removeOther();
  }
});
