// A book of an edition line that no catalog listed under its edition's name
// ("not listed yet"), found under a plain title instead. Open Library files
// One Piece's Omnibus 32 as "One Piece, Vol. 32", which the line's search
// for "omnibus" never sees, and which read on its own is the single Vol. 32.
//
// So for each such gap, one search for "<series> Vol. N", and a record fills
// it only when all three hold:
//   1. it isn't a single volume the series' own list knows (by ISBN)
//   2. every year the catalog gives for it falls between the years of the
//      line's books either side (Omnibus 31 2021, Omnibus 33 2023: 2022). A
//      single of the same number came out years before; a reprint of it
//      lists those years too
//   3. it's the only record that passes: two, and nothing is guessed
// A 979-8 record must name a manga publisher we know: self-published
// "Naruto Vol 22" bootlegs (9798692521675) sit under that prefix
// A book a catalog listed under its edition's name is never replaced.
import { normalize } from "./stores/match.js";
import { openLibraryFetch } from "./sources/openLibrary.js";
import { TRADE_ISBN, type EditionLine } from "./editionLines.js";
import { isEnglishPublisher } from "./publishers.js";

// a catalog record, as much as the rule reads
export type GapRecord = {
  title: string;
  isbn13: string;
  years: number[];
  publishers?: string[];
};

// a publisher's printing: any older prefix, or a 979-8 a publisher we know
// put its name to
const fromAPublisher = (record: GapRecord) =>
  !record.isbn13.startsWith("9798") ||
  (record.publishers ?? []).some(isEnglishPublisher);

// gaps asked about per series: Open Library is shared and free
const MOST_GAPS = 6;
const TIMEOUT_MS = 8000;

const yearOf = (published?: string | null) => {
  const year = Number(published?.slice(0, 4));
  return Number.isInteger(year) && year > 0 ? year : null;
};

// the years a gap's book must fall between: the nearest listed books either
// side that have a date. null when one side has none, so nothing can be
// checked
export function gapWindow(line: EditionLine, number: number) {
  const dated = line.books.filter((b) => b.listed && yearOf(b.published));
  const before = dated.filter((b) => b.number < number).at(-1);
  const after = dated.find((b) => b.number > number);
  if (!before || !after) return null;
  return { from: yearOf(before.published)!, to: yearOf(after.published)! };
}

// whether a title is the series' book N under a plain title: the series'
// name, then only "Vol." and the number ("One Piece, Vol. 32", "ONE PIECE
// 32"); never a set, a box or another number
export function plainTitleOf(name: string, title: string, number: number) {
  const series = normalize(name);
  const words = normalize(title);
  if (!words.startsWith(series + " ")) return false;
  const rest = words.slice(series.length).trim().split(" ");
  const numbers = rest.filter((w) => /^\d+$/.test(w));
  const others = rest.filter((w) => !/^\d+$/.test(w));
  return (
    numbers.length === 1 &&
    Number(numbers[0]) === number &&
    others.every((w) => w === "vol" || w === "volume")
  );
}

// the one record that fills book N of a line, or null (the three checks
// above). `singles`: every ISBN the series' own list knows; `taken`: every
// ISBN already in one of its lines
export function gapFill(
  name: string,
  line: EditionLine,
  number: number,
  records: GapRecord[],
  singles: Set<string>,
  taken: Set<string>,
): GapRecord | null {
  const window = gapWindow(line, number);
  if (!window) return null;
  const passing = records.filter(
    (record) =>
      plainTitleOf(name, record.title, number) &&
      fromAPublisher(record) &&
      !singles.has(record.isbn13) &&
      !taken.has(record.isbn13) &&
      record.years.length > 0 &&
      record.years.every((y) => y >= window.from && y <= window.to),
  );
  return passing.length === 1 ? passing[0]! : null;
}

type OpenLibraryDoc = {
  title?: string;
  isbn?: string[];
  publish_year?: number[];
  publisher?: string[];
};

// Open Library's records titled with the series' name and the number
async function searchPlain(name: string, number: number): Promise<GapRecord[]> {
  const url = new URL("https://openlibrary.org/search.json");
  const quoted = name.replace(/["\\]/g, " ");
  url.searchParams.set("q", `title:"${quoted}" AND title:${number}`);
  url.searchParams.set("fields", "title,isbn,publish_year,publisher");
  url.searchParams.set("limit", "50");
  const res = await openLibraryFetch(url, TIMEOUT_MS);
  if (!res.ok) throw new Error(`Open Library answered ${res.status}`);
  const { docs = [] } = (await res.json()) as { docs?: OpenLibraryDoc[] };
  return docs.flatMap((doc) => {
    // the US trade copy: a record lists every language's ISBNs together
    const isbn13 = doc.isbn?.find((i) => TRADE_ISBN.test(i));
    return doc.title && isbn13
      ? [
          {
            title: doc.title,
            isbn13,
            years: doc.publish_year ?? [],
            publishers: doc.publisher ?? [],
          },
        ]
      : [];
  });
}

// The lines with their gaps filled where a record passes. A search that
// fails leaves its gap as it was. `singles`: the ISBNs of the series' own
// volume list; none known (the edition job, before the series' page has been
// opened) and nothing is filled, as check 1 can't be made.
// The searches go out together: a visitor's page waits on a build, and Open
// Library's queue (sources/openLibrary.ts) keeps them to its pace
export async function withGapsFilled(
  name: string,
  lines: EditionLine[],
  singles: Set<string>,
  search: (name: string, number: number) => Promise<GapRecord[]> = searchPlain,
): Promise<EditionLine[]> {
  if (!singles.size) return lines;
  const gaps = lines
    .flatMap((line) =>
      line.books
        .filter((book) => !book.listed && gapWindow(line, book.number))
        .map((book) => ({ line, book })),
    )
    .slice(0, MOST_GAPS);
  if (!gaps.length) return lines;
  const answers = await Promise.all(
    gaps.map(({ book }) => search(name, book.number).catch(() => [])),
  );
  const taken = new Set(
    lines.flatMap((line) => line.books.flatMap((b) => b.isbn13 ?? [])),
  );
  gaps.forEach(({ line, book }, i) => {
    const found = gapFill(name, line, book.number, answers[i]!, singles, taken);
    if (!found) return;
    book.isbn13 = found.isbn13;
    // no title of its own: "One Piece, Vol. 32" reads as the single, so
    // every page names it by its line ("One Piece Omnibus 32")
    book.title = null;
    book.listed = true;
    // no day: the catalog gives only a year, and every reader of a book's
    // day expects at least a month (alerts, "Coming" text)
    taken.add(found.isbn13);
  });
  return lines;
}
