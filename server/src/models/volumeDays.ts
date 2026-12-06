// volume_days: a book's release day as one more source has it, one row a
// source (prices/volumeDays.ts says which and why). Part of the price
// queries, beside volume_details.
import { prisma } from "../config/prisma.js";
import { Prisma } from "../../generated/prisma/client.js";
import { VOLUMES_KEY_VERSION } from "../prices/volumesKey.js";
// (a day only ANN gives, often a month, still has PRH and Open Library asked)
import { ANN_SOURCE } from "../prices/sources/ann.js";

export type DaySource = "prh" | "openlibrary";

// each source's day for many books at once, by ISBN; only days, never the
// "had none" rows
export async function savedSourceDays(isbns: string[]) {
  const days: Record<DaySource, Map<string, string>> = {
    prh: new Map(),
    openlibrary: new Map(),
  };
  if (!isbns.length) return days;
  const rows = await prisma.volumeDay.findMany({
    where: { isbn13: { in: isbns }, published: { not: null } },
    select: { isbn13: true, source: true, published: true },
  });
  for (const row of rows)
    if (row.published && (row.source === "prh" || row.source === "openlibrary"))
      days[row.source].set(row.isbn13.trim(), row.published);
  return days;
}

// what a source said of a book; null: it had none, and is asked again
// after a while (dayFill's queues)
export const saveVolumeDay = (
  isbn13: string,
  source: DaySource,
  published: string | null,
) =>
  prisma.volumeDay.upsert({
    where: { isbn13_source: { isbn13, source } },
    create: { isbn13, source, published },
    // (asked again with nothing to say: the day it gave before stays)
    update: { ...(published ? { published } : {}), askedAt: new Date() },
  });

// the saved lists whose books get days: each series' own list, and its
// omnibus and deluxe lines (a book of one, its ISBN where it has one)
const singlesKeys = `${VOLUMES_KEY_VERSION}%:final`;
const editionsKeys = `${VOLUMES_KEY_VERSION}%:editions`;
// a JSON value as an array to read, or none (a line saved without books)
const anArray = (json: Prisma.Sql) =>
  Prisma.sql`CASE WHEN jsonb_typeof(${json}) = 'array' THEN ${json} ELSE '[]'::jsonb END`;

// Books on the saved series lists that PRH hasn't been asked about (or had
// nothing for, before `askAgainBefore`; or gave a day still to come, before
// `comingAgainBefore`: publishers move them), and no collector's list
// dates: the pages people opened first. Asked whatever Google says, as
// PRH's day comes first (prices/volumeDetails.ts dayOf)
export async function booksForPenguin(
  limit: number,
  askAgainBefore: Date,
  comingAgainBefore: Date = askAgainBefore,
  today: string = new Date().toISOString().slice(0, 10),
) {
  const rows = await prisma.$queryRaw<{ isbn13: string }[]>`
    WITH listed AS (
      SELECT trim(v->>'isbn13') AS isbn13
      FROM series_volumes sv, jsonb_array_elements(sv.volumes) v
      WHERE sv.key LIKE ${singlesKeys}
      UNION
      SELECT trim(b->>'isbn13')
      FROM series_volumes sv,
        jsonb_array_elements(${anArray(Prisma.sql`sv.volumes`)}) line,
        jsonb_array_elements(${anArray(Prisma.sql`line->'books'`)}) b
      WHERE sv.key LIKE ${editionsKeys}
    )
    SELECT l.isbn13
    FROM listed l
    LEFT JOIN books b ON b.isbn13 = l.isbn13
    WHERE l.isbn13 ~ '^97[89][0-9]{10}$'
      AND NOT EXISTS (
        SELECT 1 FROM trusted_books t
        WHERE t.isbn13 = l.isbn13 AND t.published IS NOT NULL
          AND t.source <> ${ANN_SOURCE}
      )
      AND NOT EXISTS (
        SELECT 1 FROM volume_days d
        WHERE d.isbn13 = l.isbn13 AND d.source = 'prh'
          AND (
            (d.published IS NULL AND d.asked_at > ${askAgainBefore})
            OR (d.published IS NOT NULL
              AND (d.published <= ${today}
                OR d.asked_at > ${comingAgainBefore}))
          )
      )
    ORDER BY b.opened_at DESC NULLS LAST, l.isbn13
    LIMIT ${limit}
  `;
  return rows.map((r) => r.isbn13);
}

// Books on the saved series lists with no day from any better source: no
// collector's list, no PRH, no Google. Only once PRH has been asked about
// them (`penguinOn`: when it can be asked at all), so its exact day isn't
// beaten to it by a month
export async function booksForOpenLibrary(
  limit: number,
  askAgainBefore: Date,
  penguinOn: boolean,
) {
  const rows = await prisma.$queryRaw<{ isbn13: string }[]>`
    WITH listed AS (
      SELECT trim(v->>'isbn13') AS isbn13
      FROM series_volumes sv, jsonb_array_elements(sv.volumes) v
      WHERE sv.key LIKE ${singlesKeys}
      UNION
      SELECT trim(b->>'isbn13')
      FROM series_volumes sv,
        jsonb_array_elements(${anArray(Prisma.sql`sv.volumes`)}) line,
        jsonb_array_elements(${anArray(Prisma.sql`line->'books'`)}) b
      WHERE sv.key LIKE ${editionsKeys}
    )
    SELECT l.isbn13
    FROM listed l
    LEFT JOIN books b ON b.isbn13 = l.isbn13
    WHERE l.isbn13 ~ '^97[89][0-9]{10}$'
      AND NOT EXISTS (
        SELECT 1 FROM trusted_books t
        WHERE t.isbn13 = l.isbn13 AND t.published IS NOT NULL
          AND t.source <> ${ANN_SOURCE}
      )
      AND NOT EXISTS (
        SELECT 1 FROM volume_details g
        WHERE g.isbn13 = l.isbn13 AND g.published IS NOT NULL
      )
      AND NOT EXISTS (
        SELECT 1 FROM volume_days p
        WHERE p.isbn13 = l.isbn13 AND p.source = 'prh'
          AND p.published IS NOT NULL
      )
      AND (
        ${!penguinOn}
        OR EXISTS (
          SELECT 1 FROM volume_days p
          WHERE p.isbn13 = l.isbn13 AND p.source = 'prh'
        )
      )
      AND NOT EXISTS (
        SELECT 1 FROM volume_days d
        WHERE d.isbn13 = l.isbn13 AND d.source = 'openlibrary'
          AND (d.published IS NOT NULL OR d.asked_at > ${askAgainBefore})
      )
    ORDER BY b.opened_at DESC NULLS LAST, l.isbn13
    LIMIT ${limit}
  `;
  return rows.map((r) => r.isbn13);
}
