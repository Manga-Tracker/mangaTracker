// Google Shopping rows saved before they had to link straight to the store
// (models/priceBooks.ts currentOf): one that can't is never shown, so no
// price is one a reader can't click through to
import { currentOf, type CurrentRow } from "../../models/priceBooks.js";
import { closeDb } from "./testDb.js";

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

afterAll(closeDb);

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
