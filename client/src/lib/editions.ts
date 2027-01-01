// A series' other editions, and what a reader collecting one still needs:
// "Deluxe 3 (vols. 7–9)" and not three paperbacks. The lines come from the
// server (prices/editionLines.ts); everything here is worked out from a line
// and the volumes they own, however they came to own them.
import type { NewBook, OwnedBook } from "./books";
import { bookName } from "./bookName";
import { rangesText } from "./ownedVolumes";
import { APOSTROPHES, nameKey } from "./searchText";

export type EditionBook = {
  number: number;
  volumes: number[];
  isbn13: string | null;
  title: string | null;
  // in the catalog, with an ISBN; false: worked out from the line
  listed: boolean;
  // the server's hand table says this book exists, listed or not
  sure?: boolean;
  // the day it came out, when a catalog says
  published?: string | null;
  knownPriceCents?: number | null;
  // its cheapest used copy in stock now, when one is known
  usedCents?: number | null;
  // when each was checked: up to 90 days ago (server cardPrices.ts)
  knownCheckedAt?: string | null;
  usedCheckedAt?: string | null;
};
export type EditionLine = {
  key: string;
  kind: "omnibus" | "deluxe";
  label: string;
  books: EditionBook[];
};

// What one of a line's books holds, for the "Collect as" choice: "3 volumes
// a book", "2–3 volumes a book" where they differ. null when none of its
// books are known (said by name only, never guessed)
export function perBookText(line: Pick<EditionLine, "books">) {
  const sizes = line.books.map((book) => book.volumes.length).filter(Boolean);
  if (!sizes.length) return null;
  const least = Math.min(...sizes);
  const most = Math.max(...sizes);
  return least === most
    ? `${most} volumes a book`
    : `${least}–${most} volumes a book`;
}

// the "Collect as" choices: single volumes, then each line, every one saying
// what its books hold. `noSingles`: a series sold only as books says so
export const collectAsOptions = (lines: EditionLine[], noSingles: boolean) => [
  {
    value: "singles",
    label: "Single volumes",
    hint: noSingles ? "none sold in English" : "one a book",
  },
  ...lines.map((l) => ({
    value: l.key,
    label: l.label,
    hint: perBookText(l),
  })),
];

// "Deluxe 3", "2-in-1 Book 1"
export const editionBookLabel = (line: EditionLine, book: EditionBook) =>
  bookName(line.label, book.number);
export const insideText = (book: Pick<EditionBook, "volumes">) =>
  `${book.volumes.length === 1 ? "vol." : "vols."} ${rangesText(book.volumes)}`;

// an edition book they've recorded already: the same ISBN, or without one
// the same kind of edition holding the same volumes (Deluxe 3 and a Perfect
// Edition 3 hold different volumes, so they're never mixed up)
export const isSameBook = (
  had: Pick<OwnedBook, "isbn13" | "edition" | "volumes">,
  line: EditionLine,
  book: EditionBook,
) =>
  had.isbn13 && book.isbn13
    ? had.isbn13 === book.isbn13
    : had.edition === line.kind && had.volumes.join() === book.volumes.join();

// an edition's book as "Your books" records it
export const asOwnedBook = (line: EditionLine, book: EditionBook): NewBook => ({
  edition: line.kind,
  number: book.number,
  title: book.title ?? editionBookLabel(line, book),
  isbn13: book.isbn13,
  volumes: book.volumes,
});

// a book of the line beside what they own of it
type PlannedBook = EditionBook & {
  // how many of its volumes they own already, in any edition
  have: number;
};

// the place of the last item that passes the test, or -1
const lastIndexWhere = <T>(list: T[], passes: (item: T) => boolean) => {
  for (let i = list.length - 1; i >= 0; i--) if (passes(list[i]!)) return i;
  return -1;
};

