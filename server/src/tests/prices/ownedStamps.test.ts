// What a cover's stamp says of a book someone has (client/src/lib/
// ownedStamps.ts): an edition's book as theirs, or as the edition they own
// its volumes in, short enough to fit a phone's small cover
import {
  bookHolding,
  editionBookMark,
} from "../../../../client/src/lib/ownedStamps.js";
import type { OwnedBook } from "../../../../client/src/lib/books.js";
import type {
  EditionBook,
  EditionLine,
} from "../../../../client/src/lib/editions.js";

const owned = (
  label: string,
  number: number,
  volumes: number[],
  edition: OwnedBook["edition"] = "deluxe",
): OwnedBook => ({
  id: number,
  isbn13: `${label}${number}`,
  edition,
  number,
  title: null,
  volumes,
  label,
});
const book = (number: number, volumes: number[]): EditionBook => ({
  number,
  volumes,
  isbn13: `VIZBIG${number}`,
  title: null,
  listed: true,
});
const vizbig: EditionLine = {
  key: "vizbig",
  kind: "omnibus",
  label: "VIZBIG",
  books: [book(1, [1, 2, 3])],
};

test("an edition's book is yours only as that very book", () => {
  const theirs = [owned("VIZBIG", 1, [1, 2, 3], "omnibus")];
  theirs[0]!.isbn13 = "VIZBIG1";
  expect(editionBookMark(book(1, [1, 2, 3]), true, vizbig, theirs)).toEqual({
    mark: "yours",
  });
});

test("its volumes theirs as another edition: named, short when long", () => {
  expect(
    editionBookMark(book(1, [1, 2, 3]), true, vizbig, [
      owned("Definitive", 1, [1, 2, 3]),
    ]),
  ).toEqual({ mark: "as", markAs: "Definitive" });
  // "As Collector's Edition" won't fit a phone's cover: "As Coll."
  expect(
    editionBookMark(book(1, [1, 2, 3]), true, vizbig, [
      owned("Collector's Edition", 1, [1, 2, 3]),
    ]),
  ).toEqual({ mark: "as", markAs: "Coll." });
  // as singles, and nothing when not all of it is theirs
  expect(editionBookMark(book(1, [1, 2, 3]), true, vizbig, [])).toEqual({
    mark: "as",
    markAs: "singles",
  });
  expect(editionBookMark(book(1, [1, 2, 3]), false, vizbig, [])).toEqual({});
});

test("a single volume names the book of theirs it's in, VIZBIG cut short", () => {
  expect(bookHolding(5, [owned("Definitive", 2, [4, 5, 6])])).toBe("Def. 2");
  expect(bookHolding(14, [owned("VIZBIG", 5, [13, 14, 15], "omnibus")])).toBe(
    "VIZ 5",
  );
  expect(bookHolding(9, [owned("Definitive", 2, [4, 5, 6])])).toBeNull();
});
