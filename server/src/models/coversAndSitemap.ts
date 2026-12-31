// Edition covers that were looked up, and what the sitemap lists. Part of
// the price queries (priceQueries.ts lists the parts).
import { isHardcoverCover } from "../prices/coverHosts.js";
import { prisma } from "../config/prisma.js";
import { ON_ITS_OWN_PAGE_FOR_MS } from "./priceAge.js";
import { goneSql } from "./priceTables.js";

const DAY_MS = 24 * 60 * 60 * 1000;
// When Open Library is asked again about an edition it had no cover for.
// One with no cover at all comes first: it shows a drawn stand-in. One
// showing Google Books' cover (often small, 300px wide) waits longer
export const NO_COVER_RECHECK_MS = 20 * DAY_MS;
export const LOW_RES_RECHECK_MS = 30 * DAY_MS;

// known edition covers; a "has none" answer counts for NO_COVER_RECHECK_MS,
// or for LOW_RES_RECHECK_MS while Google's cover stands in
export const getCoverIds = (isbns: string[]) =>
  prisma.editionCover.findMany({
    where: {
      isbn13: { in: isbns },
      OR: [
        { coverId: { not: null } },
        {
          fallbackUrl: null,
          checkedAt: { gt: new Date(Date.now() - NO_COVER_RECHECK_MS) },
        },
        {
          fallbackUrl: { not: null },
          checkedAt: { gt: new Date(Date.now() - LOW_RES_RECHECK_MS) },
        },
      ],
    },
    // (fallbackUrl: the cover Google Books has when Open Library has none)
    select: { isbn13: true, coverId: true, fallbackUrl: true },
  });

// Is this an edition we know has no cover? Its row says Open Library has
// none, and Google Books (the cover route's second place to look,
// sources/covers.ts fallbackCover) hasn't given one either. A book not out
// yet is often on Google only: asking about Open Library alone hid Wistoria
// vol. 14's cover on its own page while Upcoming Releases showed it
export const hasNoCover = (
  row: { coverId: number | null; fallbackUrl: string | null } | undefined,
) => Boolean(row) && row!.coverId === null && !row!.fallbackUrl;

// of these editions, the ones looked for and found to have no cover at
// all (neither Open Library's nor a fallback). One never looked for isn't
// in it: nothing is known of it yet. `butHardcover`: a Hardcover picture
// counts as none (its readers' uploads; the publisher check reads "no
// cover" as a wrong edition, as it did before Hardcover)
export async function coverlessOf(
  isbns: string[],
  { butHardcover = false } = {},
) {
  if (!isbns.length) return new Set<string>();
  const rows = await prisma.editionCover.findMany({
    where: { isbn13: { in: isbns } },
    select: { isbn13: true, coverId: true, fallbackUrl: true },
  });
  return new Set(
    rows
      .map((row) =>
        butHardcover && isHardcoverCover(row.fallbackUrl)
          ? { ...row, fallbackUrl: null }
          : row,
      )
      .filter(hasNoCover)
      .map((row) => row.isbn13.trim()),
  );
}

export async function saveCoverIds(found: [string, number | null][]) {
  const checkedAt = new Date();
  await prisma.$transaction(
    found.map(([isbn13, coverId]) =>
      prisma.editionCover.upsert({
        where: { isbn13 },
        create: { isbn13, coverId, checkedAt },
        update: { coverId, checkedAt },
      }),
    ),
  );
}

// everything worth a search engine's time: each volume we know, and each
// series once (several searched names can lead to the same AniList entry)
export async function getSitemapEntries(now = Date.now()) {
  // the age a price stops showing on its volume's page (priceAge.ts): one
  // whose newest price is older shows an empty table, which Google files
  // under "crawled, not indexed"
  const pricedSince = new Date(now - ON_ITS_OWN_PAGE_FOR_MS);
  const [volumes, series] = await Promise.all([
    prisma.$queryRaw<{ isbn13: string; title: string; updated: Date }[]>`
      -- only volumes with prices to show: one without any is near enough the
      -- same page as every other, so search engines' visits go to the pages
      -- worth finding. Only known manga volumes get priced, so no made-up
      -- ISBN gets in. Dated by the newest look that found prices, and only
      -- while that's young enough for the page to still show them
      SELECT b.isbn13, b.title, GREATEST(b.updated_at, priced.at) AS updated
      FROM books b
      JOIN (
        SELECT sc.isbn13, MAX(sc.checked_at) AS at
        FROM price_source_checks sc
        WHERE EXISTS (
          SELECT 1 FROM price_samples ps
          WHERE ps.isbn13 = sc.isbn13 AND ps.source = sc.source
            AND ps.fetched_at = sc.checked_at
            AND NOT ${goneSql(now)}
        )
        GROUP BY sc.isbn13
      ) priced USING (isbn13)
      WHERE priced.at > ${pricedSince}
      ORDER BY b.isbn13
    `,
    prisma.$queryRaw<{ name: string; fetchedAt: Date }[]>`
      SELECT DISTINCT ON (series) info->>'name' AS name,
             fetched_at AS "fetchedAt"
      FROM series_info,
        -- one id for each series: its AniList id, else its MangaBaka one
        -- (as listKnownSeries), so series without an AniList id stay apart
        LATERAL (SELECT COALESCE(info->>'anilistId',
          'mangabaka:' || (info->>'mangabakaId'), slug) AS series) ids
      WHERE info IS NOT NULL AND info->>'name' IS NOT NULL
      ORDER BY series, fetched_at DESC
    `,
  ]);
  return { volumes, series };
}

// every volume we've stored, for matching shelf manga to their series
export async function getBookTitles() {
  const rows = await prisma.book.findMany({
    select: { isbn13: true, title: true },
  });
  return rows.map((r) => ({ isbn13: r.isbn13.trim(), title: r.title }));
}
