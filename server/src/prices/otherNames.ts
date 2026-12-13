// A series goes by several names: a shelf may say "Shingeki no Kyojin" where
// the book says "Attack on Titan". AniList lists them (series_info altNames),
// but its list is loose: it gives "Gantz/Osaka" as a name of Gantz and
// "Dragon Ball Z" as one of Dragon Ball, which are other books. A wrong match
// tells someone they own a book they don't, so only the sure names count.
import { prisma } from "../config/prisma.js";
import { withoutEdition } from "../util/shelf/editionNames.js";
import { slugify } from "./stores/match.js";

export type NamedSeries = { id: string; name: string; altNames: string[] };
type Known = { id: string; names: string[] };

// Is this shelf entry this series? Its cover, when it's
// AniList's, carries its series' number ("…/medium/bx30657-….png"). With no
// such cover, what looking up its own name found says. A name two series
// share never joins them, and neither saying is a no
export async function isSeries(
  entry: { name: string; image?: string | null },
  { id: seriesId, names }: Known,
) {
  const cover = /anilist\.co\/.*\/cover\/[a-z]+\/[a-z]*(\d+)[-.]/i.exec(
    entry.image ?? "",
  )?.[1];
  // (a series AniList doesn't have is never one of its covers)
  if (cover) return cover === seriesId;
  const slug = slugify(withoutEdition(entry.name));
  // under the series' own name (the first of them)
  if (slug === names[0]) return true;
  const [row] = await prisma.$queryRaw<{ id: string }[]>`
    SELECT COALESCE(info->>'anilistId',
      'mangabaka:' || (info->>'mangabakaId'), slug) AS id
    FROM series_info
    WHERE slug = ${slug} AND info->>'name' IS NOT NULL
  `;
  return row?.id === seriesId;
}

// shorter than this is an initialism ("AoT", "DBZ"): too many series share them
const SHORTEST = 4;

// is this other name surely the series itself?
//   - the series' name with more after it is often a side story ("Hellsing
//     Cross Fire"), so never
//   - the name cut short before its subtitle is ("Magi" for "Magi: The
//     Labyrinth of Magic"), but cut anywhere else it may be the series this
//     one follows ("Full Metal Panic" for "Full Metal Panic! Sigma")
//   - any other single word is too common: AniList lists the stories inside a
//     book as names too, so "Real" and "Kiss" are each some anthology's
export function isSureName(name: string, other: string) {
  const own = slugify(name);
  const alt = slugify(other);
  if (alt.length < SHORTEST || !own || alt === own) return false;
  if (alt.startsWith(`${own}-`)) return false;
  if (own.startsWith(`${alt}-`)) return slugify(name.split(":")[0]!) === alt;
  return alt.includes("-");
}

// every sure name of every series, and who goes by it
export function nameIndex(series: NamedSeries[]) {
  const own = new Map<string, Set<string>>();
  const other = new Map<string, Set<string>>();
  const byId = new Map<string, string[]>();
  const put = (map: typeof own, slug: string, id: string) =>
    map.set(slug, (map.get(slug) ?? new Set()).add(id));
  for (const s of series) {
    const slug = slugify(s.name);
    if (!slug) continue;
    const sure = s.altNames.filter((n) => isSureName(s.name, n)).map(slugify);
    put(own, slug, s.id);
    for (const alt of sure) put(other, alt, s.id);
    byId.set(s.id, [slug, ...sure]);
  }
  // the one series that goes by this name: its own name first, then another
  // name only it has. Null when none does, or more than one
  const whose = (slug: string) => {
    const ids = own.get(slug) ?? other.get(slug);
    return ids?.size === 1 ? [...ids][0]! : null;
  };
  // the series called this, and its names (as slugs), its own included
  return (name: string): Known | null => {
    const id = whose(slugify(name));
    return id === null
      ? null
      : { id, names: byId.get(id)!.filter((slug) => whose(slug) === id) };
  };
}

const INDEX_MS = 10 * 60 * 1000;
let kept: { at: number; names: Promise<ReturnType<typeof nameIndex>> } | null =
  null;
export const forgetOtherNames = () => {
  kept = null;
};

const readIndex = async () =>
  nameIndex(
    await prisma.$queryRaw<NamedSeries[]>`
      SELECT DISTINCT ON (id) id, info->>'name' AS name,
        COALESCE(info->'altNames', '[]') AS "altNames"
      FROM series_info,
        -- one id for each series, as listKnownSeries has it
        LATERAL (SELECT COALESCE(info->>'anilistId',
          'mangabaka:' || (info->>'mangabakaId'), slug) AS id) ids
      WHERE info IS NOT NULL AND info->>'name' IS NOT NULL
      ORDER BY id, fetched_at DESC
    `,
  );

const indexOf = () => {
  if (!kept || Date.now() - kept.at > INDEX_MS) {
    const now = { at: Date.now(), names: readIndex() };
    kept = now;
    // a failed read is asked again next time, not remembered
    now.names.catch(() => {
      if (kept === now) kept = null;
    });
  }
  return kept;
};

// the series called this and its sure names; null when it isn't one we've
// looked up
export async function otherNamesOf(name: string): Promise<Known | null> {
  const index = indexOf();
  const found = (await index.names)(name);
  if (found) return found;
  // a series first looked up since the index was read (a scan asks about its
  // book's series a moment before it looks on the shelf)
  const isNew = await prisma.seriesInfo.findFirst({
    where: { slug: slugify(name), fetchedAt: { gte: new Date(index.at) } },
    select: { slug: true },
  });
  if (!isNew) return null;
  // read again once, however many asked at the same moment
  if (kept === index) kept = null;
  return (await indexOf().names)(name);
}
