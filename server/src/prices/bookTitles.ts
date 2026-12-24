// Books of a series whose titles don't say "Vol. N", read for the series'
// list. Every catalog's answers pass through here (seriesService.ts
// volumesOfSeries), so a way of naming books is taught once, for all of them:
//   - a book named by the volumes it holds (withRunsRead)
//   - the one book a short manga is sold whole in (wholeSeriesBook)
// and when a series' page would still be empty though a catalog had books of
// it, those titles are kept for the owner's Health page (unreadBooks,
// noteUnread): a new way of naming books is seen, not silently dropped
import { isMangaHouse } from "./publishers.js";
import { isNovelBook, normalize } from "./stores/match.js";
import { isNovelName } from "./lightNovel.js";
import { editionNameOf } from "../util/shelf/editionNames.js";
import { warn } from "../util/warn.js";
import type { CatalogBook, SeriesInfo } from "./types.js";

// ---------- books named by the volumes they hold ----------

// "Booty Royale: Never Go Down Without a Fight! Vols. 15-16", "DARLING in the
// FRANXX Vol. 1-2", "PTSD Radio 3 (Vol. 5-6)" (with the book's own number):
// some series are sold in English only this way
const RUN =
  /^(.*?\S)[\s,:]+(?:(\d{1,3})\s+)?\(?vol(?:ume)?s?\.?\s*(\d{1,3})\s*(?:[-‐‑–&]|and|to)\s*(\d{1,3})\s*\)?\s*$/i;
// more in one book is a box set or an edition
const MOST_IN_A_BOOK = 3;

function runOf(title: string, names: Set<string>) {
  // "3-in-1", "Omnibus", "Deluxe": that edition's book, which has its own
  // place (editionLines.ts)
  const m = editionNameOf(title) ? null : title.match(RUN);
  if (!m) return null;
  const from = Number(m[3]);
  const to = Number(m[4]);
  const holds = to - from + 1;
  if (from < 1 || holds < 2 || holds > MOST_IN_A_BOOK) return null;
  if (names.has(normalize(m[1]!)))
    return { from, to, own: m[2] ? Number(m[2]) : null };
  // the number is the name's own: "Mob Psycho 100 Vol. 1-2"
  return m[2] && names.has(normalize(`${m[1]} ${m[2]}`))
    ? { from, to, own: null }
    : null;
}

// the commonest number of volumes in one book: a last book can hold one more
// ("High-Rise Invasion Vol. 19-21", after nine of two)
function usualSize(runs: { from: number; to: number }[]) {
  const sizes = new Map<number, number>();
  for (const { from, to } of runs)
    sizes.set(to - from + 1, (sizes.get(to - from + 1) ?? 0) + 1);
  return [...sizes].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
}

// the same books, with each one named by its run listed once for every
// volume it holds, as CatalogBook.inBook has it. `titled`: the other names a
// book of this series can carry
export function withRunsRead(
  found: CatalogBook[],
  name: string,
  titled: string[] = [],
): CatalogBook[] {
  if (isNovelName(name)) return found;
  const names = new Set([name, ...titled].map(normalize));
  const runs = new Map(
    found.flatMap((book) => {
      const run = book.inBook ? null : runOf(book.title, names);
      return run ? [[book, run] as const] : [];
    }),
  );
  if (!runs.size) return found;
  const size = usualSize([...runs.values()]);
  const read = [...runs]
    // the printed book before its eBook: the first found is the one listed
    .sort(([a], [b]) => Number(Boolean(a.ebook)) - Number(Boolean(b.ebook)))
    .flatMap(([book, { from, to, own }]) => {
      // out of step with the rest and with no number: its place isn't known
      if (own === null && (from - 1) % size !== 0) return [];
      const number = own ?? (from - 1) / size + 1;
      return Array.from({ length: to - from + 1 }, (_, i) => ({
        ...book,
        title: `${name}, Book ${number}`,
        volume: from + i,
        comic: true,
        inBook: { book: number, from, to },
        byItsRun: true as const,
      }));
    });
  // (which of them are the list is for singlesFirst, once other series' books,
  // which a search finds too, are told apart)
  return [...found.filter((book) => !runs.has(book)), ...read];
}

