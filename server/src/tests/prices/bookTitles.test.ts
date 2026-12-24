// Every way we've met of naming a series' books, read from what the catalogs
// really say. When the owner's Health page lists an "empty page with books",
// its titles go in the table here first
import {
  forgetUnread,
  noteUnread,
  wholeSeriesBook,
  unreadBooks,
  unreadNow,
} from "../../prices/bookTitles.js";
import { volumesOfSeries } from "../../prices/seriesService.js";
import { editionsAsTitled } from "../../prices/sources/catalog.js";
import { namesOtherVolume } from "../../prices/stores/match.js";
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
// [volume, book] of each one listed
const read = (name: string, books: CatalogBook[]) =>
  volumesOfSeries(books, name, false)
    .sort((a, b) => a.volume! - b.volume!)
    .map((v) => [v.volume, v.inBook?.book ?? null]);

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
    "Mob Psycho 100 Vol. 1-2",
    [
      [1, 1],
      [2, 1],
    ],
  ],
])("%s: %s", (name, title, volumes) => {
  expect(read(name, [listing(title)])).toEqual(volumes);
});

test.each([
  ["a box set's run", "Some Series Vols. 1-16"],
  ["an omnibus", "Some Series Omnibus Vols. 1-3"],
  ["another series", "Some Series Next Vol. 1-2"],
])("%s isn't one book of the series", (_, title) => {
  expect(read("Some Series", [listing(title)])).toEqual([]);
});

test("a longer last book keeps its place in the row", () => {
  const books = ["1-2", "3-4", "5-7"].map((run) =>
    listing(`High-Rise Invasion Vol. ${run}`),
  );
  expect(read("High-Rise Invasion", books).map(([, book]) => book)).toEqual([
    1, 1, 2, 2, 3, 3, 3,
  ]);
});

test("volumes sold one by one come first; one stray, or eBooks, don't", () => {
  const pair = listing("Some Series Vol. 1-2");
  const single = (volume: number, more = {}) =>
    listing(`Some Series, Vol. ${volume}`, { volume, ...more });
  const none = [
    [1, null],
    [2, null],
  ];
  const paired = [
    [1, 1],
    [2, 1],
  ];
  expect(read("Some Series", [pair, single(1), single(2)])).toEqual(none);
  expect(read("Some Series", [pair, single(9)])).toEqual(paired);
  const ebook = { ebook: true as const };
  expect(
    read("Some Series", [pair, single(1, ebook), single(2, ebook)]),
  ).toEqual(paired);
});

test("another series' numbered volumes in the same answer don't count", () => {
  const other = (volume: number) =>
    listing(`Some Series Next, Vol. ${volume}`, { volume });
  expect(
    read("Some Series", [listing("Some Series Vol. 1-2"), other(1), other(2)]),
  ).toEqual([
    [1, 1],
    [2, 1],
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
  expect(read(BOOTY, books)).toEqual([
    [1, 1],
    [2, 1],
  ]);
});

test("a listing naming the run is that book", () => {
  expect(namesOtherVolume("Booty Royale Vol. 15-16", `${BOOTY}, Book 8`)).toBe(
    false,
  );
  expect(namesOtherVolume("Booty Royale Vol. 13-14", `${BOOTY}, Book 8`)).toBe(
    true,
  );
});

describe("a manga sold whole in one book", () => {
  const info = {
    name: "Look Back",
    status: "FINISHED",
    volumes: 1,
    authors: ["Tatsuki Fujimoto"],
  } as SeriesInfo;
  const book = listing("Look Back", { publisher: "VIZ Media" });

  test("its book, sold by its name alone, is volume 1", () => {
    expect(wholeSeriesBook([book], "Look Back", info)).toEqual([
      { ...book, volume: 1 },
    ]);
    // its author on record in Japanese only
    const noAuthor = { ...book, authors: null };
    expect(wholeSeriesBook([noAuthor], "Look Back", info)).toHaveLength(1);
  });

  test("never another author's, another publisher's, or a longer series'", () => {
    const other = { ...book, authors: "Someone Else" };
    const unknown = { ...book, publisher: null };
    expect(wholeSeriesBook([other, unknown], "Look Back", info)).toEqual([]);
    expect(
      wholeSeriesBook([book], "Look Back", { ...info, volumes: 2 }),
    ).toEqual([]);
  });
});

test("two volumes in one book, when it's long enough to be both", () => {
  const info = {
    name: "Solanin",
    status: "FINISHED",
    volumes: 2,
    authors: ["Inio Asano"],
  } as SeriesInfo;
  const of = (pages: number | null) =>
    wholeSeriesBook(
      [listing("Solanin", { publisher: "VIZ Media", authors: null, pages })],
      "Solanin",
      info,
    ).map((v) => [v.volume, v.inBook]);
  const both = { book: 1, from: 1, to: 2 };
  expect(of(412)).toEqual([
    [1, both],
    [2, both],
  ]);
  // it may be only the first
  expect(of(210)).toEqual([]);
  expect(of(null)).toEqual([]);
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
  });

  test("are noted while the page is empty, and settled once it isn't", () => {
    noteUnread("Some Series", 0, []);
    expect(unreadNow()).toEqual([]);
    noteUnread("Some Series", 0, ["Some Series: The Whole Story"]);
    expect(unreadNow()).toMatchObject([{ name: "Some Series" }]);
    noteUnread("Some Series", 3, []);
    expect(unreadNow()).toEqual([]);
  });
});
