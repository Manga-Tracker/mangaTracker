// The lines every page shows (util/shelf/editionReports.ts shownLines): a
// line with no real book is never one of them
import { shownLines } from "../../util/shelf/editionReports.js";
import type { EditionLine } from "../../prices/editionLines.js";

const book = (number: number, more: object = {}) => ({
  number,
  volumes: [number * 3 - 2, number * 3 - 1, number * 3],
  isbn13: null,
  title: null,
  listed: false,
  ...more,
});

test("a line of only worked-out blanks isn't shown; one with a listed or vouched-for book is", () => {
  const lines: EditionLine[] = [
    // Rurouni Kenshin's saved "4-in-1": seven blanks
    {
      key: "4in1",
      kind: "omnibus",
      label: "4-in-1",
      books: [1, 2, 3, 4, 5, 6, 7].map((n) => book(n)),
    },
    {
      key: "3in1",
      kind: "omnibus",
      label: "3-in-1",
      books: [book(1, { isbn13: "9781421592459", listed: true }), book(2)],
    },
    // a whole edition the table vouches for, none of it listed
    {
      key: "vizbig",
      kind: "omnibus",
      label: "VIZBIG",
      books: [book(1, { sure: true }), book(2, { sure: true })],
    },
  ];
  expect(
    shownLines(new Map(), "Rurouni Kenshin", lines).map((l) => l.key),
  ).toEqual(["3in1", "vizbig"]);
});
