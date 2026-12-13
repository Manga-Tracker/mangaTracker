// A barcode scanned on the shelf: which book it is and which series and
// volumes it holds. Part of the price service (service.ts lists the parts).
import { getSeriesInfo } from "./sources/anilist.js";
import {
  isNovelBook,
  normalize,
  halfVolume,
  numberedSeriesName,
  seriesName,
  bookNumberOf,
  omnibusVolumes,
  editionOfTitle,
  setRun,
  isSetOfBooks,
} from "./stores/match.js";
import { baseName, isNovelName, novelName } from "./lightNovel.js";
import {
  bookNumberIn,
  editionVolumes,
  withoutEdition,
} from "../util/shelf/editions.js";
import { bookInLine } from "./editionBooks.js";
import { onlyBookOf, volumesByName } from "../util/shelf/editionNames.js";
import { answeredVolumes } from "../util/shelf/bookVolumeAnswers.js";
import { titleVolume } from "./volumeNames.js";
import { trustedVolume } from "./trustedBooks.js";
import priceQueries from "../models/priceQueries.js";
import { getOrCreateBook, getVolumePrices } from "./volumeService.js";
import { getSeriesWithVolumes } from "./seriesService.js";

// ---------- a scanned barcode ----------

// which series and volume a scanned ISBN is, for adding it to a shelf. The
// stored book or the free catalog only: it never asks a store for a price, so
// a scan never spends a paid search. Null when the catalog doesn't know it or
// the title carries no volume number
export async function lookupScannedIsbn(
  isbn13: string,
  // who's scanning, when signed in: their own answer to "which volumes are
  // in this book?" comes first (util/shelf/bookVolumeAnswers.ts)
  userId?: number | null,
) {
  const found = await getOrCreateBook(isbn13);
  if (!found) return null;
  const book = {
    ...found,
    title: await fullerTitle(await asTrusted(await asListed(found))),
  };
  // "Berserk Deluxe Edition, Vol. 2" is Berserk, and vols 4 to 6
  const fullName = numberedSeriesName(book.title);
  const named = withoutEdition(fullName);
  const inEdition = editionVolumes(
    fullName,
    book.title,
    titleVolume(book.title),
  );
  // a book holding several volumes ("Vinland Saga, Book 9"): the series'
  // list says which, and every one of them goes on the shelf
  const inBook =
    bookNumberOf(book.title) === null
      ? null
      : ((await getSeriesWithVolumes(named).catch(() => null))?.volumes.find(
          (v) => v.isbn13 === book.isbn13 && v.inBook,
        )?.inBook ?? null);
  // any other edition's book ("Vagabond Definitive Edition, Vol. 1"): the
  // series' edition lines say what it holds (prices/editionBooks.ts)
  // What an edition's book holds, the most certain first:
  //   1. its own title ("Omnibus 1 (Vol. 1-3)", "Naruto #1-3", or each
  //      volume's name in brackets)
  //   2. the hand-kept table of uneven editions (inEdition), which counts by
  //      the book's number: "(Omnibus) Vol. 9-10" isn't the ninth omnibus
  //   3. its series' edition lines, built from the catalog
  //   4. its edition's name, when the name is the count (book 2 of a
  //      VIZBIG or a 3-in-1 holds vols 4 to 6)
  // then nothing at all for an omnibus that can't say (never a guess)
  const edition = editionOfTitle(book.title);
  const stated = omnibusVolumes(book.title);
  let held: number[] | null = stated?.length ? stated : inEdition;
  if (!inBook && !held && edition) {
    held = await volumesInItsLine(named, book.isbn13);
    // by its name's count, but never past the last volume of a finished
    // series: Bleach's 25th 3-in-1 holds 73 and 74, there is no 75
    if (!held) {
      const byName = volumesByName(
        edition,
        titleVolume(book.title) ?? onlyBookOf(edition),
      );
      const ofSeries = byName && (await getSeriesInfo(named).catch(() => null));
      held = byName && upToLastVolume(byName, ofSeries);
    }
  }
  // a box set: every volume its title says it holds, or the whole of a
  // finished series for a "complete" one
  // (or a title that ends in a long run, as a catalog names some sets:
  // "Naruto #28-48")
  const longRun = setRun(book.title);
  const boxSet = isSetOfBooks(book.title);
  if (boxSet && !held)
    held = longRun ?? (await boxSetVolumes(book.title, named));
  // What nothing above could say: an edition's book (or a box set) whose
  // volumes aren't known. Readers' own answers then (theirs, or the one
  // three readers agree on); and with none, it's said to be unsure, so the
  // page asks "Which volumes are in this book?" rather than guess
  const cantSay = !inBook && !held && (boxSet || Boolean(edition));
  const answered = cantSay
    ? await answeredVolumes(book.isbn13, userId).catch(() => null)
    : null;
  if (answered?.length) held = answered;
  const unsure = cantSay && !answered?.length;
  const omnibus = inBook ? null : (held ?? stated);
  if (omnibus && !omnibus.length && !unsure) return null;
  // the first volume it holds: as its series' list says, as its title
  // says, or the one volume its title names
  let volume = halfVolume(book.title) ?? titleVolume(book.title);
  if (inBook) volume = inBook.from;
  else if (omnibus?.length) volume = omnibus[0]!;
  // a book that names no volume is still a book they can say the volumes of
  if (volume == null && !unsure) return null;
  // the catalog sometimes says so only in brackets ("Overlord, Vol. 3 (light
  // novel)"), which seriesName drops
  const lightNovel =
    isNovelName(named) ||
    isNovelBook(book.title) ||
    /\blight novel\b/i.test(book.title);
  // a novel goes by "Overlord Light Novel", so the shelf match finds the
  // novel and never the manga of the same name
  const series = lightNovel ? novelName(baseName(named)) : named;
  // the shelf keeps AniList's spelling ("One Piece", not the catalog's "ONE
  // PIECE"), but only when it's the same name apart from capitals and
  // punctuation, so a scan never lands under another series
  const info = await getSeriesInfo(series).catch(() => null);
  const ownName = lightNovel ? baseName(series) : series;
  const spelled = info && (lightNovel ? baseName(info.name) : info.name);
  // (spaces too: a catalog's "Dragonball" is AniList's "Dragon Ball")
  const letters = (name: string) => normalize(name).replace(/\s+/g, "");
  const shelfName =
    spelled && letters(spelled) === letters(ownName) ? spelled : ownName;
  return {
    isbn13: book.isbn13,
    title: book.title,
    // (null only when unsure, and its title names none)
    volume,
    // every volume it holds, when it's one book holding several. Empty
    // when unsure
    volumes: inBook
      ? Array.from(
          { length: inBook.to - inBook.from + 1 },
          (_, i) => inBook.from + i,
        )
      : omnibus?.length
        ? omnibus
        : volume != null && !unsure
          ? [volume]
          : [],
    // the app can't say what this book holds: the page asks the reader
    // (POST /api/manga/book-volumes), and never puts a guess on the shelf
    unsure,
    // its edition, as the page names the book ("Deluxe"), and its number
    edition: boxSet ? "Box set" : (edition?.label ?? null),
    bookNumber: bookNumberIn(
      named,
      book.title,
      titleVolume(book.title),
      boxSet ? null : stated,
    ),
    // the price checker's name ("Overlord Light Novel"), for /api/manga/match
    series,
    // the name a shelf keeps it under: a novel is the series' own name, marked
    shelfName,
    lightNovel,
    coverUrl: book.coverUrl,
  };
}

