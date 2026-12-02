// The New tab for someone collecting an edition. A release check answers in
// single volumes ("vol. 13 is out, you're 25 behind"); for a series
// collected as VIZBIG that's the wrong unit. The shelf's list says where
// they are in the edition's books (manga.editionPlace, from the server's
// util/shelf/editionPlace.ts), and this reads a series' volume news through
// it. Pure.
//
// A book's release day comes from the catalogs (Google Books has most of
// them, to the day). Nothing is said about a day the catalogs don't give in
// full: a year alone isn't news.
import { fullDayOf, realBooksOf } from "./editionShelf";
import { rangesText } from "./ownedVolumes";
import { notOutYet } from "./releaseDate";
import { bookName } from "./bookName";
import { knowsNextVolume } from "./releaseMath";
import { pastTheEdition, type ToBuy } from "./pastTheEdition";
import type { EditionBook, EditionLine } from "./editions";
import type { Manga, ReleaseStatus } from "./types";

// today as the reader's own calendar has it, "2026-11-19"
export function todayOf(now = new Date()) {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

// still to come on `today`: a day after it, or a month that hasn't begun
// ("2027-03"), as the server reads it (util/shelf/editionPlace.ts
// comesAfter), so the bar and the email agree
const MONTH = /^\d{4}-\d{2}$/;
function stillComing(published: string | null | undefined, today: string) {
  const day = fullDayOf(published);
  if (day) return day > today;
  return (
    published != null && MONTH.test(published) && published > today.slice(0, 7)
  );
}

// The news the series' page has for someone collecting an edition: their
// next book is just out, or has a day it comes out. As for single volumes
// (pages/Details/releaseNews.ts), it's news only for someone caught up:
//   - they have a book of the edition, and every book before their furthest
//   - the next one is out and is the newest out ("VIZBIG 13 is out!"), or
//     isn't out yet and has a day ("VIZBIG 13 comes out Mar 4")
// A book is "had" when they own all of it or have read all of it. Null when
// there's no such news, and whenever the day isn't known in full
export function editionRelease(
  line: EditionLine,
  owned: number[],
  readVolume: number | null,
  today: string,
): { book: EditionBook; isOut: boolean; day: string } | null {
  const books = realBooksOf(line);
  const mine = new Set(owned);
  const had = (book: EditionBook) =>
    book.volumes.every((v) => mine.has(v)) ||
    Math.max(...book.volumes) <= (readVolume ?? 0);
  const furthest = books.map(had).lastIndexOf(true);
  if (furthest < 0) return null;
  // a gap behind their furthest is being behind, not news
  if (!books.slice(0, furthest).every(had)) return null;
  const next = books[furthest + 1];
  const day = fullDayOf(next?.published);
  if (!next || !day) return null;
  if (day > today) return { book: next, isOut: false, day };
  // out: news only when it's the newest out. With another after it that
  // isn't known to be still coming, they're further behind than one book
  const after = books[furthest + 2];
  if (after && !stillComing(after.published, today)) return null;
  return { book: next, isOut: true, day };
}

type Place = NonNullable<Manga["editionPlace"]>;

// the place, when it says enough to count in books
const inBooks = (m: Pick<Manga, "editionPlace">): Place | null =>
  m.editionPlace && m.editionPlace.behind != null ? m.editionPlace : null;

// What's past the end of their edition that they don't have, in what they'd
// buy it as: another edition's books and single volumes (lib/
// pastTheEdition.ts), from the single volumes out past it. Nothing from a
// server too old to say where the edition ends
function pastTheirEdition(place: Place, found: ReleaseStatus): ToBuy[] {
  const endsAt = place.endsAt;
  if (endsAt == null) return [];
  const byVolume = new Map(
    [...(found.gapVolumes ?? []), ...(found.outVolumes ?? [])]
      .filter((v) => v.volume > endsAt)
      .map((v) => [v.volume, v] as const),
  );
  return pastTheEdition([...byVolume.values()], place.others ?? []);
}

// one thing to get, as the card and its list name it: a book of their
// edition, another edition's book, or a single volume. `firstVolume` and
// `lastVolume`: the first and last volumes it holds, when known (which
// comes next is by its first, and so is being seen: see forEdition)
type NextUp = {
  label: string;
  number: number;
  name: string;
  stamp: string;
  isbn13: string | null;
  title: string | null;
  firstVolume: number | null;
  lastVolume: number | null;
  // a single volume's number; null for a book
  single: number | null;
  // a book's key, "vizbig:5": what Hide saves for it; null for a single
  bookKey: string | null;
};
const asNextUp =
  (label: string) =>
  (b: ToBuy): NextUp => ({
    label: b.book?.label ?? label,
    number: b.book?.number ?? b.volumes[0]!,
    name: b.name,
    stamp: b.book ? `Book ${b.book.number}` : b.name,
    isbn13: b.isbn13,
    title: b.title,
    firstVolume: b.volumes[0]!,
    lastVolume: Math.max(...b.volumes),
    single: b.book ? null : b.volumes[0]!,
    bookKey: b.book ? `${b.book.key}:${b.book.number}` : null,
  });

// A series' release answer as its reader should hear it. Someone with books
// of their edition still to get has them counted and named as books, and
// whatever comes after the edition's end counted with them. Someone with
// every book of it has what comes after as their news: the edition can run
// out before the series does (Definitive ends at book 4, VIZBIG goes on to
// book 12, vol. 37 is only sold on its own), and without this the series
// went quiet. Their own edition's next book still to come keeps it quiet:
// they wait for theirs. (Chapters and Japan are left as they are)
export function forEdition(
  m: Pick<
    Manga,
    "editionPlace" | "seenVolume" | "hiddenVolumes" | "hiddenBooks"
  >,
  found: ReleaseStatus | null,
  // a reader who fills their gaps first (Settings): their first gap past
  // the edition is next, not the first volume past their furthest
  nextFor: "after" | "gap" = "after",
): ReleaseStatus | null {
  const place = inBooks(m);
  if (!found || !place) return found;
  const noNews = { ...found, hasNewVolume: false, volumeListed: false };
  const past = pastTheirEdition(place, found);
  // their next book isn't out yet: they wait for it. (A month alone, "2027-
  // 03", is the 1st of it, as everywhere a release date is read)
  if (notOutYet(place.nextPublished)) return noNews;
  // the volumes of one of their edition's books out, by its number
  const volumesOf = (number: number) => {
    const at = place.bookNumbers?.indexOf(number) ?? -1;
    return at < 0 ? null : (place.books?.[at] ?? null);
  };
  const firstOf = (number: number) => volumesOf(number)?.[0] ?? null;
  const lastOf = (number: number) => {
    const volumes = volumesOf(number);
    return volumes?.length ? Math.max(...volumes) : null;
  };
  // a book of their edition, as it's hidden: "definitive:3". None from a
  // shelf saved before books had keys (kept on a phone, offline): Hide then
  // hides up to its last volume, as before keys, never under a made-up key
  const keyOf = (number: number) =>
    place.key ? `${place.key}:${number}` : null;
  // their edition's next book past their furthest, as the shelf named it
  const theirNext: NextUp | null =
    place.next == null
      ? null
      : {
          label: place.label,
          number: place.next,
          name: bookName(place.label, place.next),
          stamp: `Book ${place.next}`,
          isbn13: place.nextIsbn13 ?? null,
          title: place.nextTitle ?? null,
          firstVolume: firstOf(place.next),
          lastVolume: lastOf(place.next),
          single: null,
          bookKey: keyOf(place.next),
        };
  // their edition's books out that they don't have, gaps behind their
  // furthest too (owning Definitive 1 and 4, not 2 and 3), counted and named
  // as books, and what comes after the edition after them
  const own: NextUp[] = (place.toGet ?? []).map((b) =>
    b.number === place.next && theirNext
      ? theirNext
      : {
          label: place.label,
          number: b.number,
          name: bookName(place.label, b.number),
          stamp: `Book ${b.number}`,
          isbn13: b.isbn13,
          title: b.title,
          firstVolume: firstOf(b.number),
          lastVolume: lastOf(b.number),
          single: null,
          bookKey: keyOf(b.number),
        },
  );
  const after = past.map(asNextUp(place.label));
  const all = [...own, ...after];
  if (!theirNext && !all.length) return noNews;
  // how many of their own: the shelf's count (a shelf sent before the list
  // of them was has only the count)
  const ownCount = Math.max(place.behind ?? (theirNext ? 1 : 0), own.length);
  // which is next: a reader who fills gaps first, the first missing; else
  // their edition's next book past their furthest, or past the edition the
  // first thing past the furthest they have
  const furthest = found.currentVolume ?? 0;
  const pastTheirs = after.find((b) => b.firstVolume! > furthest);
  const next =
    nextFor === "gap"
      ? (own[0] ?? theirNext ?? after[0]!)
      : (theirNext ?? pastTheirs ?? all[0]!);
  // Hidden or not, by what it is, as Hide saves it and the email and the
  // series page read it: a book by its key ("vizbig:5", Manga.hiddenBooks),
  // a single volume by its number. A book hidden before books had keys
  // saved "seen up to" its first volume (Definitive 4, vols. 10-12, as 10),
  // and older app builds still do: so the book after their furthest is also
  // hidden once seen up to its first volume. Never a gap behind it (a
  // reader who fills gaps first): no hide before keys ever named one. The
  // release check judged the next single volume, which can come well before
  // the book (a reader who has read past what they own)
  const seenUpTo = (volume: number | null) =>
    volume != null && volume <= (m.seenVolume ?? 0);
  const afterFurthest = next === theirNext || next === pastTheirs;
  const hidden = next.bookKey
    ? (afterFurthest && seenUpTo(next.firstVolume)) ||
      (m.hiddenBooks ?? []).includes(next.bookKey)
    : seenUpTo(next.lastVolume) ||
      (next.lastVolume != null &&
        (m.hiddenVolumes ?? []).includes(next.lastVolume));
  const judged = next.bookKey != null || next.lastVolume != null;
  // on the list, counted in what they'd buy: "within 2" is two books to get,
  // never the single volumes they hold (Definitive 5 is one book, not 24
  // volumes behind vol. 36). While their edition has a next book, only its
  // books count, as the email counts them: singles out past its known end
  // come later as its own books (VIZBIG 11 out, singles 34-40 too: one
  // behind). A server too old to send the setting keeps its answer
  const toGetCount = ownCount + after.length;
  const withinCount = theirNext ? ownCount : toGetCount;
  const listed =
    found.volumesWithin === undefined
      ? found.volumeListed
      : found.volumesWithin == null || withinCount <= found.volumesWithin;
  return {
    ...found,
    volumeListed: judged ? listed : found.volumeListed,
    hasNewVolume: judged ? listed && !hidden : found.hasNewVolume,
    editionBooks: {
      label: next.label,
      next: next.number,
      nextName: next.name,
      stamp: next.stamp,
      single: next.single,
      lastVolume: next.lastVolume,
      bookKey: next.bookKey,
      behind: toGetCount,
      isbn13: next.isbn13,
      title: next.title,
      toGet: all.map(({ number, isbn13, title, name }) => ({
        number,
        isbn13,
        title,
        name,
      })),
    },
  };
}

// collected in an edition's books (the shelf sent its place, even one from
// an older server without the counts): its volume news is an edition's, and
// with none to give it has none, never a single volume of its own books
// (Prices' Next for you reads this)
export const collectsInBooks = (m: Pick<Manga, "editionPlace">) =>
  m.editionPlace != null;

// every series' answer, read that way: what the New tab and its count use
export function editionReleases(
  manga: Manga[],
  releases: Record<number, ReleaseStatus | null>,
  nextFor: "after" | "gap" = "after",
) {
  const collected = manga.filter((m) => inBooks(m) && m.id in releases);
  if (!collected.length) return releases;
  const read = { ...releases };
  for (const m of collected)
    read[m.id] = forEdition(m, releases[m.id]!, nextFor);
  return read;
}

// Where they are, in the edition's books. The books they own when they're
// all whole books ("You have Definitive 3–4": never "up to 4" when 1 and 2
// aren't theirs); else as far as they've got. Past the edition's end they
// own more than its books, so the card says it in volumes (undefined)
function yoursIn(place: Place, past: boolean) {
  if (past) return undefined;
  if (place.owned?.length)
    return `You have ${place.label} ${rangesText(place.owned)}`;
  return place.upTo ? `You have up to ${place.label} ${place.upTo}` : undefined;
}

// What a New card says for a series collected as an edition, from its
// answer read that way (forEdition): "Definitive 3 next", "VIZBIG 5 next",
// "Vol. 37 next". Null for single volumes, and when nothing is next
export function editionNews(
  m: Pick<Manga, "editionPlace">,
  found: ReleaseStatus | null | undefined,
) {
  const place = inBooks(m);
  const books = found?.editionBooks;
  if (!place || !books) return null;
  return {
    text: `${books.nextName} next`,
    // one is just the next one: that's news, not a count
    behind: books.behind > 1 ? `${books.behind} books to get` : undefined,
    yours: yoursIn(place, place.next == null),
    // how many books behind, for the pile it's put in
    count: books.behind,
  };
}

// The cover to show on New for what's next: the book itself, from the cover
// route. An edition's next book (VIZBIG 5's, not a single volume's), or the
// next single volume's (vol. 37's, not the series' first). Null when no book
// is known for it (the catalog has a hole there): the series' cover then,
// which also stands in while it loads, or when it won't
export function nextCoverOf(found: ReleaseStatus | null | undefined) {
  const isbn = found?.editionBooks
    ? found.editionBooks.isbn13?.trim()
    : knowsNextVolume(found)
      ? found?.nextVolumeBook?.isbn13?.trim()
      : null;
  return isbn ? `/api/prices/cover/${isbn}` : null;
}
