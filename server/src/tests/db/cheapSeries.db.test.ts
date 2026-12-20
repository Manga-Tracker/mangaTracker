// "Complete series under $60" from the database (prices/cheapSeries.ts):
// saved prices only, in stock, at stores readers know, never Amazon's
import request from "supertest";
import { app } from "../../app.js";
import { forgetCheapSeries } from "../../prices/cheapSeries.js";
import { forgetKnownVolumes } from "../../prices/shelfService.js";
import { closeDb, prisma } from "./testDb.js";

const ONE = "9781999997005";
const TWO = "9781999997012";
// vols. 3 to 6, for a longer run
const MORE = [
  "9781999997029",
  "9781999997036",
  "9781999997043",
  "9781999997050",
];
const BOOKS = [ONE, TWO, ...MORE];
const SLUG = "zz-cheap-run";
const DAY_MS = 86_400_000;
const clear = async () => {
  await prisma.book.deleteMany({ where: { isbn13: { in: BOOKS } } });
  await prisma.seriesInfo.deleteMany({ where: { slug: SLUG } });
};

type Price = { store: string; source: string; cents: number; days?: number };
const priced = async (
  isbn13: string,
  { store, source, cents, days = 1 }: Price,
) => {
  const at = new Date(Date.now() - days * DAY_MS);
  await prisma.priceSample.create({
    data: {
      isbn13,
      store,
      source,
      priceCents: cents,
      fetchedAt: at,
      ...(store === "eBay" && { shippingCents: 0 }),
    },
  });
  await prisma.priceSourceCheck.create({
    data: { isbn13, source, checkedAt: at },
  });
};
const bam = { store: "Books-A-Million", source: "books-a-million" };
const ebay = { store: "eBay", source: "ebay" };
const listed = async () => {
  forgetCheapSeries();
  forgetKnownVolumes();
  const res = await request(app).get("/api/prices/cheap-series");
  expect(res.status).toBe(200);
  return (res.body.series as { name: string }[]).filter(
    (s) => s.name === "Zz Cheap Run",
  );
};

beforeEach(async () => {
  await clear();
  await prisma.seriesInfo.create({
    data: {
      slug: SLUG,
      info: {
        name: "Zz Cheap Run",
        altNames: [],
        anilistId: 999_000_777,
        coverUrl: null,
        status: "FINISHED",
        volumes: 2,
      },
    },
  });
  await prisma.book.createMany({
    data: [
      { isbn13: ONE, title: "Zz Cheap Run, Vol. 1" },
      { isbn13: TWO, title: "Zz Cheap Run, Vol. 2" },
    ],
  });
});
afterAll(async () => {
  await clear();
  forgetKnownVolumes();
  await closeDb();
});

test("a finished run with every volume priced is listed, whole", async () => {
  await priced(ONE, { ...bam, cents: 900, days: 3 });
  await priced(TWO, { ...ebay, cents: 1100 });
  expect(await listed()).toEqual([
    expect.objectContaining({
      volumes: 2,
      totalCents: 2000,
      shippingExtra: true,
    }),
  ]);
});

test("an Amazon seller's price is Amazon's: not counted", async () => {
  await priced(ONE, { ...bam, cents: 900 });
  const seller = { store: "Amazon.com - Bookseller", source: "serpapi" };
  await priced(TWO, { ...seller, cents: 700 });
  expect(await listed()).toEqual([]);
  // the same price at another store is
  await prisma.priceSample.updateMany({
    where: { isbn13: TWO },
    data: { store: "Books-A-Million" },
  });
  expect(await listed()).toEqual([
    expect.objectContaining({ totalCents: 1600 }),
  ]);
});

test("a volume only Amazon has, or only an old price: no total", async () => {
  await priced(ONE, { ...bam, cents: 900 });
  await priced(TWO, { store: "Amazon", source: "amazon", cents: 800 });
  expect(await listed()).toEqual([]);
  await priced(TWO, { ...bam, cents: 900, days: 40 });
  expect(await listed()).toEqual([]);
  await priced(TWO, { ...ebay, cents: 1200 });
  // Amazon's $8 isn't the one counted
  expect(await listed()).toEqual([
    expect.objectContaining({ totalCents: 2100 }),
  ]);
});

test("a run for a bigger budget is sent too, up to the highest", async () => {
  await prisma.seriesInfo.update({
    where: { slug: SLUG },
    data: {
      info: {
        name: "Zz Cheap Run",
        altNames: [],
        anilistId: 999_000_777,
        coverUrl: null,
        status: "FINISHED",
        volumes: 6,
      },
    },
  });
  await prisma.book.createMany({
    data: MORE.map((isbn13, i) => ({
      isbn13,
      title: `Zz Cheap Run, Vol. ${i + 3}`,
    })),
  });
  for (const isbn13 of BOOKS) await priced(isbn13, { ...ebay, cents: 2_500 });
  expect(await listed()).toEqual([
    expect.objectContaining({ totalCents: 15_000, shippingExtra: false }),
  ]);
  // $204 in all
  await prisma.priceSample.updateMany({
    where: { isbn13: { in: BOOKS } },
    data: { priceCents: 3_400 },
  });
  expect(await listed()).toEqual([]);
});
