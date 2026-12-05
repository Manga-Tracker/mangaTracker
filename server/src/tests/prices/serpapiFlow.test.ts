// The whole Google Shopping row flow (prices/providers/serpapi.ts), with
// SerpApi faked: no search is spent. Built on To Love Ru, Vol. 2's real
// results on 2026-12-04
import { jest } from "@jest/globals";

let results: object[] = [];
jest.unstable_mockModule("../../prices/providers/serpapiClient.js", () => ({
  serpApiEnabled: () => true,
  searchSerpApi: async () => ({ shopping_results: results }),
}));
const { default: serpapi } = await import("../../prices/providers/serpapi.js");

const BOOK = { title: "To Love Ru, Vol. 2" } as never;
const GOOGLE = "https://www.google.com/search?ibp=oshop&q=x";
const row = (source: string, price: number, over: object = {}) => ({
  title: "To Love Ru, Vol. 2",
  source,
  extracted_price: price,
  product_link: GOOGLE,
  ...over,
});
const fetched = async () =>
  (await serpapi.fetchOffers("9781642755077", AbortSignal.timeout(5000), BOOK))
    .map((o) => `${o.store} ${o.format} ${o.condition}`)
    .sort();

test("the To Love Ru results: junk and Google-only shops go", async () => {
  results = [
    // with their own links, so it's the title and the shop that drop them
    row("Solaris Japan", 15.17, {
      title: "Motto To Love Ru Vol. 2 Blu-ray CD Limited Edition",
      link: "https://solarisjapan.com/products/x",
    }),
    row("Mercari Japan", 6.7, { link: "https://jp.mercari.com/item/x" }),
    row("BookWalker", 9.99),
    row("Google Play Books", 9.99, {
      product_link: "https://play.google.com/store/books/details?id=x",
    }),
  ];
  // BookWalker's only link is Google's page, and an ebook can't be sent to
  // a print-ISBN search; Google Play links to itself
  expect(await fetched()).toEqual(["Google Play Books ebook new"]);
});

test("a known store's copy keeps Google's row, sent to the store later", async () => {
  results = [row("Amazon.com", 10.99), row("Barnes & Noble", 11.99)];
  expect(await fetched()).toEqual([
    "Amazon.com print new",
    "Barnes & Noble print new",
  ]);
});

test("every shop is kept here: known stores first comes once the usual price has judged them", async () => {
  results = [
    row("Amazon.com", 10.99),
    row("Some Comic Shop", 9.5, { link: "https://comicshop.example/tlr2" }),
  ];
  expect(await fetched()).toEqual([
    "Amazon.com print new",
    "Some Comic Shop print new",
  ]);
});

test("a rare volume: another shop with its own link is kept", async () => {
  results = [
    row("Some Comic Shop", 9.5, { link: "https://comicshop.example/tlr2" }),
    // without its own link it can't be sent straight there
    row("Another Shop", 9.75),
  ];
  expect(await fetched()).toEqual(["Some Comic Shop print new"]);
});

test("only a web link is the store's own: never javascript: or data:", async () => {
  results = [row("Some Comic Shop", 9.5, { link: "javascript:alert(1)" })];
  expect(await fetched()).toEqual([]);
});

test("an empty or non-web product link is no link", async () => {
  results = [
    row("Some Comic Shop", 9.5, { product_link: "" }),
    row("Other Comic Shop", 9.5, { product_link: "a" }),
  ];
  expect(await fetched()).toEqual([]);
});

test("a big bookstore's own listing isn't pushed out by a known store", async () => {
  results = [
    row("Barnes & Noble", 30),
    row("Kinokuniya USA", 12, {
      link: "https://united-states.kinokuniya.com/bw/9781642755077",
    }),
  ];
  expect(await fetched()).toEqual([
    "Barnes & Noble print new",
    "Kinokuniya USA print new",
  ]);
});

test("a NOOK book or an audiobook is never a print copy", async () => {
  results = [
    row("Barnes & Noble", 6.99, { title: "To Love Ru, Vol. 2 (NOOK Book)" }),
    row("Some Shop", 9, {
      title: "To Love Ru, Vol. 2 Audiobook",
      link: "https://shop.example/x",
    }),
  ];
  expect(await fetched()).not.toContain("Barnes & Noble print new");
  expect(await fetched()).not.toContain("Some Shop print new");
});

test("a row with no link at all isn't kept", async () => {
  results = [row("Some Comic Shop", 9.5, { product_link: undefined })];
  expect(await fetched()).toEqual([]);
});

test("a Kindle copy at Amazon is an ebook, never a print copy", async () => {
  results = [
    row("Amazon.com", 6.99, { title: "To Love Ru, Vol. 2 Kindle Edition" }),
  ];
  // an ebook with only Google's link: not kept
  expect(await fetched()).toEqual([]);
});
