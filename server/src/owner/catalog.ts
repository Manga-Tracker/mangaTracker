// The owner's word on the catalog (owner area, Catalog), laid over what the
// catalogs and background jobs find. Kept in its own tables, which no job
// writes, so an edit stays until the owner changes it.
//   a series' facts (owner_series): description, status, volume count and
//     cover, over its series_info answer (withOwnerFacts)
//   its volumes (owner_volumes): one added, one put in the place of the
//     book with its number, one corrected (title, day, cover) or hidden
//     (withOwnerVolumes, withOwnerDetails)
//   box sets (owner_box_sets) added to its page, and found ones hidden
//     (withOwnerSets)
// A series is keyed by its slug, as series_info is.
// Facts and covers are kept in memory (read on every page and cover), from
// the database at start, after each edit, and each minute: another copy of
// the server sees an edit within the minute
import { prisma } from "../config/prisma.js";
import { slugify } from "../prices/stores/match.js";
import {
  ANILIST_COVER,
  HARDCOVER_COVER,
  MANGADEX_COVER,
  MANGAUPDATES_COVER,
  PRH_COVER,
} from "../prices/coverHosts.js";
import type { CatalogBook, SeriesInfo } from "../prices/types.js";

export const STATUSES = [
  "FINISHED",
  "RELEASING",
  "HIATUS",
  "CANCELLED",
  "NOT_YET_RELEASED",
] as const;

// a cover the owner may choose: an address on one of the image hosts the
// cover routes already fetch from (coverHosts.ts), so an edit can't make
// this server fetch anything else
// Google's only as its own cover image (its other addresses redirect
// anywhere)
const GOOGLE_BOOK_COVER =
  /^https:\/\/books\.google(?:usercontent)?\.com\/books\/(?:publisher\/)?content\?[\w=&%.-]+$/;
export const COVER_HOSTS = [
  ANILIST_COVER,
  MANGAUPDATES_COVER,
  HARDCOVER_COVER,
  PRH_COVER,
  MANGADEX_COVER,
  GOOGLE_BOOK_COVER,
];
export const coverAllowed = (url: string) =>
  url.length <= 300 && COVER_HOSTS.some((host) => host.test(url));

// a store's own page for a box set: https, nothing to run
export function storeLinkOk(url: string) {
  if (url.length > 500) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username && !u.password;
  } catch {
    return false;
  }
}

type Facts = {
  description: string | null;
  status: string | null;
  volumes: number | null;
  coverUrl: string | null;
  hiddenSetUrls: string[];
};
let facts = new Map<string, Facts>();
let covers = new Map<string, string>();

export async function loadCatalog() {
  const [series, volumeCovers] = await Promise.all([
    prisma.ownerSeries.findMany(),
    prisma.ownerVolume.findMany({
      where: { coverUrl: { not: null } },
      select: { isbn13: true, coverUrl: true },
    }),
  ]);
  facts = new Map(series.map((s) => [s.slug, s]));
  covers = new Map(volumeCovers.map((v) => [v.isbn13, v.coverUrl!]));
}

let timer: NodeJS.Timeout | null = null;
export function startCatalog() {
  if (timer) return;
  timer = setInterval(() => {
    loadCatalog().catch((e: Error) =>
      console.error("owner catalog:", e.message),
    );
  }, 60_000);
  timer.unref();
}

// a series' answer with the owner's facts over it
export function withOwnerFacts<T extends SeriesInfo | null>(info: T): T {
  if (!info) return info;
  const set = facts.get(slugify(info.name));
  if (!set) return info;
  return {
    ...info,
    ...(set.description !== null && { description: set.description }),
    ...(set.status !== null && { status: set.status }),
    ...(set.volumes !== null && { volumes: set.volumes }),
    ...(set.coverUrl !== null && { coverUrl: set.coverUrl }),
  };
}

