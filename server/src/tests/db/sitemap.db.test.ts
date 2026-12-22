// The sitemap's volumes (models/coversAndSitemap.ts getSitemapEntries): only
// volumes whose page still shows prices, so search engines' visits go to
// pages worth indexing. No price search is made here.
import { getSitemapEntries } from "../../models/coversAndSitemap.js";
import { hasOwnPage } from "../../controllers/seoController.js";
import { VOLUMES_BEING_RECHECKED } from "../../prices/sitemapHold.js";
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

// volume pages are out of the sitemap but for the ones Google is still
// rechecking (prices/sitemapHold.ts), each named by its full address
test("the volume pages kept for Google's recheck are whole addresses", () => {
  expect(VOLUMES_BEING_RECHECKED).toHaveLength(67);
  for (const path of VOLUMES_BEING_RECHECKED)
    expect(path).toMatch(/^\/prices\/97[89]\d{10}\/[a-z0-9-]+$/);
  expect(new Set(VOLUMES_BEING_RECHECKED).size).toBe(67);
});

// every series route asks for a name of 2 letters or more: CLAMP's X has no
// page at /prices/series/x, so it stays out of the sitemap
test("a series whose address can't open isn't listed", () => {
  expect(hasOwnPage("X")).toBe(false);
  expect(hasOwnPage("X!")).toBe(false);
  expect(hasOwnPage("Berserk")).toBe(true);
  expect(hasOwnPage("NANA")).toBe(true);
});