// what's left of a line for someone who owns these volumes
export function editionPlan(
  line: EditionLine,
  owned: number[],
  // with none owned: the volume their next chapter is in, when known (the
  // same rule as single volumes, useBuyOptions): someone who finished the
  // anime at chapter 100 wants the book with chapter 101, not Book 1
  readingFrom: number | null = null,
) {
  const ownedVolumes = new Set(owned);
  const books: PlannedBook[] = line.books.map((book) => ({
    ...book,
    have: book.volumes.filter((v) => ownedVolumes.has(v)).length,
  }));
  // they own every volume inside it
  const isOwned = (book: PlannedBook) => book.have === book.volumes.length;

  // "out": the books up to the last one the catalog lists. Past that a book
  // is only worked out from the line, and may not be published yet
  const lastListed = lastIndexWhere(books, (book) => book.listed);
  const out = books.slice(0, lastListed + 1);
  const later = books.length - out.length;

  // the furthest book they have all of. A book they own one volume of (a
  // single bought before switching) is still theirs to buy
  const furthestOwned = lastIndexWhere(out, isOwned);
  const upToFurthest = out.slice(0, furthestOwned + 1);
  const pastFurthest = out.slice(furthestOwned + 1);

  const readingOn = owned.length === 0 && readingFrom != null;
  const next =
    pastFurthest.find(
      (book) =>
        !isOwned(book) &&
        (!readingOn || book.volumes.some((v) => v >= readingFrom)),
    ) ?? null;
  // behind the furthest: books they lack, or own only some volumes of
  const gaps = upToFurthest.filter((book) => !isOwned(book));
  const left = out.filter((book) => !isOwned(book));

  // at the last checked prices, for the ones that have one
  const priced = left.filter((book) => book.knownPriceCents != null);
  let pricedCents = 0;
  for (const book of priced) pricedCents += book.knownPriceCents ?? 0;

  return {
    next,
    gaps,
    left,
    ownedBooks: out.filter(isOwned).length,
    outBooks: out.length,
    // the last volume those books hold: Vagabond's 12 VIZBIGs end at 36,
    // and vol. 37 is only sold on its own
    lastVolume: out.at(-1)?.volumes.at(-1) ?? 0,
    // books past the last listed one: to come, or not in the catalog yet
    later,
    pricedCents,
    pricedCount: priced.length,
    caughtUp: out.length > 0 && left.length === 0,
  };
}
export type EditionPlan = ReturnType<typeof editionPlan>;

type RecordedBook = Pick<OwnedBook, "edition" | "volumes">;

// how many of their volumes sit in books that are this line's own: a recorded
// "Deluxe" book holding 4–6 matches a deluxe line with a book holding 4–6. A
// deluxe book never points to an omnibus line of the same size
function volumesInLine(line: EditionLine, recorded: RecordedBook[]) {
  const lineBooks = new Set(line.books.map((book) => book.volumes.join()));
  let volumes = 0;
  for (const book of recorded) {
    const sameKind = book.edition === line.kind;
    if (sameKind && lineBooks.has(book.volumes.join()))
      volumes += book.volumes.length;
  }
  return volumes;
}

// the line they seem to collect, from the books they've recorded: the one
// whose books match theirs, when those cover at least half of what they own.
// The same rule as the server's (server/src/collector/shelfMath.ts
// guessedLine): change both together
export function guessEdition(
  lines: EditionLine[],
  books: RecordedBook[],
  owned: number[],
): string | null {
  if (!lines.length || !owned.length) return null;
  const recorded = books.filter((book) => book.edition !== "single");

  let bestKey: string | null = null;
  let bestVolumes = 0;
  for (const line of lines) {
    const volumes = volumesInLine(line, recorded);
    if (volumes > bestVolumes) {
      bestKey = line.key;
      bestVolumes = volumes;
    }
  }
  const atLeastHalf = bestVolumes * 2 >= owned.length;
  return atLeastHalf ? bestKey : null;
}

// Their recorded deluxe or omnibus books hold at least half of what they
// own: guessEdition's rule, for when the lines themselves aren't to hand
// (offline). One such book among forty singles isn't collecting an edition
export function mostlyInEditionBooks(books: RecordedBook[], owned: number[]) {
  if (!owned.length) return false;
  const mine = new Set(owned);
  const held = new Set(
    books
      .filter((b) => b.edition === "omnibus" || b.edition === "deluxe")
      .flatMap((b) => b.volumes)
      .filter((v) => mine.has(v)),
  );
  return held.size * 2 >= owned.length;
}

// A series with no single volumes in English: the catalog lists its
// volumes under the books that hold them (Vinland Saga's vols 1 and 2 are
// both Kodansha's 2-in-1 book 1). When volumes share ISBNs like that and
// nearly all of those ISBNs are one line's books, that line is how it's
// sold, so it's the one to buy from
export function onlyLineInEnglish(
  lines: EditionLine[],
  listedIsbns: (string | null)[],
): string | null {
  const isbns = listedIsbns.filter((isbn): isbn is string => Boolean(isbn));
  const distinct = new Set(isbns);
  // no two volumes share a book: they're singles
  if (distinct.size < 2 || distinct.size === isbns.length) return null;
  for (const line of lines) {
    const ofLine = new Set(line.books.map((book) => book.isbn13));
    const held = [...distinct].filter((isbn) => ofLine.has(isbn)).length;
    if (held / distinct.size >= 0.8) return line.key;
  }
  return null;
}

