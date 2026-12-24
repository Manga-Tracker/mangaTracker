// Every way we've met of naming a series' books without "Vol. N", read from
// what the catalogs really say. When the owner's Health page lists an "empty
// page with books", its titles go in the table here first
import {
  booksByRun,
  forgetUnread,
  noteUnread,
  oneOfEach,
  unreadBooks,
  unreadNow,
  wholeSeriesBook,
} from "../../prices/bookTitles.js";
import { volumesOfSeries } from "../../prices/seriesService.js";
import { editionsAsTitled } from "../../prices/sources/catalog.js";
import { pool } from "../../config/prisma.js";
import type { CatalogBook, SeriesInfo } from "../../prices/types.js";

afterAll(() => pool.end());

let n = 0;
const listing = (title: string, more: Partial<CatalogBook> = {}) =>
  ({
    isbn13: `9781648${String(n++).padStart(6, "0")}`,
    title,
    authors: "Tatsuki Fujimoto",
    publisher: "Seven Seas",
    volume: null,
    ...more,
  }) as CatalogBook;
// [volume, book] of each one read
const read = (name: string, titles: string[], titled?: string[]) =>
  booksByRun(
    titles.map((title) => listing(title)),
    name,
    titled,
  ).map((v) => [v.volume, v.inBook!.book]);

const BOOTY = "Booty Royale: Never Go Down Without a Fight!";

test.each([
  [
    BOOTY,
    "Booty Royale Never Go down Without a Fight! Vols. 15-16",
    [
      [15, 8],
      [16, 8],
    ],
  ],
  [
    "DARLING in the FRANXX",
    "DARLING in the FRANXX Vol. 3-4",
    [
      [3, 2],
      [4, 2],
    ],
  ],
  [
    "PTSD Radio",
    "PTSD Radio 3 (Vol. 5-6)",
    [
      [5, 3],
      [6, 3],
    ],
  ],
  // its own number, where its place alone would say Book 7
  [
    "High-Rise Invasion",
    "High-Rise Invasion 10 (Vol. 19-21)",
    [
      [19, 10],
      [20, 10],
      [21, 10],
    ],
  ],
  // Open Library's own hyphen (U+2010)
  [
    "To Love Ru",
    "To Love Ru, Vol. 1‐2",
    [
      [1, 1],
      [2, 1],
    ],
  ],
  [
    "Mob Psycho 100",
    "Mob Psycho 100 Vol. 1-2 (Paperback)",
    [
      [1, 1],
      [2, 1],
    ],
  ],
])("%s: %s", (name, title, volumes) => {
  expect(read(name, [title])).toEqual(volumes);
});

test.each([
  ["a box set's run", "Some Series Vols. 1-16"],
  ["an omnibus", "Some Series Vol. 1-3 (Omnibus)"],
  ["another series", "Some Series Next Vol. 1-2"],
  // Some Series 3's first book, not Some Series' third
  ["a numbered sequel", "Some Series 3 Vol. 1-2"],
])("%s isn't one book of the series", (_, title) => {
  expect(read("Some Series", [title])).toEqual([]);
});

test("every book keeps its volumes, whatever its size or what's missing", () => {
  const books = (runs: string[]) =>
    read(
      "Some Series",
      runs.map((run) => `Some Series Vol. ${run}`),
    ).map(([volume, book]) => `${volume}:${book}`);
  // a longer last book (High-Rise Invasion's 19-21)
  expect(books(["1-2", "3-4", "5-7"])).toEqual([
    "1:1",
    "2:1",
    "3:2",
    "4:2",
    "5:3",
    "6:3",
    "7:3",
  ]);
  // a longer one in the middle: the books after it aren't lost
  expect(books(["1-2", "3-5", "6-7"]).slice(-2)).toEqual(["6:3", "7:3"]);
  // a book the catalog lacks leaves its number free
  expect(books(["1-2", "5-6"])).toEqual(["1:1", "2:1", "5:3", "6:3"]);
});

test("a book listed twice is read once, the printed one", () => {
  const print = listing("Some Series Vol. 1-2");
  const ebook = listing("Some Series Vol. 1-2", { ebook: true });
  const books = booksByRun([ebook, print], "Some Series");
  expect(books.map((v) => v.isbn13)).toEqual([print.isbn13, print.isbn13]);
});

test("the author's-title search reads only books titled that way", () => {
  const titles = ["Jo Author's Some Series Vol. 1-2", "Some Series Vol. 3-4"];
  expect(read("Some Series", titles, ["Jo Author's Some Series"])).toEqual([
    [1, 1],
    [2, 1],
  ]);
});

test("a title naming two volumes was never a volume of the series", () => {
  // so a series with numbered volumes is listed as it always was, and these
  // books stand in only for one with none (seriesService.ts)
  const found = [
    listing("Some Series Vol. 1-2", { volume: 1 }),
    listing("Some Series, Vol. 5", { volume: 5 }),
  ];
  const volumes = volumesOfSeries(found, "Some Series", false);
  expect(volumes.map((v) => [v.volume, v.standIn])).toEqual([[5, undefined]]);
});

