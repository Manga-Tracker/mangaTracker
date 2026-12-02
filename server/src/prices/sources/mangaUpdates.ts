// MangaUpdates: free, no key. A second opinion on chapter counts, because MangaDex
// loses chapters when a series gets officially licensed: it had Solo Leveling at
// 15 of 201. Also says whether a series has finished, where its anime
// leaves off (afterAnime/), and its readers' rating, a backup score
// (prices/scores.ts).
// https://api.mangaupdates.com
import { slugify } from "../stores/match.js";
import { politeFetch } from "../../util/politeFetch.js";

const BASE = "https://api.mangaupdates.com/v1";
const TIMEOUT_MS = 6000;

export type ChapterSource = { latestChapter: number | null; finished: boolean };

type Hit = {
  hit_title?: string;
  record: { series_id: number; title: string; type?: string };
};

const NOT_THE_MANGA = new Set(["Novel", "Doujinshi", "Artbook", "OEL"]);

// its search is fuzzy, so only a hit under one of the series' real names counts.
// No hit is fine; a wrong one would put another series' chapters on this one
export function pickHit(hits: Hit[], names: string[]) {
  const wanted = new Set(names.map(slugify).filter(Boolean));
  return (
    hits.find(
      (hit) =>
        !NOT_THE_MANGA.has(hit.record.type ?? "") &&
        (wanted.has(slugify(hit.record.title)) ||
          wanted.has(slugify(hit.hit_title ?? ""))),
    ) ?? null
  );
}

const ask = async <T>(path: string, body?: unknown) => {
  const res = await politeFetch(`${BASE}${path}`, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
    timeoutMs: TIMEOUT_MS,
  });
  if (!res.ok) throw new Error(`MangaUpdates responded ${res.status}`);
  return (await res.json()) as T;
};

// what a series' own record says, as much of it as the site uses
type SeriesRecord = {
  latest_chapter?: number;
  completed?: boolean;
  url?: string;
  anime?: { start?: string | null; end?: string | null } | null;
  // out of 10, already pulled toward the site's average when few have voted
  bayesian_rating?: number | null;
  rating_votes?: number | null;
  // its cover: one per series, often its latest volume's, about 160px wide
  image?: { url?: { original?: string | null } | null } | null;
  // its blurb, often a publisher's ("From Viz: ...")
  description?: string | null;
};

export type MuRating = {
  // out of 100, like AniList's; null when nobody has rated it
  score: number | null;
  raters: number | null;
};

// MangaUpdates rates out of 10 ("7.84"); ours are out of 100
export function ratingOf(series: SeriesRecord): MuRating {
  const rating = Number(series.bayesian_rating);
  const voted = (series.rating_votes ?? 0) > 0;
  return {
    score:
      voted && Number.isFinite(rating) && rating > 0
        ? Math.round(rating * 10)
        : null,
    raters: series.rating_votes ?? null,
  };
}

// where the series' anime starts and ends, as MangaUpdates wrote it; both
// null when it has no anime or nobody has filled it in
export type AnimeLines = {
  startLine: string | null;
  endLine: string | null;
  lastChapter: number | null;
  completed: boolean;
  sourceUrl: string | null;
};

const animeLinesOf = (series: SeriesRecord): AnimeLines => ({
  startLine: series.anime?.start?.trim() || null,
  endLine: series.anime?.end?.trim() || null,
  lastChapter: series.latest_chapter || null,
  completed: Boolean(series.completed),
  sourceUrl: series.url ?? null,
});

// the series' record under one of its real names; null when MangaUpdates has
// none. Throws when it can't be asked
async function findSeries(names: string[]): Promise<SeriesRecord | null> {
  const { results } = await ask<{ results: Hit[] }>("/series/search", {
    search: names[0],
    perpage: 8,
  });
  const hit = pickHit(results, names);
  if (!hit) return null;
  return ask<SeriesRecord>(`/series/${hit.record.series_id}`);
}

// called with every record this file fetches, so the anime's lines are kept
// (afterAnime/animeSource.ts) without asking MangaUpdates a second time
type AnimeListener = (names: string[], lines: AnimeLines) => void;
let animeListener: AnimeListener | null = null;
export const onAnimeLines = (listener: AnimeListener) => {
  animeListener = listener;
};

export async function getChapterSource(
  names: string[],
): Promise<ChapterSource | null> {
  try {
    const series = await findSeries(names);
    if (!series) return null;
    animeListener?.(names, animeLinesOf(series));
    return {
      latestChapter: series.latest_chapter || null,
      finished: Boolean(series.completed),
    };
  } catch (e) {
    console.error("MangaUpdates lookup failed:", (e as Error).message);
    return null;
  }
}

// a series' rating, found under one of its real names only (pickHit): no
// score when MangaUpdates has no such series. Throws when it can't be asked,
// so an outage isn't saved as "no rating"
export async function getMuRating(names: string[]): Promise<MuRating> {
  const series = await findSeries(names);
  return series ? ratingOf(series) : { score: null, raters: null };
}

// the anime's lines for a series: null when MangaUpdates doesn't know the
// series at all. Throws when it can't be asked, so an outage isn't saved as
// "no anime"
export async function getAnimeLines(
  names: string[],
): Promise<AnimeLines | null> {
  const series = await findSeries(names);
  return series ? animeLinesOf(series) : null;
}

// ---------- a series' cover and blurb (prices/seriesSources.ts) ----------

// MangaBaka gives a series' MangaUpdates address code ("su6blie"): it's the
// series' number written in base 36, so its record is one request away
export const muSeriesIdOf = (code: string) =>
  /^[0-9a-z]+$/i.test(code) ? parseInt(code, 36) : null;

// its blurb as plain text: no "From Viz:" opening, markup, links or notes
export function plainBlurb(text: string | null | undefined) {
  const plain = (text ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/\[\/?[a-z]+(=[^\]]*)?\]/gi, "")
    .replace(/\*\*|__/g, "")
    .replace(/^\s*(from|source:)\s+[^:\n]{1,40}:\s*/i, "")
    .replace(/\s*\((source|from):[^)]*\)/gi, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return plain
    .split(/\n\s*notes?\s*:/i)[0]!
    .trim()
    .slice(0, 1500);
}

export type CoverAndBlurb = {
  coverUrl: string | null;
  description: string | null;
};

// A series' cover and blurb: by its MangaBaka-given code when there is one,
// else under one of its real names (pickHit). Null when MangaUpdates doesn't
// know it. Throws when it can't be asked
export async function getCoverAndBlurb({
  code,
  names,
}: {
  code?: string | null;
  names: string[];
}): Promise<CoverAndBlurb | null> {
  const id = code ? muSeriesIdOf(code) : null;
  // by its code; an old code (a series since merged: 404) is searched for by
  // name instead. MangaUpdates down still throws, so the next source is asked
  const byCode = id
    ? await ask<SeriesRecord>(`/series/${id}`).catch((e: Error) => {
        if (/responded 404/.test(e.message)) return null;
        throw e;
      })
    : null;
  const series = byCode ?? (names.length ? await findSeries(names) : null);
  if (!series) return null;
  return {
    coverUrl: series.image?.url?.original || null,
    description: plainBlurb(series.description) || null,
  };
}
