// MangaBaka: free, no key, for apps earning under $150 a month (above that,
// its pay-what-you-want commercial licence). Series facts: names, genres,
// status, authors, volume count, popularity, rating, whether it has an anime,
// and its AniList id. Credit is required (Acknowledgements page).
// https://mangabaka.org/developers/api
//
// Its covers and blurbs are other sites' ("Third-Party Data"), which its
// licence doesn't let a paid app use, so neither is taken from here:
// ../seriesSources.ts finds them elsewhere
//
// Limits, per server address: searches 30 a minute, everything else 180
import { nameKey } from "../searchText.js";
import { pickGenre, type Tag } from "../../util/shelf/pickGenre.js";
import { politeFetch } from "../../util/politeFetch.js";
import { inBackground } from "../callLog.js";
import type { AnimeState, SeriesInfo } from "../types.js";

const BASE = "https://api.mangabaka.org";
const TIMEOUT_MS = 8000;
const HEADERS = {
  Accept: "application/json",
  "User-Agent": "MangaTracker/1.0 (https://mangatracker.xyz)",
};

type Title = { language: string; traits: string[]; title: string };

// a series as its search lists it: enough to pick the one meant
export type BakaHit = {
  id: number;
  type: string;
  titles: Title[];
  popularity?: { global?: { current?: number | null } } | null;
  state?: string;
  // "safe", "suggestive", "erotica", "pornographic"
  content_rating?: string | null;
};

// adult as AniList means it: pornographic only (client lib/mangabaka.ts
// isAdult). Vagabond is "erotica" to MangaBaka
export const isAdultHit = (hit: BakaHit) =>
  hit.content_rating === "pornographic";

// the full record (schema=full), as much of it as we use
export type BakaSeries = BakaHit & {
  // when it began ("1998-09-03")
  published?: { start_date?: string | null } | null;
  status: string | null;
  rating: number | null;
  final_volume: number | string | null;
  original_language: string | null;
  authors: string[] | null;
  artists: string[] | null;
  canonical_url: string;
  anime?: { exists?: boolean | null } | null;
  tags?:
    | { name: string; is_genre: boolean; is_spoiler: boolean; weight: string }[]
    | null;
  // the same series on other sites
  source?: {
    anilist?: { id?: number | null } | null;
    manga_updates?: { id?: string | null } | null;
  } | null;
};

// ---------- staying inside its limits ----------

// a "slow down" stops every call for as long as it asks (10s when it
// doesn't say); callers fall back to AniList meanwhile
const PAUSE_MS = 10_000;
let pausedUntil = 0;

// searches are the scarce ones: 30 a minute for everyone. The background
// jobs take at most 10, and someone typing in the search box at most 10, so
// a series page someone opened is never the one turned away
const SEARCHES_PER_MINUTE = 25;
const BACKGROUND_SEARCHES = 10;
const TYPING_SEARCHES = 10;
type Kind = "page" | "background" | "typing";
let searches: { at: number; kind: Kind }[] = [];
function mayDoSearch(typing: boolean, now = Date.now()) {
  searches = searches.filter((s) => now - s.at < 60_000);
  const kind: Kind = typing ? "typing" : inBackground() ? "background" : "page";
  const share = {
    page: Infinity,
    background: BACKGROUND_SEARCHES,
    typing: TYPING_SEARCHES,
  }[kind];
  if (searches.length >= SEARCHES_PER_MINUTE) return false;
  if (searches.filter((s) => s.kind === kind).length >= share) return false;
  searches.push({ at: now, kind });
  return true;
}
// for the tests
export const forgetMangaBakaCalls = () => {
  searches = [];
  pausedUntil = 0;
};

async function ask<T>(path: string): Promise<T> {
  if (Date.now() < pausedUntil)
    throw new Error("MangaBaka responded 429 (waiting before asking again)");
  const res = await politeFetch(`${BASE}${path}`, {
    headers: HEADERS,
    timeoutMs: TIMEOUT_MS,
  });
  if (res.status === 429) {
    const seconds = Number(res.headers.get("Retry-After"));
    pausedUntil = Date.now() + (seconds > 0 ? seconds * 1000 : PAUSE_MS);
    await res.body?.cancel().catch(() => {});
  }
  if (!res.ok) throw new Error(`MangaBaka responded ${res.status}`);
  return (await res.json()) as T;
}

// ---------- reading its answers ----------

// what each of our kinds is called there. A one-shot is a manga there too
const COMIC_TYPES = new Set(["manga", "manhwa", "manhua", "oel"]);
const isKind = (hit: BakaHit, novel: boolean) =>
  novel ? hit.type === "novel" : COMIC_TYPES.has(hit.type);

