// The sitemap's volumes (models/coversAndSitemap.ts getSitemapEntries): only
// volumes whose page still shows prices, so search engines' visits go to
// pages worth indexing. No price search is made here.
import { getSitemapEntries } from "../../models/coversAndSitemap.js";
import {
  hasOwnPage,
  volumesWorthListing,
} from "../../controllers/seoController.js";
import userQueries from "../../models/userQueries.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const FRESH = "9781999999986";
const STALE = "9781999999979";
const removeBooks = () =>
  prisma.book.deleteMany({ where: { isbn13: { in: [FRESH, STALE] } } });

beforeEach(async () => {
  await emptyDb();
  await removeBooks();
});
afterAll(async () => {
  await removeBooks();
  await closeDb();
});

const DAY_MS = 86_400_000;

// a volume priced by eBay `days` ago: its check and the sample it found
async function pricedAgo(isbn13: string, days: number, now: number) {
  const at = new Date(now - days * DAY_MS);
  await prisma.book.create({
    data: { isbn13, title: `Zz Sitemap Series, Vol. ${days}` },
  });
  await prisma.priceSourceCheck.create({
    data: { isbn13, source: "ebay", checkedAt: at },
  });
  await prisma.priceSample.create({
    data: {
      isbn13,
      store: "eBay",
      priceCents: 999,
      source: "ebay",
      fetchedAt: at,
    },
  });
}

test("a volume is listed only while its page still shows a price", async () => {
  const now = Date.now();
  await pricedAgo(FRESH, 10, now);
  await pricedAgo(STALE, 120, now);
  const listed = (await getSitemapEntries(now)).volumes.map((v) =>
    v.isbn13.trim(),
  );
  expect(listed).toContain(FRESH);
  expect(listed).not.toContain(STALE);
});

// Of those, only volumes people look for (controllers/seoController.ts
// volumesWorthListing): a popular series' or one on a shelf or To buy list.
// The test series is neither popular nor on any shelf
test("a priced volume nobody follows is left out, and listed once it's on a To buy list", async () => {
  const now = Date.now();
  await pricedAgo(FRESH, 10, now);
  const priced = (await getSitemapEntries(now)).volumes;
  const listed = async () =>
    (await volumesWorthListing(priced, new Date(now))).map((v) =>
      v.isbn13.trim(),
    );
  expect(await listed()).not.toContain(FRESH);

  const userId = (await userQueries.addUser(
    "sitemapreader",
    "a good password",
  ))!;
  await prisma.toBuy.create({ data: { userId, isbn13: FRESH } });
  expect(await listed()).toContain(FRESH);
});

// every series route asks for a name of 2 letters or more: CLAMP's X has no
// page at /prices/series/x, so it stays out of the sitemap
test("a series whose address can't open isn't listed", () => {
  expect(hasOwnPage("X")).toBe(false);
  expect(hasOwnPage("X!")).toBe(false);
  expect(hasOwnPage("Berserk")).toBe(true);
  expect(hasOwnPage("NANA")).toBe(true);
});