// A book stored under nothing but its series' name ("Nana", or "Mob Psycho
// 100" for its vol. 2, which then read as vol. 100 of "Mob Psycho"): its
// series' saved list says which volume it is, as its page is headed
// (volumeNames.ts volumeHeading). A title with its own number ("Blue Lock 4")
// is more than the name, and keeps it. The saved list only: asks nobody
async function asListed<B extends { isbn13: string; title: string }>(
  book: B,
): Promise<B> {
  if (
    /\bvol(?:ume)?\b/i.test(book.title) ||
    bookNumberOf(book.title) !== null ||
    editionOfTitle(book.title) ||
    omnibusVolumes(book.title) ||
    isSetOfBooks(book.title)
  )
    return book;
  const listed = await priceQueries
    .getSavedVolume(book.isbn13.trim())
    .catch(() => null);
  const volume = listed?.volume;
  if (!volume || !Number.isInteger(volume) || listed.inBook) return book;
  const series = numberedSeriesName(listed.title);
  return titleVolume(listed.title) === volume &&
    normalize(series) === normalize(book.title)
    ? { ...book, title: `${series}, Vol. ${volume}` }
    : book;
}

// A book's stored title is the first one any catalog gave, for good: "Death
// Note, Vol. 8" for the ISBN every list since calls vol. 13. A trusted list
// (three readers agreeing, or checked by hand) that has this ISBN as another
// volume of the same series is right. Only plain volumes: a book holding
// several says so itself
async function asTrusted<B extends { isbn13: string; title: string }>(
  book: B,
): Promise<B> {
  const volume = titleVolume(book.title);
  if (
    volume === null ||
    halfVolume(book.title) !== null ||
    editionOfTitle(book.title) ||
    omnibusVolumes(book.title) ||
    isSetOfBooks(book.title)
  )
    return book;
  const trusted = await trustedVolume(book.isbn13.trim()).catch(() => null);
  if (!trusted || trusted.volume === volume) return book;
  const series = seriesName(book.title);
  if (normalize(series) !== normalize(trusted.series)) return book;
  return { ...book, title: `${series}, Vol. ${trusted.volume}` };
}