test("two searches' copies of a book never share its volumes", () => {
  const a = booksByRun([listing("Some Series Vol. 1-2")], "Some Series");
  const b = booksByRun(
    [listing("Some Series Vol. 1-2"), listing("Some Series Vol. 3-4")],
    "Some Series",
  );
  const one = oneOfEach([...a, ...a, ...b]);
  expect(one.map((v) => v.volume)).toEqual([1, 2, 3, 4]);
  expect(one.slice(0, 2).map((v) => v.isbn13)).toEqual([
    a[0]!.isbn13,
    a[0]!.isbn13,
  ]);
});

test("a work gathering such books gives each its whole title", () => {
  const books = editionsAsTitled(
    [
      {
        title: "Booty Royale",
        subtitle: "Never Go down Without a Fight! Vols. 1-2",
        isbn_13: ["9781648274916"],
        publishers: ["Seven Seas Entertainment, LLC"],
        languages: [{ key: "/languages/eng" }],
      },
    ],
    { key: "/works/OL25452305W", title: "Booty Royale" },
    BOOTY,
    new Set(),
  );
  expect(booksByRun(books, BOOTY).map((v) => v.title)).toEqual([
    `${BOOTY}, Book 1`,
    `${BOOTY}, Book 1`,
  ]);
});

describe("a manga sold whole in one book", () => {
  const info = {
    name: "Look Back",
    status: "FINISHED",
    volumes: 1,
    authors: ["Tatsuki Fujimoto"],
  } as SeriesInfo;
  const book = listing("Look Back", { publisher: "VIZ Media", pages: 144 });
  const of = (found: CatalogBook[], more: Partial<SeriesInfo> = {}) =>
    wholeSeriesBook(found, "Look Back", { ...info, ...more });

  test("is volume 1, and says so in its title", () => {
    expect(of([book])).toEqual([
      { ...book, title: "Look Back, Vol. 1", volume: 1, standIn: true },
    ]);
    // its author on record in Japanese only
    expect(of([{ ...book, authors: null }])).toHaveLength(1);
  });

  test("never another author's, another publisher's, or a longer series'", () => {
    const other = { ...book, authors: "Someone Else" };
    const unknown = { ...book, publisher: null };
    const general = { ...book, publisher: "Penguin Books" };
    expect(of([other, unknown, general])).toEqual([]);
    const long = { ...book, pages: 900, comic: true as const };
    expect(of([long], { volumes: 4 })).toEqual([]);
    expect(of([book], { status: "RELEASING" })).toEqual([]);
  });

  test("never the novel of the same name", () => {
    const novel = { ...book, pages: 280 };
    expect(of([novel])).toEqual([]);
    const comic = listing("Look Back", {
      publisher: "VIZ Media",
      pages: 180,
      comic: true,
    });
    expect(of([novel, comic])[0]!.isbn13).toBe(comic.isbn13);
    // a series with a novel: only a book that says it's the comic
    expect(wholeSeriesBook([book], "Look Back", info, true)).toEqual([]);
    expect(wholeSeriesBook([comic], "Look Back", info, true)).toHaveLength(1);
  });

  test("two volumes in one book, when it's long enough to be both", () => {
    const solanin = { ...info, name: "Solanin", volumes: 2 };
    const pages = (count: number | null) =>
      wholeSeriesBook(
        [listing("Solanin", { publisher: "VIZ Media", pages: count })],
        "Solanin",
        solanin,
      ).map((v) => [v.volume, v.title, v.inBook]);
    const both = { book: 1, from: 1, to: 2 };
    expect(pages(412)).toEqual([
      [1, "Solanin, Book 1", both],
      [2, "Solanin, Book 1", both],
    ]);
    // it may be only the first
    expect(pages(210)).toEqual([]);
    expect(pages(null)).toEqual([]);
  });
});

describe("books nothing could read", () => {
  afterEach(() => forgetUnread());

  test("are told apart from other books and the novel's", () => {
    const found = [
      listing("Some Series: The Whole Story"),
      listing("Some Series Coloring Book", { publisher: null }),
      listing("Some Series in Anger", { publisher: "Penguin Books" }),
      listing("Some Series Light Novel, Vol. 1"),
      listing("Somebody"),
    ];
    expect(unreadBooks(found, "Some Series")).toEqual([
      "Some Series: The Whole Story",
    ]);
    // a catalog's short form of a long name
    expect(
      unreadBooks([listing("Some Series Vol. 1-2")], "Some Series: And More"),
    ).toEqual(["Some Series Vol. 1-2"]);
  });

  test("are noted while the page is empty, and settled once it isn't", () => {
    noteUnread("Some Series", 0, []);
    expect(unreadNow()).toEqual([]);
    noteUnread("Some Series", 0, ["Some Series: The Whole Story"]);
    expect(unreadNow()).toMatchObject([{ name: "Some Series" }]);
    noteUnread("Some Series", 3, []);
    expect(unreadNow()).toEqual([]);
    // some listed, more passed over: noted too, and not cleared by a visit
    // that has nothing to say (a cached one)
    noteUnread("Some Series", 2, ["Some Series, Book 1"]);
    expect(unreadNow()).toMatchObject([{ listed: 2 }]);
    noteUnread("Some Series", 0, []);
    expect(unreadNow()).toHaveLength(1);
  });
});
