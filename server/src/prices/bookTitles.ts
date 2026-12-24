// Books of a series whose titles don't say "Vol. N": read here so they can
// stand in for its volumes when no numbered volume is found anywhere.
//   - books named by the volumes they hold (booksByRun)
//   - the one book a short manga is sold whole in (wholeSeriesBook)
// They are a last resort, marked `standIn`: a series with even one numbered
// volume, from a catalog, a trusted source or the owner, is listed as it
// always was and never takes them (seriesService.ts getSeriesWithVolumes).
// And when a page still comes out empty though a catalog had books of the
// series, their titles are kept for the owner's Health page (unreadBooks,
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
// some series are sold in English only this way. Words in brackets after it
// ("(Paperback)") say nothing more
const RUN =
  /^(.*?\S)[\s,:]+(?:(\d{1,3})\s+)?\(?vol(?:ume)?s?\.?\s*(\d{1,3})\s*(?:[-‐‑–—&]|and|to)\s*(\d{1,3})\s*\)?(?:\s*\([^()\d]*\))?\s*$/i;
// more in one book is a box set or an edition
const MOST_IN_A_BOOK = 3;

type Run = { from: number; to: number; own: number | null };
function runOf(title: string, names: Set<string>): Run | null {
  // "3-in-1", "Omnibus", "Deluxe": that edition's book, which has its own
  // place (editionLines.ts)
  const m = editionNameOf(title) ? null : title.match(RUN);
  if (!m) return null;
  const from = Number(m[3]);
  const to = Number(m[4]);
  const holds = to - from + 1;
  if (from < 1 || holds < 2 || holds > MOST_IN_A_BOOK) return null;
  if (names.has(normalize(m[1]!))) {
    if (!m[2]) return { from, to, own: null };
    // its own number has to be one a book ending at `to` can have: "Persona
    // 3 Vol. 1-2" is Persona 3's, never Persona's third book
    const own = Number(m[2]);
    const fits =
      own >= Math.ceil(to / MOST_IN_A_BOOK) && own <= Math.ceil(to / 2);
    return fits ? { from, to, own } : null;
  }
  // the number is the name's own: "Mob Psycho 100 Vol. 1-2"
  return m[2] && names.has(normalize(`${m[1]} ${m[2]}`))
    ? { from, to, own: null }
    : null;
}

// the commonest number of volumes in one book
function usualSize(runs: Run[]) {
  const sizes = new Map<number, number>();
  for (const { from, to } of runs)
    sizes.set(to - from + 1, (sizes.get(to - from + 1) ?? 0) + 1);
  return [...sizes].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 2;
}

// The books of an answer that are named by the volumes they hold, each
// listed once for every volume, as CatalogBook.inBook has it. `titled`: the
// names a book of this series can carry. No book is left out for being hard
// to number: a book's number is only what it's called on the page
export function booksByRun(
  found: CatalogBook[],
  name: string,
  titled: string[] = [name],
): CatalogBook[] {
  if (isNovelName(name)) return [];
  const names = new Set(titled.map(normalize));
  const runs = found
    .flatMap((book) => {
      const run = book.inBook ? null : runOf(book.title, names);
      return run ? [{ book, run }] : [];
    })
    // in order, the printed book before its eBook
    .sort(
      (a, b) =>
        a.run.from - b.run.from ||
        Number(Boolean(a.book.ebook)) - Number(Boolean(b.book.ebook)),
    );
  const size = usualSize(runs.map(({ run }) => run));
  const read: CatalogBook[] = [];
  let lastTo = 0;
  let lastNumber = 0;
  for (const { book, run } of runs) {
    // the same volumes again (its eBook, another printing): the first stays
    if (run.from <= lastTo) continue;
    // its own number; or the next one, when it follows the book before; or
    // its place among books of the usual size
    const placed =
      run.own ??
      (run.from === lastTo + 1
        ? lastNumber + 1
        : Math.floor((run.from - 1) / size) + 1);
    const number = Math.max(placed, lastNumber + 1);
    for (let volume = run.from; volume <= run.to; volume++)
      read.push({
        ...book,
        title: `${name}, Book ${number}`,
        volume,
        comic: true,
        inBook: { book: number, from: run.from, to: run.to },
        standIn: true,
      });
    lastTo = run.to;
    lastNumber = number;
  }
  return read;
}