// Every volume the catalog lists is inside a book it shares with another:
// there is no single volume of this series to buy
export const soldOnlyInBooks = (listedIsbns: (string | null)[]) => {
  if (listedIsbns.length < 2) return false;
  const shared = new Map<string, number>();
  for (const isbn of listedIsbns) {
    if (!isbn) return false;
    shared.set(isbn, (shared.get(isbn) ?? 0) + 1);
  }
  return [...shared.values()].every((count) => count >= 2);
};

// The line such a series is sold as, when it holds every one of those
// books: no single volume of it is sold in English, and the pickers say so.
// null with a single volume listed, a book missing from the line, or no
// line
export function onlyBooksLine(
  lines: EditionLine[],
  listedIsbns: (string | null)[],
): string | null {
  if (!soldOnlyInBooks(listedIsbns)) return null;
  const key = onlyLineInEnglish(lines, listedIsbns);
  const line = lines.find((l) => l.key === key);
  if (!line) return null;
  const held = new Set(line.books.map((book) => book.isbn13));
  return listedIsbns.every((isbn) => held.has(isbn)) ? line.key : null;
}

// Which edition a shelf entry is drawn as. `chosen`: what they picked (a
// line's key, "singles"), or null. With nothing picked it's guessed: from
// the books they've recorded, or the one line a books-only series is sold
// as. What they picked is kept, "singles" too: someone with Japanese or
// out-of-print singles of a series now sold only as books counts volumes.
// Only a line the series no longer has gives way, to that line. What they
// picked never changes with how many volumes they own (only the guess,
// with nothing picked, goes by their books)
export function editionChoice(
  chosen: string | null | undefined,
  lines: EditionLine[],
  books: RecordedBook[],
  owned: number[],
  listedIsbns: (string | null)[],
) {
  const booksKey = onlyBooksLine(lines, listedIsbns);
  const noSingles = booksKey != null;
  const guessed =
    chosen == null
      ? (guessEdition(lines, books, owned) ??
        onlyLineInEnglish(lines, listedIsbns))
      : null;
  const noSuchChoice =
    chosen != null &&
    chosen !== "singles" &&
    !lines.some((l) => l.key === chosen);
  const key = noSingles && noSuchChoice ? booksKey : (chosen ?? guessed);
  return {
    key: key ?? null,
    // picked for them, not by them
    guessed: chosen == null && key != null,
    // no single volume of it is sold in English: said beside that choice
    noSingles,
    // the shelf is that line's own books (not another line of the series')
    booksOnly: noSingles && key === booksKey,
  };
}

// A line that is only the series' own books over again: every book it
// lists is one the volume list already shows (Vinland Saga's 2-in-1 books
// are its volumes), and any it doesn't list holds volumes sold that way. On
// the series' page those are under Volumes, so it isn't an "other" edition
// there. A series with singles has no such rows, so its lines all stay
export type ListedVolume = {
  volume: number | null;
  isbn13: string | null;
  inBook?: unknown;
};
export function isOwnBooksLine(
  line: Pick<EditionLine, "books">,
  volumes: ListedVolume[],
) {
  const inBooks = volumes.filter((v) => v.inBook);
  const own = new Set(inBooks.map((v) => v.isbn13?.trim()));
  const held = new Set(inBooks.map((v) => v.volume));
  const listed = line.books.filter((book) => book.isbn13);
  return (
    listed.length > 0 &&
    line.books.every((book) =>
      book.isbn13
        ? own.has(book.isbn13.trim())
        : book.volumes.length > 0 && book.volumes.every((v) => held.has(v)),
    )
  );
}

// the lines a series' page shows as other editions: not its own books over
// again, unless the address asks for that line by name (a search for
// "vinland saga 2-in-1", the editions index)
export const otherLines = <
  L extends Pick<EditionLine, "key" | "kind" | "books">,
>(
  lines: L[],
  volumes: ListedVolume[],
  asked: string | null,
) => {
  // (the line a word like "omnibus" lands on counts as asked for: lineFor)
  const wanted = lineFor(lines, asked);
  return lines.filter((l) => l === wanted || !isOwnBooksLine(l, volumes));
};

