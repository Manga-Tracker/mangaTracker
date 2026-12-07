// release_sources and the trusted books the release fill finds
// (prices/releaseFill.ts): where each series' books are found beyond the
// catalogs, and what was found, saved as trusted books (trusted_books) under
// the fill's own sources only (releaseRecords.ts FOUND_SOURCES).
import { prisma } from "../config/prisma.js";
import { trustedSeriesKey } from "../prices/trustedBooks.js";
import { saveVolumeDay } from "./volumeDays.js";
import { Prisma } from "../../generated/prisma/client.js";
import {
  ANN_SOURCE,
  BOTH_SOURCE,
  FOUND_SOURCES,
  PRH_SOURCE,
  type FoundBook,
} from "../prices/releaseRecords.js";

// which sources answered in full this time
export type Answered = { prh: boolean; ann: boolean };

// the found rows whose sources all answered: the only ones a missing book
// may be taken as gone from ("prh+ann" needs both)
export const goneSources = (answered: Answered) => [
  ...(answered.prh ? [PRH_SOURCE] : []),
  ...(answered.ann ? [ANN_SOURCE] : []),
  ...(answered.prh && answered.ann ? [BOTH_SOURCE] : []),
];

export type ReleaseSourceRow = {
  seriesKey: string;
  name: string;
  prhCodes: string[];
  annId: number | null;
  // when ANN was last searched for it
  annSearchedAt: Date | null;
  // each book whose PRH page was read, by ISBN, and the volumes it says it
  // collects ([]: none, or no edition book)
  blurbHolds: Record<string, number[]>;
  checkedAt: Date;
};

// the series' ANN entry, once the release fill matched one (0 or none: not
// matched)
export async function annIdOf(seriesKey: string): Promise<number | null> {
  const row = await prisma.releaseSource.findUnique({
    where: { seriesKey },
    select: { annId: true },
  });
  return row?.annId || null;
}

export async function releaseSourceOf(
  seriesKey: string,
): Promise<ReleaseSourceRow | null> {
  const row = await prisma.releaseSource.findUnique({ where: { seriesKey } });
  return row && { ...row, blurbHolds: holdsMap(row.blurbHolds) };
}

// when each series was last looked at, by its key
export async function releaseCheckedAt(): Promise<Map<string, Date>> {
  const rows = await prisma.releaseSource.findMany({
    select: { seriesKey: true, checkedAt: true },
  });
  return new Map(rows.map((row) => [row.seriesKey, row.checkedAt]));
}

export const saveReleaseSource = (
  row: Omit<ReleaseSourceRow, "checkedAt">,
  checkedAt = new Date(),
) => {
  const data = {
    name: row.name.slice(0, 200),
    prhCodes: row.prhCodes,
    annId: row.annId,
    annSearchedAt: row.annSearchedAt,
    blurbHolds: row.blurbHolds as Prisma.InputJsonValue,
    checkedAt,
  };
  return prisma.releaseSource.upsert({
    where: { seriesKey: row.seriesKey },
    create: { seriesKey: row.seriesKey, ...data },
    update: data,
  });
};

// a saved JSON map read back: only ISBNs with lists of whole numbers
function holdsMap(json: unknown): Record<string, number[]> {
  if (!json || typeof json !== "object" || Array.isArray(json)) return {};
  const map: Record<string, number[]> = {};
  for (const [isbn, holds] of Object.entries(json))
    if (Array.isArray(holds) && holds.every(Number.isInteger))
      map[isbn] = holds as number[];
  return map;
}

// what a source says of a book beyond what it is: only what it says, so a
// week it says less never erases what an earlier one did
function detailsOf(book: FoundBook) {
  return {
    ...(book.pages ? { pages: book.pages } : {}),
    ...(book.listCents ? { listCents: book.listCents } : {}),
    ...(book.description ? { description: book.description } : {}),
    // (an address too long for its column is none)
    ...(book.coverUrl && book.coverUrl.length <= 300
      ? { coverUrl: book.coverUrl }
      : {}),
  };
}

// a series' key fits the key columns (trusted_books, release_sources:
// 200). One that doesn't is left out of the fill and the calendar: its rows
// couldn't be saved, and a cut key would match nothing
export const seriesKeyFits = (name: string) =>
  trustedSeriesKey(name).length <= 200;

// a found book as a trusted row, its words cut to their columns' sizes (a
// row that can't be saved would stop its series' look every run)
function rowOf(series: { name: string; seriesKey: string }, book: FoundBook) {
  return {
    source: book.source,
    trust: book.trust,
    series: series.name.slice(0, 200),
    // (never cut: every page finds the series' books by its whole key;
    // a series whose key doesn't fit is never looked at, seriesKeyFits)
    seriesKey: series.seriesKey,
    kind: book.kind,
    volume: book.kind === "single" ? book.number : null,
    holds: book.holds,
    title: book.title.slice(0, 300),
    publisher: book.publisher?.slice(0, 120) ?? null,
    published: book.published?.slice(0, 10) ?? null,
  };
}