// Stand-ins gathered from several searches, as one list: a book is taken
// whole or not at all, the first to hold a volume keeping it, so two
// catalogs' copies of a book never share its volumes between them
export function oneOfEach(standIns: CatalogBook[]) {
  const taken = new Set<number | null>();
  const kept: CatalogBook[] = [];
  const books = new Map<string, CatalogBook[]>();
  for (const v of standIns)
    books.set(v.isbn13.trim(), [...(books.get(v.isbn13.trim()) ?? []), v]);
  for (const [, volumes] of books) {
    // (the same book found by two searches: once)
    const once = volumes.filter(
      (v, i) => volumes.findIndex((o) => o.volume === v.volume) === i,
    );
    if (once.some((v) => v.volume === null || taken.has(v.volume))) continue;
    for (const v of once) taken.add(v.volume);
    kept.push(...once);
  }
  return kept.sort((a, b) => (a.volume ?? 0) - (b.volume ?? 0));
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
// a book this long that doesn't say it's a comic may be the novel
// (seriesService.ts NOVEL_PAGES)
const NOVEL_PAGES = 230;

// A finished manga sold whole in one book goes by its name alone, with no
// number to read: "Look Back" is volume 1, and "Solanin" vols 1 and 2 in one
// book. Only from a manga publisher, and never by another author (the record
// may name none in English: "藤本タツキ"), since other books share such names.
// It's given a number in its title, as every volume has: the rest of the site
// reads a volume's number from there. A store lists it under its bare name,
// so its price check is told it is such a book (heldVolumes.ts), and takes a
// listing only when it is that name and nothing more (match.ts isWholeBook)
export function wholeSeriesBook(
  found: CatalogBook[],
  name: string,
  info: SeriesInfo | null,
  // the series has a light novel of the same name
  hasNovel = false,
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
      (last === 1
        ? book.comic || (!hasNovel && (book.pages ?? 0) < NOVEL_PAGES)
        : (book.pages ?? 0) >= last * PAGES_A_VOLUME &&
          (book.comic || !hasNovel)),
  );
  // one that says it's a comic first, the printed book before its eBook
  const rank = (b: CatalogBook) => Number(!b.comic) * 2 + Number(!!b.ebook);
  const book = [...its].sort((a, b) => rank(a) - rank(b))[0];
  if (!book) return [];
  if (last === 1)
    return [{ ...book, title: `${name}, Vol. 1`, volume: 1, standIn: true }];
  return Array.from({ length: last }, (_, i) => ({
    ...book,
    title: `${name}, Book 1`,
    volume: i + 1,
    comic: true,
    inBook: { book: 1, from: 1, to: last },
    standIn: true as const,
    whole: true as const,
  }));
}

// ---------- books nothing here could read ----------

const TITLES_KEPT = 5;
// titles of this series' books in English, from an answer nothing was read
// from: they open with its name, from a publisher that does mostly manga
export function unreadBooks(found: CatalogBook[], name: string) {
  // by its whole name, or the part before its colon: a catalog can shorten
  // "Booty Royale: Never Go Down Without a Fight!" to "Booty Royale"
  const wanted = [name, name.split(":")[0]!]
    .map((n) => `${normalize(n)} `)
    .filter((n) => n.trim());
  const titles = found
    .filter(
      (book) =>
        wanted.some((n) => `${normalize(book.title)} `.startsWith(n)) &&
        isNovelBook(book.title) === isNovelName(name) &&
        isMangaHouse(book.publisher),
    )
    .map((book) => book.title);
  return [...new Set(titles)].slice(0, TITLES_KEPT);
}

// `listed`: how many volumes the page shows all the same (0: none)
export type Unread = {
  name: string;
  titles: string[];
  listed: number;
  at: Date;
};
const unread = new Map<string, Unread>();
const MOST_KEPT = 100;

// A series' page made, with `volumes` on it and these titles not: noted for
// the owner (and logged, the first time). With none left out, any earlier
// note is settled
export function noteUnread(name: string, volumes: number, titles: string[]) {
  const key = normalize(name);
  if (!titles.length) {
    if (volumes > 0) unread.delete(key);
    return;
  }
  const kept = [...new Set(titles)].slice(0, TITLES_KEPT);
  if (!unread.has(key))
    warn(
      `series page missing books (${volumes} listed) for ${name}: ${kept.join(" | ")}`,
    );
  unread.delete(key);
  unread.set(key, { name, titles: kept, listed: volumes, at: new Date() });
  if (unread.size > MOST_KEPT) unread.delete(unread.keys().next().value!);
}
export const unreadNow = () => [...unread.values()].reverse();
export const forgetUnread = () => unread.clear();