// ---------- asking for an edition by name ----------

// the words a search uses for an edition, and the line they mean
// every edition the API knows by name (server util/shelf/editionNames.ts,
// the same keys; tests/shelf/askedEdition.test.ts checks none is missing),
// most specific first, each also with "Edition" after it
const ASKED: [RegExp, string][] = [
  [/\bdeluxe(\s+edition)?\b/i, "deluxe"],
  [/\bperfect\s+edition\b/i, "perfect"],
  [/\bcollector'?s\s+edition\b/i, "collectors"],
  [/\bmaster'?s\s+edition\b/i, "masters"],
  [/\bmaster\s+edition\b/i, "master"],
  [/\bfullmetal\s+edition\b/i, "fullmetal"],
  [/\bdefinitive\s+edition\b/i, "definitive"],
  [/\beternal\s+edition\b/i, "eternal"],
  [/\bcomplete\s+(edition|collection)\b/i, "complete"],
  [/\b(\d+(st|nd|rd|th)\s+)?anniversary\s+edition\b/i, "anniversary"],
  [/\bhardcover\s+edition\b/i, "hardcover"],
  [/\bkanzenban(\s+edition)?\b/i, "kanzenban"],
  [/\bblack\s+edition\b/i, "black"],
  [/\bultimate\s+edition\b/i, "ultimate"],
  [/\bcolossal\s+edition\b/i, "colossal"],
  [/\blegendary\s+edition\b/i, "legendary"],
  [/\bgrimoire\s+edition\b/i, "grimoire"],
  // at the end only: "All in One Piece" isn't an all-in-one
  [/\ball\s*-?\s*in\s*-?\s*one(\s+edition)?\s*$/i, "allinone"],
  [/\bvizbig(\s+edition)?\b/i, "vizbig"],
  [/\b4\s*-?\s*in\s*-?\s*1(\s+edition)?\b/i, "4in1"],
  [/\b3\s*-?\s*in\s*-?\s*1(\s+edition)?\b/i, "3in1"],
  [/\b2\s*-?\s*in\s*-?\s*1(\s+edition)?\b/i, "2in1"],
  [/\bomnibus(\s+edition)?\b/i, "omnibus"],
];

// "berserk deluxe" is the series "berserk" and its deluxe line. A search
// that's only the word ("omnibus") is left as typed
export function askedEdition(query: string): {
  series: string;
  edition: string | null;
} {
  // every apostrophe straight: a phone writes "collector’s"
  const asked = query.replace(APOSTROPHES, "'");
  for (const [words, edition] of ASKED) {
    if (!words.test(asked)) continue;
    const series = asked
      .replace(words, " ")
      // "Naruto (3-in-1 Edition), Vol. 1": no empty brackets left
      .replace(/\(\s*\)/g, " ")
      .replace(/\s+,/g, ",")
      .replace(/\s+/g, " ")
      .trim()
      // "Monster: The Perfect Edition": "Monster", no "The" or ":" hanging
      .replace(/[\s,:;–—-]+the$/i, "")
      .replace(/[\s,:;–—-]+$/, "");
    // a name left, not only "the"
    const name = series.replace(/^(the|a|an)$/i, "");
    if (nameKey(name).length >= 2) return { series, edition };
  }
  return { series: query, edition: null };
}

// the line an asked-for edition means: its own, or else one of its kind
// ("omnibus" finds a series' 3-in-1 books)
// (every deluxe edition the API knows: util/shelf/editionNames.ts kind; the
// rest are omnibus. tests/shelf/askedEdition.test.ts keeps them in step)
const KIND_OF: Record<string, EditionLine["kind"]> = {
  deluxe: "deluxe",
  perfect: "deluxe",
  collectors: "deluxe",
  master: "deluxe",
  fullmetal: "deluxe",
  definitive: "deluxe",
  eternal: "deluxe",
  complete: "deluxe",
  anniversary: "deluxe",
  hardcover: "deluxe",
  kanzenban: "deluxe",
  grimoire: "deluxe",
};
export const askedKindOf = (key: string): EditionLine["kind"] =>
  KIND_OF[key] ?? "omnibus";
export function lineFor<L extends Pick<EditionLine, "key" | "kind">>(
  lines: L[],
  asked: string | null,
): L | null {
  if (!asked) return null;
  const itsOwn = lines.find((line) => line.key === asked);
  if (itsOwn) return itsOwn;
  const kind = askedKindOf(asked);
  return lines.find((line) => line.kind === kind) ?? null;
}
