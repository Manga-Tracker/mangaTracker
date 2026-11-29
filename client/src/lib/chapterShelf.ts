// The Chapters list for one series: the books holding a reader's next
// chapter and on, named the way they collect (their edition's book where it
// has one, else the single), each with its chapters, whether it's on their
// shelf, and which one to read next. And where they are, in the same books.
// The New tab's card and the list it opens read it, web and app. Pure.
//
// Only what's certain: a book's chapters come from the release check's
// volume starts (server releaseStatus.ts chapterRanges); when either end
// isn't known, the book is named without them.
import { bookName } from "./bookName";
import type { Manga, ReleaseStatus } from "./types";

type Range = { from: number; to: number | null };

export type ChapterShelfRow = {
  key: string;
  // "Vol. 39", "Deluxe 9", "Book 8"
  label: string;
  chapters: Range | null;
  // its price page; null when no catalog lists it
  isbn13: string | null;
  // on their shelf: every volume in it is theirs
  mine: boolean;
  // it holds their next chapter
  next: boolean;
};

type Reader = Pick<
  Manga,
  "editionPlace" | "ownedList" | "volumesOwned" | "bookmark"
>;

// the single volumes they own: the exact list, else a run from 1
function ownedVolumes(m: Reader) {
  if (m.ownedList?.length) return new Set(m.ownedList);
  const upTo = Number(m.volumesOwned) || 0;
  return new Set(Array.from({ length: upTo }, (_, i) => i + 1));
}

// their edition's books with their numbers, when the shelf says them
function editionBooksOf(m: Reader) {
  const place = m.editionPlace;
  const books = place?.books;
  const numbers = place?.bookNumbers;
  if (!place || !books || !numbers || books.length !== numbers.length)
    return null;
  return {
    label: place.label,
    toGet: place.toGet ?? [],
    books: books.map((volumes, i) => ({ number: numbers[i]!, volumes })),
  };
}

// the chapters a run of volumes holds, from the first's start to the last's
// end, when the first's start is known
function chaptersOver(volumes: number[], ranges: Map<number, Range>) {
  const first = ranges.get(Math.min(...volumes));
  const last = ranges.get(Math.max(...volumes));
  if (!first) return null;
  return { from: first.from, to: last?.to ?? null };
}

export function chapterShelf(
  m: Reader,
  found: ReleaseStatus | null | undefined,
): { rows: ChapterShelfRow[]; place: string | null } {
  const owned = ownedVolumes(m);
  const edition = editionBooksOf(m);
  const ranges = new Map(
    (found?.chapterRanges ?? []).map((r) => [
      r.volume,
      { from: r.from, to: r.to },
    ]),
  );
  const bookHolding = (volume: number) =>
    edition?.books.find((b) => b.volumes.includes(volume)) ?? null;

  const rows: ChapterShelfRow[] = [];
  const seen = new Set<string>();
  for (const single of found?.chapterBooks ?? []) {
    const book = bookHolding(single.volume);
    // in their edition: its book, once, whatever volume of it comes first
    if (book && edition) {
      const key = `e${book.number}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({
        key,
        label: bookName(edition.label, book.number),
        chapters: chaptersOver(book.volumes, ranges),
        isbn13:
          edition.toGet.find((t) => t.number === book.number)?.isbn13 ?? null,
        mine: book.volumes.every((v) => owned.has(v)),
        next: false,
      });
      continue;
    }
    // not in a book of theirs yet (or no edition): the single, or the book
    // of two or three it's sold in
    const key = `s${single.label}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({
      key,
      label: single.label,
      chapters: single.chapters,
      isbn13: single.isbn13 ?? null,
      mine: owned.has(single.volume),
      next: false,
    });
  }
  // the first holds their next chapter (the list starts there)
  if (rows[0]) rows[0] = { ...rows[0], next: true };

  return { rows, place: placeText(m, found, bookHolding, edition, rows) };
}

// Where they are, in the books they'd hold: "Reading vol. 38, at ch. 400"
// while their next chapter is in the same book, else "Read Deluxe 9, up to
// ch. 262". Without a book sure to hold their chapter, "Read up to ch. 400"
function placeText(
  m: Reader,
  found: ReleaseStatus | null | undefined,
  bookHolding: (volume: number) => { number: number } | null,
  edition: { label: string } | null,
  rows: ChapterShelfRow[],
) {
  const chapter = m.bookmark;
  if (!chapter) return null;
  const volume = found?.readingVolume ?? null;
  if (volume == null) return `Read up to ch. ${chapter}`;
  const book = bookHolding(volume);
  const key = book && edition ? `e${book.number}` : `sVol. ${volume}`;
  const name =
    book && edition ? bookName(edition.label, book.number) : `vol. ${volume}`;
  return rows[0]?.key === key
    ? `Reading ${name}, at ch. ${chapter}`
    : `Read ${name}, up to ch. ${chapter}`;
}