// With volumes sold one by one as well, a book of several is an omnibus, and
// the single ones are the list. Two of them, since a catalog can number one
// listing wrongly; and printed ones, since a series printed two at a time can
// still have single eBooks
const SINGLES_TO_COUNT = 2;
export function singlesFirst(
  books: CatalogBook[],
  // which are this series' own single volumes, when the books aren't only its
  isSingle: (book: CatalogBook) => boolean = () => true,
) {
  if (!books.some((b) => b.byItsRun)) return books;
  const singles = new Set(
    books
      .filter((b) => !b.inBook && !b.ebook && b.volume !== null && isSingle(b))
      .map((b) => b.volume),
  );
  return singles.size >= SINGLES_TO_COUNT
    ? books.filter((b) => !b.byItsRun)
    : books;
}

// ---------- a manga sold whole in one book ----------

const wordsOf = (text: string) => normalize(text).split(" ").filter(Boolean);
// the same person, whichever name comes first
const isBy = (book: CatalogBook, authors: string[]) => {
  const said = new Set(wordsOf(book.authors ?? ""));
  return authors.some((author) => {
    const words = wordsOf(author);
    return words.length > 0 && words.every((word) => said.has(word));
  });
};

// two or three volumes in one book run at least this long each ("Solanin",
// 412 pages of two); a shorter book is one of them that lost its number
const PAGES_A_VOLUME = 150;

// A finished manga sold whole in one book goes by its name alone, with no
// number to read: "Look Back" is volume 1, and "Solanin" vols 1 and 2 in one
// book. Only from a manga publisher, and never by another author (the record
// may name none in English: "藤本タツキ"), since other books share such names
export function wholeSeriesBook(
  found: CatalogBook[],
  name: string,
  info: SeriesInfo | null,
): CatalogBook[] {
  const last = info?.volumes ?? 0;
  if (info?.status !== "FINISHED" || last < 1 || last > MOST_IN_A_BOOK)
    return [];
  if (isNovelName(name)) return [];
  const names = new Set([name, info.name].map(normalize));
  const its = found.filter(
    (book) =>
      book.volume === null &&
      names.has(normalize(book.title)) &&
      isMangaHouse(book.publisher) &&
      (!book.authors || isBy(book, info.authors ?? [])) &&
      (last === 1 || (book.pages ?? 0) >= last * PAGES_A_VOLUME),
  );
  const book = its.find((b) => !b.ebook) ?? its[0];
  if (!book) return [];
  if (last === 1) return [{ ...book, volume: 1 }];
  return Array.from({ length: last }, (_, i) => ({
    ...book,
    volume: i + 1,
    comic: true,
    inBook: { book: 1, from: 1, to: last },
    byItsRun: true as const,
  }));
}

// ---------- books nothing here could read ----------

const TITLES_KEPT = 5;
// titles of this series' books in English, from an answer no volume was read
// from: they open with its name, from a publisher of manga in English
export function unreadBooks(found: CatalogBook[], name: string) {
  const wanted = `${normalize(name)} `;
  const titles = found
    .filter(
      (book) =>
        wanted.trim() &&
        `${normalize(book.title)} `.startsWith(wanted) &&
        isNovelBook(book.title) === isNovelName(name) &&
        isMangaHouse(book.publisher),
    )
    .map((book) => book.title);
  return [...new Set(titles)].slice(0, TITLES_KEPT);
}

export type Unread = { name: string; titles: string[]; at: Date };
const unread = new Map<string, Unread>();
const MOST_KEPT = 100;

// a series' page made: with no volumes though a catalog had its books, it's
// noted (and logged, once); with volumes, any earlier note is settled
export function noteUnread(name: string, volumes: number, titles: string[]) {
  const key = normalize(name);
  if (volumes > 0) return void unread.delete(key);
  if (!titles.length) return;
  if (!unread.has(key))
    warn(`empty page, unread books for ${name}: ${titles.join(" | ")}`);
  unread.delete(key);
  unread.set(key, { name, titles, at: new Date() });
  if (unread.size > MOST_KEPT) unread.delete(unread.keys().next().value!);
}
export const unreadNow = () => [...unread.values()].reverse();
export const forgetUnread = () => unread.clear();
