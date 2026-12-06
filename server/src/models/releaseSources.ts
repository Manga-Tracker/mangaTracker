// release_sources and the trusted books the release fill finds
// (prices/releaseFill.ts): where each series' books are found beyond the
// catalogs, and what was found, saved as trusted books (trusted_books) under
// the fill's own sources only (releaseRecords.ts FOUND_SOURCES).
import { prisma } from "../config/prisma.js";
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
  // what PRH's back cover said each edition book holds, by ISBN ([]: none)
  blurbHolds: Record<string, number[]>;
  checkedAt: Date;
};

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
    name: row.name,
    prhCodes: row.prhCodes,
    annId: row.annId,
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

// Saves what was found of one series as trusted books. A book a collector's
// list or readers already vouch for is left as it is (theirs is trusted
// more). A book the fill saved before and no source lists now goes, but only
// when the sources it came from answered in full (`answered`): one that was
// down, or found nothing it could ask, says nothing about it. Returns how
// many were saved
export async function saveFoundBooks(
  series: { name: string; seriesKey: string },
  books: FoundBook[],
  answered: Answered,
): Promise<number> {
  const isbns = books.map((book) => book.isbn13);
  const theirs = await prisma.trustedBook.findMany({
    where: { isbn13: { in: isbns }, source: { notIn: FOUND_SOURCES } },
    select: { isbn13: true },
  });
  const vouched = new Set(theirs.map((row) => row.isbn13.trim()));
  let saved = 0;
  for (const book of books) {
    if (vouched.has(book.isbn13)) continue;
    const data = {
      source: book.source,
      trust: book.trust,
      series: series.name,
      seriesKey: series.seriesKey,
      kind: book.kind,
      volume: book.kind === "single" ? book.number : null,
      holds: book.holds,
      title: book.title,
      publisher: book.publisher,
      published: book.published,
    };
    await prisma.trustedBook.upsert({
      where: { isbn13: book.isbn13 },
      create: { isbn13: book.isbn13, ...data },
      update: data,
    });
    saved++;
  }
  const gone = goneSources(answered);
  if (gone.length)
    await prisma.trustedBook.deleteMany({
      where: {
        seriesKey: series.seriesKey,
        source: { in: gone },
        isbn13: { notIn: isbns },
      },
    });
  return saved;
}