// the cover the owner chose for a book, if any (the cover route asks first)
export const ownerCover = (isbn13: string) => covers.get(isbn13.trim()) ?? null;

export const ownerVolumesOf = (slug: string) =>
  prisma.ownerVolume.findMany({ where: { seriesSlug: slug } });
type OwnerVolumeRow = Awaited<ReturnType<typeof ownerVolumesOf>>[number];

// The list with the owner's volumes in it: a hidden book goes; a book with
// a number takes the place of the list's book of that number, or joins
// the list; the list stays in order
export function withOwnerVolumes(
  volumes: CatalogBook[],
  rows: OwnerVolumeRow[],
): CatalogBook[] {
  if (!rows.length) return volumes;
  const hidden = new Set(rows.filter((r) => r.hidden).map((r) => r.isbn13));
  const placed = rows.filter((r) => !r.hidden && r.volume !== null);
  const placedIsbns = new Set(placed.map((r) => r.isbn13));
  const placedNumbers = new Set(placed.map((r) => r.volume));
  const kept = volumes.filter(
    (v) =>
      !hidden.has(v.isbn13.trim()) &&
      !placedIsbns.has(v.isbn13.trim()) &&
      !(v.volume !== null && placedNumbers.has(v.volume)),
  );
  const like = volumes[0];
  const added: CatalogBook[] = placed.map((r) => {
    const had = volumes.find((v) => v.isbn13.trim() === r.isbn13);
    return {
      isbn13: r.isbn13,
      title: r.title ?? had?.title ?? `Vol. ${r.volume}`,
      authors: had?.authors ?? like?.authors ?? null,
      publisher: had?.publisher ?? like?.publisher ?? null,
      year: r.published ? Number(r.published.slice(0, 4)) : (had?.year ?? null),
      volume: r.volume,
      coverUrl: `/api/prices/cover/${r.isbn13}`,
      ...(r.published && { published: r.published }),
    };
  });
  return [...kept, ...added].sort(
    (a, b) => (a.volume ?? Infinity) - (b.volume ?? Infinity),
  );
}

// the owner's title and day for a book, over whatever the list has (after
// the saved days are filled in, so the owner's day is the one shown)
export function withOwnerDetails<
  T extends { isbn13: string; title: string; published?: string | null },
>(volumes: T[], rows: OwnerVolumeRow[]): T[] {
  if (!rows.length) return volumes;
  const by = new Map(rows.map((r) => [r.isbn13, r]));
  return volumes.map((v) => {
    const row = by.get(v.isbn13.trim());
    if (!row) return v;
    return {
      ...v,
      ...(row.title && { title: row.title }),
      ...(row.published && { published: row.published }),
    };
  });
}

export type ShownSet = {
  store: string;
  priceCents: number;
  format: string;
  condition: string;
  url: string | null;
  affiliate: boolean;
  shippingCents?: number | null;
  // added by the owner (the owner area marks it; the page shows it as any)
  owner?: true;
};

// the page's box sets: the found ones the owner didn't hide, with the
// owner's among them by price. The owner's are US prices: a Canadian page
// shows only Canada's (never a mix)
export async function withOwnerSets(
  slug: string,
  found: ShownSet[],
  country: "us" | "ca" = "us",
) {
  const hidden = new Set(facts.get(slug)?.hiddenSetUrls ?? []);
  const added =
    country === "us"
      ? await prisma.ownerBoxSet
          .findMany({ where: { seriesSlug: slug } })
          .catch(() => [])
      : [];
  const paid = (s: ShownSet) => s.priceCents + (s.shippingCents ?? 0);
  return [
    ...added.map((s): ShownSet => ({
      store: s.store,
      priceCents: s.priceCents,
      format: "set",
      condition: "new",
      url: s.url,
      affiliate: false,
      owner: true,
    })),
    ...found.filter((s) => !s.url || !hidden.has(s.url)),
  ].sort((a, b) => paid(a) - paid(b));
}
