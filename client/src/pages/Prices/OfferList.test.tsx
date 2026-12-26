// @vitest-environment jsdom
// The stamps on a volume's prices: the cheapest used or resold copy only
// gets one when it's cheaper than a new copy, and it's named for what it is
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import type { Offer } from "../../lib/types";
import OfferList from "./OfferList";

const offer = (
  store: string,
  condition: string,
  priceCents: number,
  more: Partial<Offer> = {},
): Offer => ({
  store,
  condition,
  priceCents,
  format: "print",
  currency: "USD",
  inStock: true,
  url: `https://store.example/${encodeURIComponent(store)}`,
  affiliate: false,
  fetchedAt: "2026-12-26T13:30:00Z",
  knownStore: true,
  ...more,
});
// cheapest first, as the server sends them
const show = (...offers: Offer[]) =>
  render(
    <OfferList
      offers={offers}
      formatPrice={(cents) => `$${(cents / 100).toFixed(2)}`}
    />,
  );
// a store's row, all its words
const row = (store: string) =>
  screen.getByRole("link", { name: new RegExp(`^${store},`) }).textContent;
afterEach(cleanup);

test("a used copy that costs more than a new one gets no stamp", () => {
  show(offer("Amazon", "new", 971), offer("Better World Books", "used", 1193));
  expect(row("Amazon")).toContain("Lowest overall");
  expect(row("Better World Books")).toBe(
    "Better World BooksUsed$11.93Go to store",
  );
});

test("nor does one that costs the same", () => {
  show(offer("Amazon", "new", 971), offer("Better World Books", "used", 971));
  expect(row("Better World Books")).not.toMatch(/cheapest|resold/i);
});

test("a reseller's copy dearer than a new one is only named under the store", () => {
  show(offer("Amazon", "new", 971), offer("Mercari", "marketplace", 1500));
  expect(row("Mercari")).toBe("MercariResold$15.00Go to store");
});

const ebook = offer("Kindle", "new", 500, { format: "ebook" });
test("a used copy under the new price is the cheapest used", () => {
  show(
    ebook,
    offer("Better World Books", "used", 700),
    offer("Amazon", "new", 971),
  );
  expect(row("Better World Books")).toContain("Cheapest used");
});

test("a reseller's copy is never called used", () => {
  show(
    ebook,
    offer("Mercari", "marketplace", 700),
    offer("Amazon", "new", 971),
  );
  expect(row("Mercari")).toContain("Cheapest resold");
  expect(row("Mercari")).not.toMatch(/used/i);
});

test("eBay's shipping counts: a used copy dearer once posted gets no stamp", () => {
  show(
    offer("Amazon", "new", 971),
    offer("eBay", "used", 900, { shippingCents: 400 }),
  );
  expect(row("eBay")).not.toMatch(/cheapest/i);
});