// The title that says most about a book. One filed as a plain volume may be
// an omnibus its series' edition lines name in full ("Tokyo Revengers
// (Omnibus) Vol. 9-10" for "Tokyo Revengers, Vol. 9"): that title, by the
// same barcode. Otherwise its own. Only what's saved is read, so scanning a
// plain volume asks nobody
async function fullerTitle(book: { isbn13: string; title: string }) {
  const volume = titleVolume(book.title);
  if (
    volume === null ||
    editionOfTitle(book.title) ||
    omnibusVolumes(book.title) ||
    isSetOfBooks(book.title)
  )
    return book.title;
  const inLine = await bookInLine(
    { name: seriesName(book.title), volumes: [] },
    book.isbn13.trim(),
    false,
  ).catch(() => null);
  const title = inLine?.book.title;
  if (!title || !editionOfTitle(title)) return book.title;
  // the same number, whichever it is: the first volume it says it holds, or
  // the book's own ("Vagabond Definitive Edition, Vol. 8" for "Vagabond,
  // Vol. 8", which holds 22 to 24)
  const isThisOne =
    omnibusVolumes(title)?.[0] === volume || titleVolume(title) === volume;
  return isThisOne ? title : book.title;
}

// the longest run a box set's title may claim
const MOST_IN_A_SET = 200;

// volumes worked out from an edition's name, held to what exists: a series
// AniList says is finished has a last volume, and nothing is past it. null
// when that leaves none (the book is then asked about)
export function upToLastVolume(
  volumes: number[],
  series: { status?: string | null; volumes?: number | null } | null,
) {
  const last = series?.status === "FINISHED" ? series.volumes : null;
  if (!last) return volumes;
  const real = volumes.filter((v) => v <= last);
  return real.length ? real : null;
}

// The volumes a box set holds: the run its title says ("Includes vols. 1-14",
// "Volumes 1-27"), or, for a "complete" set of a series AniList says is
// finished, every volume of it. null when neither says
async function boxSetVolumes(title: string, series: string) {
  const said = title.match(
    /\bvol(?:ume)?s?\.?\s*(\d{1,3})\s*(?:-|–|to)\s*(\d{1,3})/i,
  );
  const from = Number(said?.[1]);
  const to = Number(said?.[2]);
  if (said && to > from && to - from < MOST_IN_A_SET)
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  if (!/\bcomplete\b/i.test(title)) return null;
  const info = await getSeriesInfo(series).catch(() => null);
  return info?.status === "FINISHED" && info.volumes
    ? Array.from({ length: info.volumes }, (_, i) => i + 1)
    : null;
}

// the volumes an edition's book holds, from its series' edition lines; null
// when no line lists it (the book then goes by the number in its title)
async function volumesInItsLine(series: string, isbn13: string) {
  // by the series' name alone when its own list can't be read (AniList
  // slow or down): the lines come from the catalog, not from AniList
  const found = await getSeriesWithVolumes(series).catch(() => null);
  const inLine = await bookInLine(
    found ?? { name: series, volumes: [] },
    isbn13,
  ).catch(() => null);
  return inLine?.book.volumes.length ? inLine.book.volumes : null;
}

export type ScannedBook = NonNullable<
  Awaited<ReturnType<typeof lookupScannedIsbn>>
>;

export type VolumePrices = NonNullable<
  Awaited<ReturnType<typeof getVolumePrices>>
>;