// Saves what was found of one series as trusted books. A book a collector's
// list or readers already vouch for is left as it is (theirs is trusted
// more). What the fill saved before is kept as it was:
//   - a book now found by fewer sources than before, unless both answered
//     in full (one down or half answering says nothing against it)
//   - a book a list was swapped to (isbn_swaps): readers' books moved with
//     that swap and can't move back, so the fill never lowers or removes it
// A book the fill saved before and no source lists now goes, but only when
// the sources it came from answered in full (`answered`). Returns how many
// were saved
export async function saveFoundBooks(
  series: { name: string; seriesKey: string },
  books: FoundBook[],
  answered: Answered,
): Promise<number> {
  // one transaction: a series' page or line rebuilt meanwhile reads all of
  // this save or none of it, never half
  return prisma.$transaction(
    async (db) => {
      const isbns = books.map((book) => book.isbn13);
      const [rows, ourRows] = await Promise.all([
        db.trustedBook.findMany({
          where: { isbn13: { in: isbns } },
          select: { isbn13: true, source: true, trust: true },
        }),
        db.trustedBook.findMany({
          where: { seriesKey: series.seriesKey, source: { in: FOUND_SOURCES } },
          select: { isbn13: true },
        }),
      ]);
      const swappedTo = new Set(
        (
          await db.isbnSwap.findMany({
            where: {
              toIsbn: { in: [...isbns, ...ourRows.map((row) => row.isbn13)] },
            },
            select: { toIsbn: true },
          })
        ).map((row) => row.toIsbn.trim()),
      );
      const before = new Map(rows.map((row) => [row.isbn13.trim(), row]));
      const bothAnswered = answered.prh && answered.ann;
      let saved = 0;
      for (const book of books) {
        const had = before.get(book.isbn13);
        if (had && !FOUND_SOURCES.includes(had.source)) continue;
        const details = detailsOf(book);
        if (
          had &&
          had.trust > book.trust &&
          (!bothAnswered || swappedTo.has(book.isbn13))
        ) {
          // kept as it was, with what PRH says of it now
          if (Object.keys(details).length)
            await db.trustedBook.update({
              where: { isbn13: book.isbn13 },
              data: details,
            });
          continue;
        }
        const data = { ...details, ...rowOf(series, book) };
        await db.trustedBook.upsert({
          where: { isbn13: book.isbn13 },
          create: { isbn13: book.isbn13, ...data },
          update: data,
        });
        saved++;
      }
      const gone = goneSources(answered);
      if (gone.length)
        await db.trustedBook.deleteMany({
          where: {
            seriesKey: series.seriesKey,
            source: { in: gone },
            isbn13: { notIn: [...isbns, ...swappedTo] },
          },
        });
      return saved;
    },
    { maxWait: 10_000, timeout: 60_000 },
  );
}

// a series' look marked done at `at` without changing what it found (a
// look that failed: `at` set so it's due again in a day)
export const markReleaseChecked = (seriesKey: string, name: string, at: Date) =>
  prisma.releaseSource.upsert({
    where: { seriesKey },
    create: { seriesKey, name: name.slice(0, 200), checkedAt: at },
    update: { checkedAt: at },
  });

// the series on readers' shelves, by their trusted key (looked at first)
export async function shelfSeriesKeys(): Promise<Set<string>> {
  const rows = await prisma.manga.findMany({
    where: { userId: { not: null }, lightNovel: false },
    select: { name: true },
    distinct: ["name"],
  });
  return new Set(rows.map((row) => trustedSeriesKey(row.name)));
}

// ---------- PRH's manga publishers and their coming books ----------

// The calendar's coming books of one series (releaseCalendar.ts): a new one
// is saved as the fill's; one saved before keeps what it is (its kind,
// volumes, source and trust: the weekly fill knows more) and takes only
// PRH's day and details; a collector's or readers' is left alone
export async function saveComingBooks(
  series: { name: string; seriesKey: string },
  books: FoundBook[],
): Promise<number> {
  const rows = await prisma.trustedBook.findMany({
    where: { isbn13: { in: books.map((book) => book.isbn13) } },
    select: { isbn13: true, source: true },
  });
  const before = new Map(rows.map((row) => [row.isbn13.trim(), row.source]));
  let saved = 0;
  for (const book of books) {
    const source = before.get(book.isbn13);
    if (source && !FOUND_SOURCES.includes(source)) continue;
    // PRH's day on the row (the saved list takes it from there: listDay),
    // and where PRH's days are kept too (volume_days, ranked as PRH's even
    // on a row ANN alone vouches for; the day fill counts it as asked)
    if (book.published) await saveVolumeDay(book.isbn13, "prh", book.published);
    const details = {
      ...detailsOf(book),
      ...(book.published ? { published: book.published } : {}),
    };
    if (source) {
      if (Object.keys(details).length)
        await prisma.trustedBook.update({
          where: { isbn13: book.isbn13 },
          data: details,
        });
    } else
      await prisma.trustedBook.create({
        data: {
          ...rowOf(series, book),
          ...details,
          isbn13: book.isbn13,
        },
      });
    saved++;
  }
  return saved;
}

// the manga publishers PRH's books came from, noted (or seen again)
export async function notePrhImprints(
  imprints: { code: string; name: string }[],
) {
  // (a code longer than PRH's own, cut, would be another code: left out)
  const once = new Map(
    imprints
      .filter((one) => one.code.length <= 10)
      .map((one) => [one.code, one.name]),
  );
  for (const [code, name] of once)
    await prisma.prhImprint.upsert({
      where: { code },
      create: { code, name: name.slice(0, 120) },
      update: { name: name.slice(0, 120), seenAt: new Date() },
    });
}

// the publishers whose coming books weren't asked for since `before`
export const imprintsDue = (before: Date) =>
  prisma.prhImprint.findMany({
    where: { OR: [{ askedAt: null }, { askedAt: { lt: before } }] },
    orderBy: { code: "asc" },
  });

export const markImprintAsked = (code: string, at = new Date()) =>
  prisma.prhImprint.update({ where: { code }, data: { askedAt: at } });

// coming books of series we don't know yet, kept to look at
export async function noteUnknownReleases(
  books: {
    isbn13: string;
    title: string;
    imprint: string;
    published: string | null;
  }[],
) {
  for (const book of books)
    await prisma.unknownRelease.upsert({
      where: { isbn13: book.isbn13 },
      create: book,
      update: { title: book.title, published: book.published },
    });
}