// It writes "×" where readers type "x" (HUNTER×HUNTER, SPY×FAMILY)
const withX = (title: string) => title.replace(/\s*×\s*/g, " x ");
// two titles are one when their keys are (searchText.ts nameKey), as
// anilist.ts pickNamed's second try compares them
const sameName = nameKey;

const officialIn = (titles: Title[], language: string) =>
  titles.find((t) => t.language === language && t.traits.includes("official"))
    ?.title ?? null;
const nativeIn = (titles: Title[], latin: boolean) =>
  titles.find(
    (t) =>
      t.traits.includes("native") && t.language.endsWith("-Latn") === latin,
  )?.title ?? null;
const inLatinLetters = (t: Title) =>
  t.language === "en" || t.language.endsWith("-Latn");

// "FAIRY TAIL" as "Fairy Tail": it keeps a cover's capitals, AniList and
// the rest of the site don't. Another of its names in normal capitals first
function plainCapitals(name: string, titles: Title[]) {
  if (/\p{Ll}/u.test(name) || !/\p{L}{3}/u.test(name)) return name;
  const written = titles.find(
    (t) =>
      inLatinLetters(t) &&
      /\p{Ll}/u.test(t.title) &&
      sameName(t.title) === sameName(name),
  );
  if (written) return written.title;
  return (
    withX(name)
      .toLowerCase()
      .replace(
        /(^|[\s\-:(/"“])(\p{L})/gu,
        (_, before: string, letter: string) => before + letter.toUpperCase(),
      )
      // the "x" in Hunter x Hunter stays small
      .replace(/ X /g, " x ")
  );
}

// Its name: the one searched for, when that's one of its English names (the
// name a reader or a catalog already knows it by: "The First Train at Dawn",
// not its newer "Blue Box Briefing"); else its official English name; else
// its name in English letters ("Sousou no Frieren")
export function englishName(titles: Title[], search?: string) {
  const searched =
    search &&
    titles.find(
      (t) => inLatinLetters(t) && sameName(t.title) === sameName(search),
    )?.title;
  const name = searched || officialIn(titles, "en") || nativeIn(titles, true);
  return name ? plainCapitals(name, titles) : null;
}

const withXOrNull = (title: string | null) => (title ? withX(title) : null);

// the shape anilist.ts pickNamed reads, so both sources pick the same way:
// "readers" from its popularity rank (1 is the most read)
export const asPickable = <H extends BakaHit>(hit: H) => {
  const rank = hit.popularity?.global?.current;
  return {
    hit,
    title: {
      english: withXOrNull(officialIn(hit.titles, "en")),
      romaji: withXOrNull(nativeIn(hit.titles, true)),
    },
    synonyms: hit.titles.filter(inLatinLetters).map((t) => withX(t.title)),
    popularity: rank && rank > 0 ? Math.round(10_000_000 / rank) : 0,
  };
};

// its status, in AniList's words, which the rest of the site reads
const STATUS: Record<string, string> = {
  releasing: "RELEASING",
  completed: "FINISHED",
  hiatus: "HIATUS",
  cancelled: "CANCELLED",
  upcoming: "NOT_YET_RELEASED",
};

// the country it's from, from its first language
const ORIGIN: Record<string, string> = {
  ja: "JP",
  ko: "KR",
  zh: "CN",
  "zh-hk": "HK",
  "zh-tw": "TW",
};

// its tags' weights, as AniList's tag ranks (0-100) for pickGenre
const RANK: Record<string, number> = { defining: 95, core: 85 };
const rankOf = (weight: string) => RANK[weight] ?? 50;

// genres it gives real weight; all of them when none has any
function genresOf(series: BakaSeries) {
  const genres = (series.tags ?? []).filter((t) => t.is_genre && !t.is_spoiler);
  const weighty = genres.filter((t) => rankOf(t.weight) > 50);
  return (weighty.length ? weighty : genres).map((t) => t.name);
}

// who wrote and drew it, in English letters, as anilist.ts creatorsOf
const creatorsOf = (series: BakaSeries) =>
  [
    ...new Set(
      [...(series.authors ?? []), ...(series.artists ?? [])]
        .map((n) => n.trim())
        .filter((n) => n && /^[\p{Script=Latin}\s.'’-]+$/u.test(n)),
    ),
  ].slice(0, 3);

// the volume count only once it's final: a running series' count goes stale
const ENDED = new Set(["completed", "cancelled"]);
function volumesOf(series: BakaSeries) {
  const count = Number(series.final_volume);
  return series.status && ENDED.has(series.status) && count > 0 ? count : null;
}

// It says whether there's an anime, not whether it's airing: an anime it
// knows of is taken as ended, unless what was saved knows better
function animeOf(series: BakaSeries, before?: AnimeState): AnimeState {
  if (!series.anime?.exists) return { state: "none", episodes: null };
  if (before && before.state !== "none") return before;
  return { state: "ended", episodes: null };
}

// Its answer as a SeriesInfo, without a cover or blurb (see the top).
// `before`: what was saved, for its anime state
// `search` is the name it was found by
export function toInfo(
  series: BakaSeries,
  before?: SeriesInfo | null,
  search?: string,
): SeriesInfo {
  // what was saved is only this series' when it's the same entry
  const same =
    before?.mangabakaId === series.id ||
    (before?.anilistId != null &&
      before.anilistId === series.source?.anilist?.id);
  const kept = same ? before : null;
  const genres = genresOf(series);
  const tags: Tag[] = (series.tags ?? []).map((t) => ({
    name: t.name,
    rank: rankOf(t.weight),
    isMediaSpoiler: t.is_spoiler,
  }));
  const name =
    englishName(series.titles, search) ?? series.titles[0]?.title ?? "";
  return {
    source: "mangabaka",
    mangabakaId: series.id,
    anilistId: series.source?.anilist?.id ?? null,
    // for its cover and blurb from MangaUpdates (seriesSources.ts)
    mangaUpdatesId: series.source?.manga_updates?.id ?? null,
    name,
    score: series.rating == null ? null : Math.round(series.rating),
    // AniList's, when it was saved: MangaBaka's global rank is on another
    // scale, and "loved" series and the series index go by AniList's
    popularityRank: kept?.popularityRank ?? null,
    genres,
    genre: pickGenre(genres, tags),
    // never its own (see the top): seriesSources.ts finds them
    description: "",
    coverUrl: null,
    siteUrl: series.canonical_url,
    status: series.status ? (STATUS[series.status] ?? null) : null,
    volumes: volumesOf(series),
    nativeName: nativeIn(series.titles, false),
    origin: ORIGIN[series.original_language?.toLowerCase() ?? ""] ?? null,
    authors: creatorsOf(series),
    anime: animeOf(series, kept?.anime),
    // other names in English letters, as AniList's: Detective Conan is
    // Case Closed in the US
    altNames: [
      ...new Set(
        series.titles
          .filter(inLatinLetters)
          .map((t) => t.title)
          .filter((n) => n !== name && /^[\x20-\x7e’]+$/.test(n)),
      ),
    ],
  };
}

// ---------- asking ----------

// A name's matches, closest first (`popular`: the most read first). Throws
// when searches are used up this minute, so the caller falls back
export async function searchMangaBakaAll(
  search: string,
  // `typing`: the search box's, held to its own share (mayDoSearch)
  { limit = 10, popular = false, typing = false } = {},
): Promise<BakaSeries[]> {
  if (!mayDoSearch(typing))
    throw new Error("MangaBaka searches are used up this minute");
  const asked = new URLSearchParams({ q: search, limit: String(limit) });
  if (popular) asked.set("sort_by", "popularity_asc");
  const answer = await ask<{ data: BakaSeries[] }>(
    `/v2/series/search?${asked}`,
  );
  return answer.data.filter((hit) => (hit.state ?? "active") === "active");
}

// up to ten of a name's matches of the kind wanted (manga or novel)
export const searchMangaBaka = async (search: string, novel: boolean) =>
  (await searchMangaBakaAll(search)).filter((hit) => isKind(hit, novel));

// what a search list shows of a match. `name`: its official English name
// only, as the price search lists (our readers are in the US); null when it
// has none
export const hitFacts = (hit: BakaSeries) => {
  const english = officialIn(hit.titles, "en");
  const year = Number(hit.published?.start_date?.slice(0, 4));
  return {
    name: english ? plainCapitals(english, hit.titles) : null,
    novel: hit.type === "novel",
    comic: COMIC_TYPES.has(hit.type),
    anilistId: hit.source?.anilist?.id ?? null,
    year: year > 0 ? year : null,
    score: hit.rating == null ? null : Math.round(hit.rating),
    volumes: volumesOf(hit),
    status: hit.status ? (STATUS[hit.status] ?? null) : null,
  };
};

// one series' full record
export async function mangaBakaSeries(id: number) {
  const answer = await ask<{ data: BakaSeries }>(
    `/v2/series/${id}?schema=full`,
  );
  return answer.data;
}
