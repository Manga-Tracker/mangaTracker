// The volumes a book holds, for one that holds several under a number of its
// own ("Vinland Saga, Book 9": vols 17 and 18; "Booty Royale …, Book 2": 3
// and 4), as its series' saved list has them. A price check passes them to
// the stores' matching (stores/match.ts Held): a store may name such a book
// by its volumes alone ("… Vols. 3-4"), which without them reads as a set
import priceQueries from "../models/priceQueries.js";
import { bookNumberOf, type Held } from "./stores/match.js";

// more in one book is a box set or an edition (bookTitles.ts reads up to 3)
const MOST_IN_A_BOOK = 4;

// (a failed lookup fails the check: one run without them would find no
// prices, and save that over the ones the book has)
export async function heldIn(book: {
  isbn13: string;
  title: string;
}): Promise<Held | null> {
  // only such a book's title ends "Book N": no lookup for any other
  if (bookNumberOf(book.title) === null) return null;
  const saved = await priceQueries.getSavedVolume(book.isbn13.trim());
  const held = saved?.inBook;
  if (!held || held.to <= held.from || held.to - held.from >= MOST_IN_A_BOOK)
    return null;
  return {
    from: held.from,
    to: held.to,
    book: held.book,
    // (standIn: read from a title naming only its volumes, bookTitles.ts;
    // not a whole manga in one book, which goes by its bare name)
    byRun: saved.standIn === true && saved.whole !== true,
  };
}
