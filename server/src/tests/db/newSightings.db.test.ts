// When a volume was last seen new, and how many stores looked lately
// (models/priceHistory.ts getNewSightings): what "Hard to find new" goes by.
// Times worked out from the real clock
import { getNewSightings } from "../../models/priceHistory.js";
import { closeDb, prisma } from "./testDb.js";

const ISBN = "9781999999962";
const DAY_MS = 86_400_000;
const remove = () => prisma.book.deleteMany({ where: { isbn13: ISBN } });

beforeEach(remove);
afterAll(async () => {
  await remove();
  await closeDb();
});

const look = (source: string, days: number) =>
  prisma.priceSourceCheck.create({
    data: {
      isbn13: ISBN,
      source,
      checkedAt: new Date(Date.now() - days * DAY_MS),
    },
  });
const sample = (condition: string, days: number, format = "print") =>
  prisma.priceSample.create({
    data: {
      isbn13: ISBN,
      store: "Somewhere",
      priceCents: 1299,
      condition,
      format,
      source: "ebay",
      fetchedAt: new Date(Date.now() - days * DAY_MS),
    },
  });

test("the last new print copy, and the stores that looked this month", async () => {
  await prisma.book.create({
    data: { isbn13: ISBN, title: "Zz Sightings, Vol. 1" },
  });
  await look("ebay", 2);
  await look("better-world-books", 5);
  // a look from long ago, and an ebook store's, don't count
  await look("books-a-million", 90);
  await look("ebooks", 1);
  await sample("new", 60);
  // newer, but used, or an ebook: not a new print copy
  await sample("used", 3);
  await sample("new", 1, "ebook");

  const seen = (await getNewSightings([ISBN])).get(ISBN)!;
  expect(seen.storesLooked).toBe(2);
  const daysSince = (Date.now() - seen.lastNewAt!.getTime()) / DAY_MS;
  expect(Math.round(daysSince)).toBe(60);
});

test("no looks lately: nothing to go by", async () => {
  await prisma.book.create({
    data: { isbn13: ISBN, title: "Zz Sightings, Vol. 1" },
  });
  await look("ebay", 120);
  expect((await getNewSightings([ISBN])).get(ISBN)).toBeUndefined();
});
