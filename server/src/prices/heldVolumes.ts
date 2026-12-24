// What a price check has to know about a book stores don't name as its page
// does, from its series' saved list (stores/match.ts has the rules):
//   held: the volumes it holds, for one holding several under a number of
//     its own ("Vinland Saga, Book 9": vols 17 and 18; "Booty Royale …,
//     Book 2": 3 and 4). A store may name it by them alone ("… Vols. 3-4"),
//     which without them reads as a set
//   whole: a short manga sold whole in this one book ("Look Back, Vol. 1",
//     "Solanin, Book 1"), which stores list under its bare name
import priceQueries from "../models/priceQueries.js";
import { savedSeriesInfos } from "./sources/anilist.js";
import {
  bookNumberOf,
  seriesOfBook,
  volumeOf,
  type Held,
  type Whole,
} from "./stores/match.js";

// more in one book is a box set or an edition (bookTitles.ts reads up to 3)
const MOST_IN_A_BOOK = 4;

// A whole manga's authors, for a listing that says "by …": the catalog's,
// and the series' own as saved (a catalog's record can name its author in
// Japanese only, "藤本タツキ", or not at all, and then every such listing
// would be refused). Any one of them is enough (match.ts isWholeBook)
async function authorsOf(
  book: { title: string; authors?: string | null },
  catalogs: string | null,
) {
  // the name as its page has it, whole ("Dementia 21, Vol. 1" is Dementia
  // 21's), then as a title is usually read
  const whole = book.title.replace(/,\s*(?:vol\.|book)\s*\d+\s*$/i, "");
  const name = seriesOfBook(book.title);
  const infos = await savedSeriesInfos([whole, name]);
  const info = infos.get(whole) ?? infos.get(name);
  const all = [book.authors, catalogs, ...(info?.authors ?? [])]
    .map((one) => one?.trim())
    .filter(Boolean);
  return all.length ? [...new Set(all)].join(", ") : null;
}

export type AsStoresNameIt = { held: Held | null; whole: Whole | null };

// (a failed lookup fails the check: one run without this would find no
// prices, and save that over the ones the book has)
export async function asStoresNameIt(book: {
  isbn13: string;
  title: string;
  authors?: string | null;
}): Promise<AsStoresNameIt> {
  // only a title ending "Book N", or a first volume, can be either: no
  // lookup for any other
  const ofBook = bookNumberOf(book.title) !== null;
  if (!ofBook && volumeOf(book.title) !== 1) return { held: null, whole: null };
  const saved = await priceQueries.getSavedVolume(book.isbn13.trim());
  // (standIn: read from a title with no volume number, bookTitles.ts)
  const isWhole =
    saved?.standIn === true && (saved.whole === true || !saved.inBook);
  const whole = isWhole
    ? { authors: await authorsOf(book, saved?.authors ?? null) }
    : null;
  const inBook = ofBook ? saved?.inBook : undefined;
  const held =
    inBook &&
    inBook.to > inBook.from &&
    inBook.to - inBook.from < MOST_IN_A_BOOK
      ? {
          from: inBook.from,
          to: inBook.to,
          book: inBook.book,
          // its publisher names it by its volumes alone
          byRun: saved?.standIn === true && saved.whole !== true,
        }
      : null;
  return { held, whole };
}

export const heldIn = async (book: { isbn13: string; title: string }) =>
  (await asStoresNameIt(book)).held;
