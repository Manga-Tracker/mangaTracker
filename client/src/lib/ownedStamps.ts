// What a cover's stamp says of a book or volume someone has, the same on the
// website and in the app. An edition's book is "Yours" only when it's theirs
// as that very book (recorded); its volumes theirs some other way, "As
// Definitive" or "As singles". A single volume inside one of their books
// names it: "Yours · Def. 3". So a mixed shelf never reads as owning both
// editions. Pure
import { EDITION_WORDS, type OwnedBook } from "./books";
import { isSameBook, type EditionBook, type EditionLine } from "./editions";
import { shortBookName, shortEditionName } from "./editionShort";

export type OwnedMark = { mark?: "yours" | "as"; markAs?: string };

// an edition's name on a stamp: whole while it's short ("As Definitive"),
// cut when it isn't ("As Coll.", not "As Collector's Edition"), so a stamp
// fits across a phone's small cover
const STAMP_NAME_MAX = 10;
const stampName = (label: string) =>
  label.length > STAMP_NAME_MAX ? shortEditionName(label) : label;

// an edition's book whose volumes are all theirs (`allTheirs`)
export function editionBookMark(
  book: EditionBook,
  allTheirs: boolean,
  line: EditionLine,
  recorded: OwnedBook[],
): OwnedMark {
  if (!allTheirs) return {};
  if (recorded.some((had) => isSameBook(had, line, book)))
    return { mark: "yours" };
  const other = recorded.find(
    (had) =>
      !isSameBook(had, line, book) &&
      had.volumes.some((v) => book.volumes.includes(v)),
  );
  return {
    mark: "as",
    markAs: other
      ? stampName(other.label ?? EDITION_WORDS[other.edition])
      : "singles",
  };
}

// the book of theirs a single volume is in, short enough for its stamp
// ("Def. 3", VIZBIG cut to "VIZ 5" so it stays on one line); null when it
// isn't in one of their books
export function bookHolding(volume: number, recorded: OwnedBook[]) {
  const book = recorded.find(
    (b) => b.volumes.length > 1 && b.volumes.includes(volume),
  );
  if (!book) return null;
  const edition = book.label ?? EDITION_WORDS[book.edition];
  const name =
    book.number != null
      ? shortBookName(edition, book.number)
      : shortEditionName(edition);
  return name.replace(/^VIZBIG\b/, "VIZ");
}
