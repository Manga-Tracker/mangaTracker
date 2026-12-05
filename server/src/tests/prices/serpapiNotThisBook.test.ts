// Google Shopping listings that share a book's title but aren't the book
// (prices/providers/serpapi.ts notThisBook). From To Love Ru, Vol. 2's real
// results on 2026-12-04: no search is spent here
import {
  knownShopsFirst,
  notThisBook,
} from "../../prices/providers/serpapi.js";
import type { Offer } from "../../prices/types.js";

const BOOK = "To Love Ru, Vol. 2";
const dropped = (title: string, source = "Barnes & Noble", snippet = "") =>
  notThisBook({ title, source, snippet }, BOOK);

test("the anime on disc, and merchandise, aren't the book", () => {
  expect(
    dropped("Motto To Love Ru Vol. 2 Blu-ray CD Limited Edition", "Amazon"),
  ).toBe(true);
  expect(dropped("To Love Ru Vol. 2 DVD")).toBe(true);
  expect(dropped("To Love Ru Lala Figure Vol. 2")).toBe(true);
});

test("a special edition the book isn't is left out", () => {
  expect(dropped("To Love Ru Vol. 2 Limited Edition")).toBe(true);
  expect(
    notThisBook(
      { title: "Berserk Deluxe Edition Vol. 2", source: "Amazon" },
      "Berserk Deluxe Edition, Vol. 2",
    ),
  ).toBe(false);
});

test("stores selling from Japan are left out", () => {
  expect(dropped("To Love Ru Vol. 2", "Mercari Japan")).toBe(true);
  expect(dropped("To Love Ru Vol. 2", "Solaris Japan")).toBe(true);
  expect(dropped("To Love Ru Vol. 2", "AmiAmi")).toBe(true);
});

test("only the listing's own title counts, and the series' own words don't", () => {
  // descriptions of the story say these words
  expect(
    notThisBook(
      {
        title: "Medalist, Vol. 2",
        snippet: "A figure skating story",
        source: "Barnes & Noble",
      },
      "Medalist, Vol. 2",
    ),
  ).toBe(false);
  expect(
    notThisBook(
      {
        title: "My Dress-Up Darling 2",
        snippet: "She loves cosplay. Includes a bonus poster",
        source: "Amazon.com",
      },
      "My Dress-Up Darling, Vol. 2",
    ),
  ).toBe(false);
  // a series named for one of them
  expect(
    notThisBook(
      { title: "Figure Skating Club, Vol. 2", source: "Amazon.com" },
      "Figure Skating Club, Vol. 2",
    ),
  ).toBe(false);
  expect(dropped("To Love Ru Art Book")).toBe(true);
  // an extra that comes with the book
  expect(dropped("To Love Ru, Vol. 2 (with Exclusive Poster)")).toBe(false);
  expect(dropped("To Love Ru Vol. 2 Bonus Sticker")).toBe(false);
  // part of another word isn't the word: "ost" in "ghost"
  expect(
    notThisBook(
      { title: "Ghost in the Shell OST Vol. 1", source: "Amazon.com" },
      "Ghost in the Shell, Vol. 1",
    ),
  ).toBe(true);
  expect(dropped("To Love Ru Collector’s Edition Vol. 2")).toBe(true);
  // more ways a listing says the extra comes with the book
  expect(dropped("To Love Ru Vol. 2 + Poster")).toBe(false);
  expect(dropped("To Love Ru Vol. 2 w/ Poster")).toBe(false);
  expect(dropped("To Love Ru Vol. 2 Poster Included")).toBe(false);
  // a story about figure skating, said in a listing's title
  expect(
    notThisBook(
      { title: "Medalist Vol. 1 figure skating manga", source: "Amazon.com" },
      "Medalist, Vol. 1",
    ),
  ).toBe(false);
  // several extras, joined any way
  expect(
    dropped("To Love Ru Vol. 2 (with Exclusive Bonus Postcard and Poster)"),
  ).toBe(false);
  expect(dropped("To Love Ru Vol. 2 with exclusive poster & sticker")).toBe(
    false,
  );
  expect(dropped("To Love Ru Vol. 2 and Poster")).toBe(false);
  expect(dropped("To Love Ru, Vol. 2 | Free Sticker")).toBe(false);
  expect(dropped("To Love Ru Vol. 2 Exclusive Poster")).toBe(false);
  // merch on its own, or a disc "with" anything, is still not the book
  expect(dropped("To Love Ru Exclusive Poster")).toBe(true);
  expect(dropped("To Love Ru Vol. 2 Postcard Set")).toBe(true);
  expect(dropped("To Love Ru Poster")).toBe(true);
  expect(dropped("To Love Ru Vol. 2 with Blu-ray")).toBe(true);
  // "and" before the volume is part of a name, not an extra
  expect(
    notThisBook(
      { title: "Spice and Wolf Poster", source: "Amazon.com" },
      "Spice and Wolf, Vol. 2",
    ),
  ).toBe(true);
  // the book's own title names the edition without "Edition"
  expect(
    notThisBook(
      { title: "Berserk Deluxe Edition Volume 1", source: "Amazon.com" },
      "Berserk Deluxe Volume 1",
    ),
  ).toBe(false);
  expect(dropped("To Love Ru Vol. 2", "Mandarake")).toBe(true);
});

test("the real book from a US store stays, ebooks too", () => {
  expect(dropped("To Love Ru, Vol. 2 (Paperback)", "Barnes & Noble")).toBe(
    false,
  );
  expect(dropped("To Love Ru Vol. 2", "BookWalker")).toBe(false);
  expect(dropped("To Love Ru Vol. 2 Kindle Edition", "Amazon.com")).toBe(false);
  // "cd" inside a word doesn't count
  expect(dropped("To Love Ru Vol. 2", "Abcd Books")).toBe(false);
});

const offer = (store: string, over: Partial<Offer> = {}): Offer => ({
  store,
  format: "print",
  condition: "new",
  priceCents: 1099,
  currency: "USD",
  inStock: true,
  url: "https://shop.example/book",
  ...over,
});
const stores = (offers: Offer[]) => knownShopsFirst(offers).map((o) => o.store);

test("with Amazon or Bookshop in the results, other shops' print copies go", () => {
  expect(
    stores([
      offer("Some Comic Shop", { priceCents: 899 }),
      offer("Amazon.com"),
      offer("Bookshop.org"),
      offer("BookWalker", { format: "ebook" }),
    ]),
  ).toEqual(["Amazon.com", "Bookshop.org", "BookWalker"]);
});

test("a known store's used copy never pushes out another shop's only new one", () => {
  expect(
    stores([
      offer("eBay - seller", { condition: "used", priceCents: 4000 }),
      offer("Crunchyroll Store", { priceCents: 1200 }),
      offer("Some Used Shop", { condition: "used" }),
    ]),
  ).toEqual(["eBay - seller", "Crunchyroll Store"]);
});

test("a rare volume no known store has keeps the other shops", () => {
  expect(stores([offer("Some Comic Shop"), offer("Another Shop")])).toEqual([
    "Some Comic Shop",
    "Another Shop",
  ]);
});
