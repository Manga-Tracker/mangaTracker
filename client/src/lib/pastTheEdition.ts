// What to buy past the end of the edition someone collects, in order. Their
// edition can run out before the series does: Vagabond's Definitive ends at
// book 4 (vol. 12), its VIZBIG goes on to book 12 (vol. 36), and vol. 37 is
// only sold on its own. So from the first volume past their edition, each
// next volume they need is bought as:
//   1. a book of the edition they took last here, if one starts at it
//   2. else a book of another edition that starts at it, in the order the
//      server gives (one they've bought first, then the biggest books:
//      server util/shelf/editionPlace.ts otherEditionsAfter)
//   3. else the single volume
// A book only counts when it starts at the volume they need and holds
// nothing they have, so it never repeats a volume they own. The New tab
// reads it (lib/editionNews.ts). Pure.
//
// Kept in step with server/src/util/shelf/pastTheEdition.ts, which the
// weekly email and the phone alerts use (server tests/shelf/
// rulesInStep.test.ts fails if the two differ)
import { bookName } from "./bookName";

export type OtherBook = {
  number: number;
  volumes: number[];
  isbn13: string | null;
  title: string | null;
  // its release day as a catalog gives it, when one does
  published?: string | null;
};
// another edition's books past theirs (util/shelf/editionPlace.ts)
export type OtherLine = { key: string; label: string; books: OtherBook[] };

// a single volume out that they don't have
export type Wanted = {
  volume: number;
  isbn13?: string | null;
  title?: string | null;
};

export type ToBuy = {
  // "VIZBIG 5", "Vol. 37"
  name: string;
  volumes: number[];
  isbn13: string | null;
  title: string | null;
  // the edition's book it is (its line's key, "vizbig"); null for a single
  // volume
  book: { key: string; label: string; number: number } | null;
  // an edition's book's release day, when a catalog gives it
  published?: string | null;
};

export function pastTheEdition(wanted: Wanted[], others: OtherLine[]): ToBuy[] {
  // whole volumes only: a half volume (20.5) is a special, never the next
  // in the run, as the single volume news counts them
  const singles = new Map(
    wanted.filter((w) => Number.isInteger(w.volume)).map((w) => [w.volume, w]),
  );
  const starts = others.flatMap((line) =>
    line.books.map((book) => book.volumes[0]!),
  );
  const volumes = [...new Set([...singles.keys(), ...starts])].sort(
    (a, b) => a - b,
  );
  const bought = new Set<number>();
  const toBuy: ToBuy[] = [];
  let lastLine: OtherLine | null = null;
  for (const volume of volumes) {
    if (bought.has(volume)) continue;
    // the edition taken last goes on, if it can
    const order: OtherLine[] = lastLine
      ? [lastLine, ...others.filter((line) => line !== lastLine)]
      : others;
    let taken: { line: OtherLine; book: OtherBook } | null = null;
    for (const line of order) {
      const book = line.books.find(
        (b) => b.volumes[0] === volume && !b.volumes.some((v) => bought.has(v)),
      );
      if (book) {
        taken = { line, book };
        break;
      }
    }
    if (taken) {
      const { line, book } = taken;
      toBuy.push({
        name: bookName(line.label, book.number),
        volumes: book.volumes,
        isbn13: book.isbn13,
        title: book.title,
        book: { key: line.key, label: line.label, number: book.number },
        published: book.published ?? null,
      });
      for (const v of book.volumes) bought.add(v);
      lastLine = line;
      continue;
    }
    const single = singles.get(volume);
    if (!single) continue;
    toBuy.push({
      name: `Vol. ${volume}`,
      volumes: [volume],
      isbn13: single.isbn13 ?? null,
      title: single.title ?? null,
      book: null,
    });
    bought.add(volume);
  }
  return toBuy;
}
