// Which book of a series' English list is volume N, for the "after the
// anime" pages, and what to call it.
import { buyVolume, type AnimeStop } from "../../lib/afterAnimeText";
import type { SeriesVolume } from "../../lib/types";

const pricedFirst = (books: SeriesVolume[]) =>
  books.find((v) => v.knownPriceCents !== null) ?? books[0] ?? null;

// the book for a volume number: one sold on its own, with a price when
// there's a choice. A series sold in English only as books of two or three
// (Vinland Saga's Book 7 holds vols. 13 and 14): the book that holds it
export function bookFor(volumes: SeriesVolume[], number: number) {
  const alone = volumes.filter((v) => v.volume === number && !v.inBook);
  const holding = volumes.filter(
    (v) => v.inBook && v.inBook.from <= number && number <= v.inBook.to,
  );
  return pricedFirst(alone) ?? pricedFirst(holding);
}

// the book after the one with volume N in it: the next volume, or for a
// book of two, the book after it
export function bookAfter(volumes: SeriesVolume[], number: number) {
  const book = bookFor(volumes, number);
  return bookFor(volumes, book?.inBook ? book.inBook.to + 1 : number + 1);
}

// what to call it in a sentence: "volume 14", or "Book 7 (vols. 13–14)"
export function bookWords(book: SeriesVolume | null, number: number) {
  if (!book?.inBook) return `volume ${number}`;
  const { book: n, from, to } = book.inBook;
  return `Book ${n} (vols. ${from}–${to})`;
}

// and on a button or a heading: "vol. 14", or "Book 7"
export function bookShort(book: SeriesVolume | null, number: number) {
  return book?.inBook ? `Book ${book.inBook.book}` : `vol. ${number}`;
}

// how far a series' own English list can be trusted:
//   loading  not in yet
//   failed   it couldn't be asked (bad signal, a busy server)
//   partial  in, but the catalog was too slow to list every book
//   whole    every book it has
// Only a whole list may say a volume isn't out in English
export type ListState = "loading" | "failed" | "partial" | "whole";
export function listStateOf(
  loading: boolean,
  list: { incomplete?: boolean } | null | undefined,
): ListState {
  if (loading) return "loading";
  if (!list) return "failed";
  return list.incomplete ? "partial" : "whole";
}

// why a season has no one book to point at, or null when it has one (or
// nothing can be said yet): its answer then says why, with the way to every
// volume instead. One rule for the season's box and for the page (which
// then leaves out its own "See all volumes" at the foot)
//   unknown    a chapter to start at, but no volume on record (a series
//              first published by the chapter, like Solo Leveling)
//   notOut     the whole list is in and doesn't have the volume: not in
//              English yet
//   unlisted   the list has volumes after it, so it's out; it's only
//              missing from the list (Attack on Titan's vol. 23)
//   coversAll  the anime told all of it: nothing to carry on with
export type NoBook = "unknown" | "notOut" | "unlisted" | "coversAll";
export function noBook(
  stop: AnimeStop,
  volumes: SeriesVolume[] | null,
  list: ListState,
): NoBook | null {
  if (stop.coversAll) return "coversAll";
  const toBuy = buyVolume(stop);
  if (toBuy === null) return stop.nextChapter !== null ? "unknown" : null;
  if (list !== "whole" || volumes === null || bookFor(volumes, toBuy))
    return null;
  const later = volumes.some((v) => (v.inBook?.to ?? v.volume ?? 0) > toBuy);
  return later ? "unlisted" : "notOut";
}
