// Rules the page and the server each keep a copy of (Railway builds each app
// from its own folder, so neither imports the other's): the copies must
// answer the same. A change to one without the other fails here
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as clientReading from "../../../../client/src/lib/reading.js";
import { bookName as pageBookName } from "../../../../client/src/lib/bookName.js";
import { bookName } from "../../prices/editionLines.js";
import { readTrackBy, tracksOf } from "../../util/releases/releaseStatus.js";
import { MOST_TOP } from "../../util/shelf/shareTop.js";
import { realBooks, shelfBooks } from "../../util/shelf/realBooks.js";
import {
  realBooksOf,
  shelfBooksOf,
} from "../../../../client/src/lib/editionShelf.js";

test("which counters a series shows: chapters, volumes or both", () => {
  for (const setting of [
    "series",
    "chapters",
    "volumes",
    "both",
    "nonsense",
    undefined,
  ])
    for (const byVolume of [true, false, undefined]) {
      const server = tracksOf(byVolume, readTrackBy(setting));
      const page = clientReading.tracksOf(
        { byVolume },
        clientReading.readTrackBy(setting),
      );
      expect([setting, byVolume, page]).toEqual([setting, byVolume, server]);
    }
});

test("a shared shelf's top picks: the page stops at the server's limit", () => {
  const topPick = fileURLToPath(
    new URL(
      "../../../../client/src/pages/SharedShelf/TopPick.tsx",
      import.meta.url,
    ),
  );
  const found = readFileSync(topPick, "utf8").match(/const MOST_TOP = (\d+);/);
  expect(Number(found?.[1])).toBe(MOST_TOP);
});

test("a book of an edition is named the same on the page and the server", () => {
  for (const label of ["2-in-1", "3-in-1", "Deluxe", "Omnibus", "VIZBIG"])
    for (const number of [1, 12])
      expect(pageBookName(label, number)).toBe(bookName(label, number));
  expect(bookName("2-in-1", 1)).toBe("2-in-1 Book 1");
  expect(bookName("Deluxe", 3)).toBe("Deluxe 3");
});

test("an edition line's real books: the server's copy and the page's agree", () => {
  const book = (
    number: number,
    flags: { listed?: boolean; sure?: boolean },
  ) => ({
    number,
    volumes: [number * 3 - 2, number * 3 - 1, number * 3],
    ...flags,
  });
  const lines = [
    // listed 1, 2 and 5: the gap (3, 4) is real, the pattern past 5 isn't
    [
      book(1, { listed: true }),
      book(2, { listed: true }),
      book(3, {}),
      book(4, {}),
      book(5, { listed: true }),
      book(6, {}),
      book(7, {}),
    ],
    // vouched for without a catalog (the hand table, readers' reports)
    [book(1, { listed: true }), book(2, { sure: true }), book(3, {})],
    // nothing listed or vouched for: the whole line as worked out
    [book(1, {}), book(2, {})],
  ];
  for (const books of lines)
    expect(realBooks(books).map((b) => b.number)).toEqual(
      realBooksOf({ books }).map((b) => b.number),
    );
  expect(realBooks(lines[0]!).map((b) => b.number)).toEqual([1, 2, 3, 4, 5]);
});

test("the books on the shelf: the server's copy and the page's agree", () => {
  const book = (number: number, published?: string | null) => ({
    number,
    volumes: [number * 3 - 2, number * 3 - 1, number * 3],
    isbn13: null,
    title: null,
    listed: true,
    published,
  });
  // out, out today, a day still to come, no day, only a year
  const books = [
    book(1, "2026-01-05"),
    book(2, "2026-11-19"),
    book(3, "2026-11-20"),
    book(4, null),
    book(5, "2027"),
  ];
  const today = "2026-11-19";
  expect(shelfBooks(books, today).map((b) => b.number)).toEqual(
    shelfBooksOf({ books }, today).map((b) => b.number),
  );
  expect(shelfBooks(books, today).map((b) => b.number)).toEqual([1, 2, 4, 5]);
});

test("whether a volume is theirs: the server's owns as the page's", async () => {
  const { owns: serverOwns } = await import("../../util/shelf/ownedList.js");
  const { owns: pageOwns } =
    await import("../../../../client/src/lib/ownedVolumes.js");
  const shelves = [
    { volumesOwned: 14, ownedList: [] },
    { volumesOwned: 4, ownedList: [1, 4] },
    { volumesOwned: null, ownedList: [] },
    { volumesOwned: 10, ownedList: [10.5] },
  ];
  for (const m of shelves)
    for (const volume of [0, 1, 2, 4, 10.5, 14, 15])
      expect(serverOwns(m, volume)).toBe(pageOwns(m, volume));
});

test("what's past an edition's end: the server's walk as the page's", async () => {
  const { pastTheEdition: serverWalk } =
    await import("../../util/shelf/pastTheEdition.js");
  const { pastTheEdition: pageWalk } =
    await import("../../../../client/src/lib/pastTheEdition.js");
  const book = (number: number, volumes: number[]) => ({
    number,
    volumes,
    isbn13: `isbn-${number}`,
    title: null,
    published: "2020-01-01",
  });
  const vizbig = {
    key: "vizbig",
    label: "VIZBIG",
    books: [book(5, [13, 14, 15]), book(6, [16, 17, 18])],
  };
  const threeInOne = {
    key: "3in1",
    label: "3-in-1",
    books: [book(5, [13, 14, 15]), book(7, [19, 20, 21])],
  };
  const singles = (vols: number[]) =>
    vols.map((volume) => ({ volume, isbn13: `vol-${volume}` }));
  const cases = [
    {
      wanted: singles([13, 14, 15, 16, 17, 18, 19, 20, 21, 22]),
      others: [vizbig, threeInOne],
    },
    { wanted: singles([14, 15, 16, 17, 18, 37]), others: [vizbig] },
    { wanted: singles([37]), others: [] },
    { wanted: [], others: [threeInOne, vizbig] },
  ];
  for (const { wanted, others } of cases)
    expect(pageWalk(wanted, others)).toEqual(serverWalk(wanted, others));
});
