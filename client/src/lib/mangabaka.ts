// MangaBaka from the reader's own browser or phone: its limits (30 searches
// a minute) count per reader, as AniList's did. Its answers are turned into
// AniList's shapes, so the matching in lib/anilist.ts reads both the same.
// Its covers are other sites' and never taken (its licence; the server's
// prices/sources/mangabaka.ts says more): covers come from lib/anilist.ts
// listCovers. The genre weights follow the server's mangabaka.ts
// https://mangabaka.org/developers/api
const BASE = "https://api.mangabaka.org";

type Title = { language: string; traits: string[]; title: string };

export type BakaHit = {
  id: number;
  type: string;
  state?: string;
  titles: Title[];
  content_rating?: string | null;
  popularity?: { global?: { current?: number | null } } | null;
  published?: { start_date?: string | null } | null;
  tags?:
    | { name: string; is_genre: boolean; is_spoiler: boolean; weight: string }[]
    | null;
  source?: {
    anilist?: { id?: number | null } | null;
    my_anime_list?: { id?: number | null } | null;
  } | null;
};

// MangaBaka can't be asked right now (its "slow down", or no answer): the
// caller asks AniList instead
export class MangaBakaBusy extends Error {
  constructor() {
    super("MangaBaka couldn't be asked");
  }
}

// a "slow down" stops every search for as long as it asks (10s when it
// doesn't say), so the fallback takes over instead of asking again
let pausedUntil = 0;
// for the tests
export const forgetMangaBakaPause = () => {
  pausedUntil = 0;
};

async function ask<T>(path: string, signal?: AbortSignal): Promise<T> {
  if (Date.now() < pausedUntil) throw new MangaBakaBusy();
  const response = await fetch(`${BASE}${path}`, {
    headers: { Accept: "application/json" },
    signal,
  }).catch((e: unknown) => {
    if (signal?.aborted) throw e;
    throw new MangaBakaBusy();
  });
  if (response.status === 429) {
    const seconds = Number(response.headers.get("Retry-After"));
    pausedUntil = Date.now() + (seconds > 0 ? seconds : 10) * 1000;
  }
  if (!response.ok) throw new MangaBakaBusy();
  return (await response.json()) as T;
}

// A name's matches with their genres (schema=full), closest first;
// `popular`: the most read first
export async function searchMangaBaka(
  search: string,
  {
    limit = 10,
    popular = false,
    signal,
  }: { limit?: number; popular?: boolean; signal?: AbortSignal } = {},
): Promise<BakaHit[]> {
  const asked = new URLSearchParams({
    q: search,
    limit: String(Math.min(limit, 50)),
    schema: "full",
  });
  if (popular) asked.set("sort_by", "popularity_asc");
  const { data } = await ask<{ data?: BakaHit[] }>(
    `/v2/series/search?${asked}`,
    signal,
  );
  return (data ?? []).filter((hit) => (hit.state ?? "active") === "active");
}

// one series by its AniList id; null when MangaBaka doesn't know it
export async function mangaBakaByAniList(
  id: number,
  signal?: AbortSignal,
): Promise<BakaHit | null> {
  const { data } = await ask<{ data?: { series?: BakaHit[] } }>(
    `/v1/source/anilist/${id}`,
    signal,
  );
  return data?.series?.[0] ?? null;
}

// ---------- as AniList's shapes ----------

const COMIC_TYPES = new Set(["manga", "manhwa", "manhua", "oel"]);
export const isComic = (hit: BakaHit) => COMIC_TYPES.has(hit.type);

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

// "FAIRY TAIL" as "Fairy Tail": another of its names in normal capitals
// first. As the server's mangabaka.ts plainCapitals
const plainName = (name: string) =>
  name
    .replace(/\s*×\s*/g, " x ")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
function plainCapitals(name: string, titles: Title[]) {
  if (/\p{Ll}/u.test(name) || !/\p{L}{3}/u.test(name)) return name;
  const written = titles.find(
    (t) =>
      inLatinLetters(t) &&
      /\p{Ll}/u.test(t.title) &&
      plainName(t.title) === plainName(name),
  );
  if (written) return written.title;
  return name
    .replace(/\s*×\s*/g, " x ")
    .toLowerCase()
    .replace(
      /(^|[\s\-:(/"“])(\p{L})/gu,
      (_, before: string, letter: string) => before + letter.toUpperCase(),
    )
    .replace(/ X /g, " x ");
}

// its titles as AniList's: English, in English letters, in its own script
export const titlesOf = (hit: BakaHit) => {
  const english = officialIn(hit.titles, "en");
  const romaji = nativeIn(hit.titles, true);
  return {
    english: english ? plainCapitals(english, hit.titles) : null,
    romaji: romaji ? plainCapitals(romaji, hit.titles) : null,
    native: nativeIn(hit.titles, false),
  };
};

// its other names in English letters, "×" written "x" as readers type it
export const otherNamesOf = (hit: BakaHit) => [
  ...new Set(
    hit.titles
      .filter(inLatinLetters)
      .flatMap((t) =>
        t.title.includes("×")
          ? [t.title, t.title.replace(/\s*×\s*/g, " x ")]
          : [t.title],
      ),
  ),
];

// AniList counts readers (more is more read); MangaBaka ranks (1 is the
// most read): turned round so "more popular" compares the same way
export const readersOf = (hit: BakaHit) => {
  const rank = hit.popularity?.global?.current;
  return rank && rank > 0 ? Math.round(10_000_000 / rank) : 0;
};

// adult as AniList means it: pornographic only. MangaBaka calls nudity
// "erotica", and Vagabond and Berserk are that; they're never hidden
export const isAdult = (hit: BakaHit) => hit.content_rating === "pornographic";

export const yearOf = (hit: BakaHit) => {
  const year = Number(hit.published?.start_date?.slice(0, 4));
  return year > 0 ? year : null;
};

// AniList's format: what lib/anilist.ts and the add form read
export const formatOf = (hit: BakaHit) =>
  hit.type === "novel" ? "NOVEL" : isComic(hit) ? "MANGA" : null;

// its genres (the ones it gives weight; all of them when none has any) and
// tags, as AniList's, for lib/hitGenre.ts
const RANK: Record<string, number> = { defining: 95, core: 85 };
const rankOf = (weight: string) => RANK[weight] ?? 50;
export function genresAndTags(hit: BakaHit) {
  const all = hit.tags ?? [];
  const genres = all.filter((t) => t.is_genre && !t.is_spoiler);
  const weighty = genres.filter((t) => rankOf(t.weight) > 50);
  return {
    genres: (weighty.length ? weighty : genres).map((t) => t.name),
    tags: all.slice(0, 60).map((t) => ({
      name: t.name,
      rank: rankOf(t.weight),
      isMediaSpoiler: t.is_spoiler,
    })),
  };
}

export const aniListIdOf = (hit: BakaHit) => hit.source?.anilist?.id ?? null;
export const malIdOf = (hit: BakaHit) => hit.source?.my_anime_list?.id ?? null;
