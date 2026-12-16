// AniList: free, no key. Series score, popularity rank, genres and blurb,
// plus what's trending this season. Same numbers manga.london shows.
// https://docs.anilist.co (rate limit 30-90 requests a minute)
//
// A series' facts come from AniList first, MangaBaka (mangabaka.ts) when
// AniList has none or can't be asked; covers from Hardcover first. The order
// of every source is in ../seriesSources.ts
//
// Caches, from slowest to fastest to change:
//   series_info table  a week per series (getSeriesInfo)
//   memory             an hour per typed search, 6h for trending, the
//                      server's life for Japanese -> English names
import { inCrawlerVisit } from "../crawlerVisit.js";
import { warn } from "../../util/warn.js";
import {
  interleaved,
  mergedAnswers,
  nameKey,
  onceEach,
  searchBase,
  searchText,
  searchForms,
} from "../searchText.js";
import { pickGenre, type Tag } from "../../util/shelf/pickGenre.js";
import { prisma } from "../../config/prisma.js";
import { seriesOf, slugify } from "../stores/match.js";
import { Prisma } from "../../../generated/prisma/client.js";
import type { AnimeState, SeriesHit, SeriesInfo } from "../types.js";
import type { MalListing } from "../../util/shelf/malEntry.js";
import { baseName, isNovelName, novelName } from "../lightNovel.js";
import { volumesKey } from "../volumesKey.js";
import { isAniListBanner } from "../coverHosts.js";
import { firstKitsuBanner } from "./kitsu.js";
import { bannerMode } from "../animeBanners.js";
import priceQueries from "../../models/priceQueries.js";
import { inBackground } from "../callLog.js";
import { knownSeriesHits } from "../seriesNames.js";
import { withShownScore } from "../scores.js";
import {
  aniListAlone,
  firstFacts,
  firstFound,
  withCoverAndBlurb,
  withListCovers,
  sameSeries,
} from "../seriesSources.js";
import {
  asPickable,
  hitFacts,
  isAdultHit,
  searchMangaBakaAll,
  mangaBakaSeries,
  searchMangaBaka,
  toInfo as mangaBakaInfo,
} from "./mangabaka.js";

export { slugify };
import { withOwnerFacts } from "../../owner/catalog.js";

const URL = "https://graphql.anilist.co";
const SERIES_FRESH_MS = 7 * 24 * 60 * 60 * 1000;
// MangaBaka's answer stands in for AniList's (down, busy, or without the
// series): kept a day, so AniList is asked again soon
const MANGABAKA_FRESH_MS = 24 * 60 * 60 * 1000;
const TRENDING_FRESH_MS = 6 * 60 * 60 * 1000;
const SEARCH_FRESH_MS = 60 * 60 * 1000;

// the bits of AniList's Media type we ask for
// another work a series is tied to: we read its anime adaptations
type Relation = {
  relationType: string;
  node: {
    id?: number;
    type: string;
    status: string | null;
    episodes: number | null;
    // for the After the anime page's banner: the newest show's picture
    format?: string | null;
    // how many AniList readers track it: the best-known season has the most
    popularity?: number | null;
    bannerImage?: string | null;
  };
};

type Media = {
  id: number;
  siteUrl: string;
  status: string | null;
  volumes: number | null;
  averageScore: number | null;
  genres: string[] | null;
  // its tags, how strongly each fits (0-100): "Historical" is one
  tags?: Tag[] | null;
  synonyms: string[] | null;
  // how many AniList readers list it
  popularity?: number | null;
  // where it's from: "JP", "KR", "CN", "TW"
  countryOfOrigin?: string | null;
  title: {
    english: string | null;
    romaji: string | null;
    native?: string | null;
  };
  coverImage: { large: string | null; medium?: string | null } | null;
  description: string | null;
  rankings: { rank: number; type: string; allTime: boolean }[] | null;
  startDate?: { year: number | null } | null;
  // what it was adapted into, and from
  relations?: { edges: Relation[] } | null;
  staff?: {
    edges: { role: string; node: { name: { full: string | null } } }[];
  };
};

// AniList answering 429 means slow down: every lookup waits out its
// Retry-After (a minute when it doesn't say) instead of asking again at once,
// which only keeps the block going. Callers already cope with a failed lookup
const ANILIST_PAUSE_MS = 60_000;
let anilistPausedUntil = 0;

// AniList's allowance is shared by visitors and the background jobs (anime
// answers, series lists, sweeps). The jobs take at most this many calls a
// minute, so what's left is always a visitor's: right after a restart they
// all start at once, and a visitor's search was the one turned away
const BACKGROUND_PER_MINUTE = 20;
const backgroundCalls: number[] = [];
function backgroundMayAsk(now = Date.now()) {
  while (backgroundCalls.length && now - backgroundCalls[0]! >= 60_000)
    backgroundCalls.shift();
  if (backgroundCalls.length >= BACKGROUND_PER_MINUTE) return false;
  backgroundCalls.push(now);
  return true;
}

// a failure that's only AniList's "slow down" (the 429 that starts a pause,
// or a call the pause turns away) or the background's share being used:
// said once when the pause begins (query), never again for every call
export const isAniListWait = (e: unknown) =>
  /responded 429|kept for visitors/.test((e as Error)?.message ?? "");

async function query<T>(gql: string, variables?: Record<string, unknown>) {
  if (Date.now() < anilistPausedUntil)
    throw new Error("AniList responded 429 (waiting before asking again)");
  if (inBackground() && !backgroundMayAsk())
    throw new Error("AniList calls are kept for visitors this minute");
  const res = await fetch(URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query: gql, variables }),
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 429) {
    const retryAfter = Number(res.headers.get("Retry-After"));
    const waitMs = retryAfter > 0 ? retryAfter * 1000 : ANILIST_PAUSE_MS;
    anilistPausedUntil = Date.now() + waitMs;
    // one line for the whole pause, not one for every call it turns away
    warn(
      `AniList asked us to slow down: pausing its calls for ${Math.round(waitMs / 1000)}s`,
    );
    await res.body?.cancel().catch(() => {});
  }
  if (!res.ok) throw new Error(`AniList responded ${res.status}`);
  const { data, errors } = (await res.json()) as {
    data: T;
    errors?: { message: string }[];
  };
  if (errors?.length) throw new Error(`AniList: ${errors[0]!.message}`);
  return data;
}

const BY_MAL_ID_QUERY = `
  query ($ids: [Int]) {
    Page(perPage: 50) {
      media(idMal_in: $ids, type: MANGA) {
        idMal genres tags { name rank isMediaSpoiler } format status chapters volumes
        title { english romaji }
        coverImage { large }
      }
    }
  }
`;

// up to 50 series by their MyAnimeList ids, for importing a list. One retry, as
// a burst of imports can hit AniList's rate limit. Failing is fine: they keep
// the title from their list and go without a cover
export async function getListingsByMalIds(ids: number[]) {
  const listings = new Map<number, MalListing>();
  if (!ids.length) return listings;
  for (const pause of [0, 2000]) {
    try {
      if (pause) await new Promise((done) => setTimeout(done, pause));
      const { Page } = await query<{
        Page: {
          media: (Media & {
            idMal: number | null;
            format: string | null;
            chapters: number | null;
            volumes: number | null;
          })[];
        };
      }>(BY_MAL_ID_QUERY, { ids });
      for (const m of Page.media) {
        if (m.idMal == null) continue;
        listings.set(m.idMal, {
          name: m.title.english ?? m.title.romaji ?? "",
          // the romaji title only: what a MyAnimeList list calls it. Not the
          // synonyms, which are loose ("Naruto" is one of The Seventh
          // Hokage's, "8" one of another series'), so an import would skip a
          // series as "already on your shelf" because a different one said so
          altNames: [m.title.romaji ?? ""].filter(Boolean),
          cover: m.coverImage?.large ?? null,
          genre: pickGenre(m.genres ?? [], m.tags ?? []) || null,
          lightNovel: m.format === "NOVEL",
          // AniList counts the chapters once a series has finished, and that
          // count is its last chapter: asked in the same request, so a fresh
          // import knows who's caught up before its first release check
          latestChapter:
            m.status === "FINISHED" && m.chapters ? m.chapters : null,
          // and its volumes, once it's finished: a count that won't grow
          totalVolumes: m.status === "FINISHED" && m.volumes ? m.volumes : null,
        });
      }
      return listings;
    } catch (e) {
      console.error("AniList by MAL id failed:", (e as Error).message);
    }
  }
  return listings;
}

const MAL_IDS_QUERY = `
  query ($ids: [Int]) {
    Page(perPage: 50) {
      media(id_in: $ids, type: MANGA) { id idMal meanScore averageScore }
    }
  }
`;

// each of these series' MyAnimeList id and its scores now, by AniList id
// (up to 50), in one request: what the background scores are built from
// (collector/scoreFiller.ts). Throws when AniList can't answer
export async function getMalIdsAndMeans(anilistIds: number[]) {
  const { Page } = await query<{
    Page: {
      media: {
        id: number;
        idMal: number | null;
        meanScore: number | null;
        averageScore: number | null;
      }[];
    };
  }>(MAL_IDS_QUERY, { ids: anilistIds });
  return new Map(
    Page.media.map((m) => [
      m.id,
      {
        malId: m.idMal,
        meanScore: m.meanScore,
        averageScore: m.averageScore,
      },
    ]),
  );
}

// the HTML escapes AniList uses in plain-text descriptions
const ENTITIES: Record<string, string> = {
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#039;": "'",
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
  "&mdash;": "—",
  "&ndash;": "–",
  "&hellip;": "…",
  "&rsquo;": "’",
  "&lsquo;": "‘",
  "&rdquo;": "”",
  "&ldquo;": "“",
  "&amp;": "&", // last, so "&amp;lt;" becomes "&lt;" and not "<"
};
const decodeEntities = (text: string) =>
  Object.entries(ENTITIES).reduce(
    (out, [entity, char]) => out.replaceAll(entity, char),
    text,
  );

// the story only: AniList adds notes after it ("Note:\n- Winner of the
// Tsugimanga 2024 Award", "Notes: includes one extra chapter"), which read as
// junk in a search result or under a series' name
export const storyOnly = (text: string) =>
  text.split(/\n\s*notes?\s*:/i)[0]!.trim();

// rows saved before storyOnly: tidied as they're read
const tidy = (info: SeriesInfo): SeriesInfo =>
  info.description
    ? { ...info, description: storyOnly(decodeEntities(info.description)) }
    : info;

// AniList descriptions carry <br> and <i> tags and source notes
const plainText = (html: string | null) =>
  decodeEntities(
    (html ?? "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""),
  )
    .replace(/\(Source:[^)]*\)/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 1500);

// A name's top five, manga or light novels (lightNovel.ts), for pickNamed to
// choose from. AniList's first guess is often not the series meant: for
// "86—EIGHTY-SIX" it's the spin-off 86—EIGHTY-SIX Alter, and for
// "Overgeared" a dropped 24-chapter version with that as another name
const SERIES_QUERY = `
  query ($search: String, $formats: [MediaFormat]) {
    Page(perPage: 5) {
      media(search: $search, type: MANGA, format_in: $formats, sort: SEARCH_MATCH) {
        id siteUrl status volumes averageScore genres synonyms popularity
        tags { name rank isMediaSpoiler }
        countryOfOrigin
        relations { edges { relationType node { id type status episodes format popularity bannerImage } } }
        title { english romaji native }
        coverImage { large }
        description(asHtml: false)
        rankings { rank type allTime }
        staff(sort: RELEVANCE, perPage: 8) { edges { role node { name { full } } } }
      }
    }
  }
`;
// two names are one when their letters are: case and punctuation don't count
const sameName = (a: string) => a.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
// a name's words with one space between, for telling where a word ends,
// accents off and every apostrophe the same
const sameWords = (a: string) =>
  searchBase(a)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

// Which of AniList's guesses a name means, in this order:
//   1. one whose own title is exactly the name ("Overgeared")
//   2. one that has the name as another name of its
//   3. one whose title starts with the name: "Demon Slayer" is "Demon
//      Slayer: Kimetsu no Yaiba"
//   4. AniList's first guess
// Where several fit, AniList's order stands unless another is far more
// read: "Fairy Tail" is Mashima's (57,000 readers), not the unknown comic
// AniList puts first (39). Two that are both well read are real twins, and
// there AniList's own first stays: WIND BREAKER, the manga with the anime,
// ahead of the Korean Wind Breaker, which only has twice its readers
const FAR_MORE_READ = 3;
export function pickNamed<
  M extends Pick<Media, "title" | "synonyms" | "popularity">,
>(
  search: string,
  media: M[],
  // false: one of its names must be the name searched. MangaBaka's search
  // is loose, so its first hit for "ORV Light Novel" was another series
  firstWhenNoneNamed = true,
): M | null {
  // exactly the name (case and punctuation aside) first; then by the key
  // (searchText.ts nameKey: accents, long vowels, "&", "×" and a leading
  // "The" don't count), so "Boxer" stays "Boxer" when there's one, not the
  // better-read "The Boxer". Never by an empty key (only punctuation)
  const isExactly = (name: string | null) =>
    Boolean(name) && sameName(name!) === sameName(search);
  const key = nameKey(search);
  const isKeyed = (name: string | null) =>
    Boolean(name && key) && nameKey(name!) === key;
  const titledBy = (is: (name: string | null) => boolean) =>
    media.filter((m) => is(m.title.english) || is(m.title.romaji));
  const isName = (name: string | null) => isExactly(name) || isKeyed(name);
  const readers = (m: M) => m.popularity ?? 0;
  // AniList's first of them, or the most read when that's far more read
  const meant = (found: M[]) => {
    const first = found[0];
    if (!first) return null;
    const mostRead = found.reduce((a, b) => (readers(b) > readers(a) ? b : a));
    return readers(mostRead) >= readers(first) * FAR_MORE_READ &&
      readers(mostRead) > readers(first)
      ? mostRead
      : first;
  };

  const exactly = titledBy(isExactly);
  if (exactly.length) return meant(exactly);
  const titled = titledBy(isKeyed);
  if (titled.length) return meant(titled);
  const alsoCalled = media.filter((m) => (m.synonyms ?? []).some(isName));
  if (alsoCalled.length) return meant(alsoCalled);
  // the name, then more words: never the start of a longer word ("Blue" is
  // not "Bluelock")
  const startsWithIt = (title: string | null) =>
    Boolean(title) &&
    new RegExp(`^${sameWords(search)}[^\\p{L}\\p{N}]`, "iu").test(
      sameWords(title!),
    );
  const startsWith = media.filter(
    (m) => startsWithIt(m.title.english) || startsWithIt(m.title.romaji),
  );
  if (startsWith.length) return meant(startsWith);
  return firstWhenNoneNamed ? (media[0] ?? null) : null;
}

// who wrote and drew it, in English letters ("Eiichiro Oda"): AniList's staff
// in the story and art roles, never assistants, translators or letterers
const CREATOR_ROLE =
  /^(story( & art)?|art|original (story|creator)|illustration)$/i;
export const creatorsOf = (m: Pick<Media, "staff">) =>
  [
    ...new Set(
      (m.staff?.edges ?? [])
        .filter((e) => CREATOR_ROLE.test(e.role.trim()))
        .map((e) => e.node.name.full?.trim() ?? "")
        .filter((n) => n && /^[\p{Script=Latin}\s.'’-]+$/u.test(n)),
    ),
  ].slice(0, 3);

// A series' anime, from what AniList ties to it: one still airing says so
// even beside finished seasons; undefined when the relations weren't asked
// for. A cancelled anime isn't one
export function animeOf(relations: Media["relations"]): AnimeState | undefined {
  if (!relations) return undefined;
  const animes = relations.edges
    .filter((edge) => edge.relationType === "ADAPTATION")
    .map((edge) => edge.node)
    .filter((node) => node.type === "ANIME" && node.status !== "CANCELLED");
  const withStatus = (status: string) =>
    animes.find((anime) => anime.status === status);
  // AniList's own; askAniList puts Kitsu's in its place when Kitsu has one
  const banner = bannerOf(animes) ?? null;
  const state = (
    state: AnimeState["state"],
    episodes: number | null = null,
  ): AnimeState => ({ state, episodes, banner, bannerRule: BANNER_RULE });
  const airing = withStatus("RELEASING");
  if (airing) return state("airing", airing.episodes ?? null);
  if (withStatus("FINISHED")) return state("ended");
  if (withStatus("NOT_YET_RELEASED")) return state("upcoming");
  return { state: "none", episodes: null };
}

// shows that are a series' seasons, not a film or a special
// Which of a series' shows a banner is taken from, best first: its TV
// seasons, then its web series and shorts (often a side story: Chainsaw
// Biyori beside Chainsaw Man), then films and specials. Within each, the
// best-known one: the most tracked, usually the first season, whose art
// readers know and which can't spoil a later arc
const BANNER_FORMATS = [["TV"], ["ONA", "TV_SHORT"]];
const formatRank = (anime: Relation["node"]) => {
  const rank = BANNER_FORMATS.findIndex((formats) =>
    formats.includes(anime.format ?? ""),
  );
  return rank === -1 ? BANNER_FORMATS.length : rank;
};

// Bumped when the way a banner is picked changes, so saved ones are picked
// again, a few a minute (lacksBanner)
export const BANNER_RULE = 4;

// The banner for the After the anime page, from AniList: the first show
// in that order that has one. Only an address on AniList's banner host, so
// the image route will fetch it
function bannerOf(animes: Relation["node"][]): string | undefined {
  const withBanner = watchable(animes).filter((anime) =>
    isAniListBanner(anime.bannerImage),
  );
  return withBanner[0]?.bannerImage ?? undefined;
}

// a series' shows that are out, in the order a banner is looked for
function watchable(animes: Relation["node"][]) {
  return animes
    .filter((anime) => anime.status !== "NOT_YET_RELEASED")
    .sort(
      (a, b) =>
        formatRank(a) - formatRank(b) ||
        (b.popularity ?? 0) - (a.popularity ?? 0),
    );
}

// The AniList ids of a series' shows, in the order a banner is looked for,
// for asking Kitsu when AniList has none
export function bannerShowIds(relations: Media["relations"]): number[] {
  const animes = (relations?.edges ?? [])
    .filter((edge) => edge.relationType === "ADAPTATION")
    .map((edge) => edge.node)
    .filter((node) => node.type === "ANIME" && node.status !== "CANCELLED");
  return watchable(animes)
    .map((anime) => anime.id)
    .filter((id): id is number => typeof id === "number");
}

// AniList's facts, with the shows to ask Kitsu about for a better banner
// (fillBannerAfterwards): Kitsu is asked once the answer is sent, never
// while a page waits
function withBannerShows(info: SeriesInfo, found: Media): SeriesInfo {
  if (!info.anime || info.anime.state === "none") return info;
  const showIds = bannerShowIds(found.relations);
  return { ...info, anime: { ...info.anime, showIds } };
}

const toInfo = (m: Media): SeriesInfo => ({
  anilistId: m.id,
  name: (m.title.english || m.title.romaji) ?? "",
  score: m.averageScore ?? null,
  popularityRank:
    m.rankings?.find((r) => r.type === "POPULAR" && r.allTime)?.rank ?? null,
  genres: m.genres ?? [],
  genre: pickGenre(m.genres ?? [], m.tags ?? []),
  description: storyOnly(plainText(m.description)),
  coverUrl: m.coverImage?.large ?? null,
  siteUrl: m.siteUrl,
  status: m.status,
  volumes: m.volumes ?? null,
  // saved with the rest; rows from before it was asked for get it on a later
  // visit, a few a minute (see mayAskForNative)
  nativeName: m.title.native ?? null,
  // where it's from, for calling a Korean comic a manhwa and a Chinese one
  // a manhua. Always set (null when AniList doesn't say), so a row without
  // it is one saved before it was asked for, and is asked for again
  origin: m.countryOfOrigin ?? null,
  // the same, for rows saved before authors were asked for
  authors: creatorsOf(m),
  // and the same again, for its anime
  ...(animeOf(m.relations) ? { anime: animeOf(m.relations) } : {}),
  // other names, e.g. Detective Conan is published in the US as Case Closed
  altNames: [m.title.romaji, ...(m.synonyms ?? [])].filter(
    (n): n is string => !!n && /^[\x20-\x7e’]+$/.test(n),
  ),
});

// the novel's info under the novel's names, so its other names lead to novel
// volumes and never the manga's
const asNovel = (info: SeriesInfo): SeriesInfo => ({
  ...info,
  name: novelName(info.name),
  altNames: info.altNames.map(novelName),
});

// The SQL below is slugify (stores/match.ts) in Postgres, step for step:
// lower, NFKD (so "Pokémon" is "poke-mon" in both, not "pok-mon"), every
// run of other characters one dash, none at either end, cut to 80 and no dash
// left at the cut. Kept in step by tests/db/knownSeriesName.db.test.ts
// A series address can be just the slug of AniList's name
// (/prices/series/frieren-beyond-journey-s-end), which reaches us as
// "frieren beyond journey s end". If a series we've seen has that slug,
// this gives back its real name; otherwise the name as it came
export async function knownSeriesName(name: string): Promise<string> {
  const slug = slugify(name);
  if (!slug) return name;
  const rows = await prisma.$queryRaw<{ name: string }[]>`
    SELECT info->>'name' AS name FROM series_info
    WHERE info IS NOT NULL
      AND rtrim(left(trim(both '-' from
        regexp_replace(normalize(lower(info->>'name'), NFKD), '[^a-z0-9]+', '-', 'g')),
        80), '-') = ${slug}
    ORDER BY fetched_at DESC
    LIMIT 1
  `.catch((e: Error) => {
    // only a Postgres without normalize() (before 13: "function normalize
    // does not exist", or no NFKD) or not in UTF8 ("Unicode normalization
    // can only be..."): anything else is a real failure
    if (!/normali[sz]|nfkd/i.test(e.message)) throw e;
    return withoutNormalize(slug);
  });
  return rows[0]?.name ?? name;
}

// the same without NFKD, for a Postgres older than 13 (no normalize()):
// accented names don't match there, as before, and nothing else breaks
const withoutNormalize = (slug: string) =>
  prisma.$queryRaw<{ name: string }[]>`
    SELECT info->>'name' AS name FROM series_info
    WHERE info IS NOT NULL
      AND rtrim(left(trim(both '-' from
        regexp_replace(lower(info->>'name'), '[^a-z0-9]+', '-', 'g')),
        80), '-') = ${slug}
    ORDER BY fetched_at DESC
    LIMIT 1
  `;

// every series we've looked up, once each (several searched names can lead
// to the same AniList entry), newest answer first. Database only
export async function listKnownSeries(): Promise<SeriesInfo[]> {
  const rows = await prisma.$queryRaw<{ info: SeriesInfo }[]>`
    SELECT DISTINCT ON (series) info
    FROM series_info,
      -- one id for each series: its AniList id, else its MangaBaka one
      LATERAL (SELECT COALESCE(info->>'anilistId',
        'mangabaka:' || (info->>'mangabakaId'), slug) AS series) ids
    WHERE info IS NOT NULL AND info->>'name' IS NOT NULL
    ORDER BY series, fetched_at DESC
  `;
  // with the score each one shows (scores.ts), not AniList's own
  return withShownScore(rows.map((r) => tidy(r.info)));
}

// series info, cached a week in the database so pages stay fast and we stay
// far inside AniList's rate limit. Returns null if AniList has no match
// rows saved before altNames existed don't have it, so they're asked for afresh.
// "Nothing found" is saved as null, and is a complete answer
export const isComplete = (info: unknown) =>
  info == null || Array.isArray((info as Partial<SeriesInfo>).altNames);

// a row saved before the native name (or authors) was asked for gets it on a
// later visit, a few a minute: a whole shelf's release check mustn't ask AniList about
// every series at once (it rate limits, and a failed ask keeps the old row)
const NATIVE_PER_MINUTE = 20;
let nativeAsks = { minute: 0, count: 0 };
export const lacksNativeName = (info: unknown) =>
  info != null && !("nativeName" in (info as object));
export const lacksAuthors = (info: unknown) =>
  info != null && !("authors" in (info as object));
export const lacksAnime = (info: unknown) =>
  info != null && !("anime" in (info as object));
// an anime whose banner was picked by an older rule, or never looked for
// (a null banner with the current rule means looked, none). Not MangaBaka's
// answers: it has no banners, so asking again would only spend its few
// searches a minute on the same answer
export const lacksBanner = (info: unknown) => {
  const series = info as SeriesInfo | null;
  const anime = series?.anime;
  return Boolean(
    anime &&
    series.source !== "mangabaka" &&
    anime.state !== "none" &&
    anime.bannerRule !== BANNER_RULE,
  );
};
export const lacksOrigin = (info: unknown) =>
  info != null && !("origin" in (info as object));
export const lacksGenre = (info: unknown) =>
  info != null && !("genre" in (info as object));
const mayAskForNative = () => {
  const minute = Math.floor(Date.now() / 60_000);
  if (nativeAsks.minute !== minute) nativeAsks = { minute, count: 0 };
  return nativeAsks.count++ < NATIVE_PER_MINUTE;
};

// if AniList can't be asked, an old row still works with its names filled in
export const withAltNames = (info: SeriesInfo): SeriesInfo => ({
  ...info,
  altNames: info.altNames ?? [],
});

type SavedInfo = { info: unknown; fetchedAt: Date } | null;

// whether a saved answer can be used as it is. Not when it's old or
// incomplete, nor when it's a novel's row saved before novels were looked up
// as novels (it holds the manga's answer). A row missing its Japanese name,
// its authors, its anime, its anime's banner or its country is asked for
// again too, a few a minute
// (mayAskForNative)
function savedAnswerStands(saved: SavedInfo, name: string) {
  if (!saved) return false;
  const freshFor =
    (saved.info as SeriesInfo | null)?.source === "mangabaka"
      ? MANGABAKA_FRESH_MS
      : SERIES_FRESH_MS;
  const isFresh = Date.now() - saved.fetchedAt.getTime() < freshFor;
  if (!isFresh || !isComplete(saved.info)) return false;
  const holdsTheMangasAnswer =
    isNovelName(name) &&
    saved.info != null &&
    !isNovelName((saved.info as SeriesInfo).name ?? "");
  if (holdsTheMangasAnswer) return false;
  const lacksSomething =
    lacksNativeName(saved.info) ||
    lacksAuthors(saved.info) ||
    lacksAnime(saved.info) ||
    lacksBanner(saved.info) ||
    lacksOrigin(saved.info) ||
    lacksGenre(saved.info);
  // only counted against the minute's allowance when it would be used
  if (lacksSomething && mayAskForNative()) return false;
  return true;
}

// A one-shot counts as a manga: "Look Back" is one, and is sold as a book
const COMIC_FORMATS = ["MANGA", "ONE_SHOT"];

// AniList's answer for a series: a manga by its name, a light novel by its
// base name, each picked from the top five found (pickNamed). Null when it
// knows none
// `before`: what was saved. A week's refresh keeps that same series while
// AniList still lists it, so a change in how names are picked never moves a
// saved series to another entry
async function askAniList(
  name: string,
  before: SeriesInfo | null = null,
): Promise<SeriesInfo | null> {
  const novel = isNovelName(name);
  const search = novel ? baseName(name) : name;
  const answer = await query<{ Page: { media: Media[] } }>(SERIES_QUERY, {
    search,
    formats: novel ? ["NOVEL"] : COMIC_FORMATS,
  });
  const kept = answer.Page.media.find(
    (m) => before?.anilistId != null && m.id === before.anilistId,
  );
  const found = kept ?? pickNamed(search, answer.Page.media);
  if (!found) return null;
  // a novel has no After the anime page: no banner asked for
  if (novel) return asNovel(toInfo(found));
  return withBannerShows(toInfo(found), found);
}

// MangaBaka's answer for a series, picked from its matches the way AniList's
// are (pickNamed). `before` is what was saved: its anime state stays when
// MangaBaka only knows there is one (mangabaka.ts toInfo)
async function askMangaBaka(
  name: string,
  before: SeriesInfo | null,
): Promise<SeriesInfo | null> {
  const novel = isNovelName(name);
  const search = novel ? baseName(name) : name;
  const hits = await searchMangaBaka(search, novel);
  const picked = pickNamed(search, hits.map(asPickable), false);
  if (!picked) return null;
  const info = mangaBakaInfo(
    await mangaBakaSeries(picked.hit.id),
    before,
    search,
  );
  return novel ? asNovel(info) : info;
}

const PICTURES_QUERY = `
  query ($id: Int) {
    Media(id: $id) { coverImage { large } description(asHtml: false) }
  }
`;
// AniList's cover and blurb for one of its entries, the last backup
// (seriesSources.ts)
async function aniListPictures(id: number) {
  const { Media: m } = await query<{
    Media: Pick<Media, "coverImage" | "description"> | null;
  }>(PICTURES_QUERY, { id });
  return m
    ? {
        coverUrl: m.coverImage?.large ?? null,
        description: storyOnly(plainText(m.description)) || null,
      }
    : null;
}

// A series' facts, then its cover and blurb, in seriesSources.ts's order.
// `fill`: the cover and blurb, looked for once the page has its answer
type Asked = {
  info: SeriesInfo | null;
  fill?: () => Promise<SeriesInfo>;
};
async function askSeries(
  name: string,
  before: SeriesInfo | null,
  aniListOnly: boolean,
): Promise<Asked> {
  const facts = await firstFacts({
    anilist: () => askAniList(name, before),
    mangabaka: async () =>
      aniListOnly ? null : await askMangaBaka(name, before),
  });
  if (!facts || aniListAlone()) return { info: facts };
  // AniList answered with its cover: its facts, cover and blurb, as before
  if (!facts.source && facts.coverUrl) return { info: facts };
  // MangaBaka's facts (AniList down or without it), or AniList's without a
  // cover: answered at once with what was saved, so no page waits on
  // MangaUpdates (or an AniList that's down). Each piece is then looked for
  // from the first source that has it
  const saved = sameSeries(facts, before) ? before : null;
  const fromAniList = facts.source
    ? null
    : { coverUrl: facts.coverUrl, description: facts.description || null };
  return {
    info: {
      ...facts,
      coverUrl: saved?.coverUrl || null,
      description: saved?.description || facts.description || "",
    },
    fill: () =>
      withCoverAndBlurb(
        { ...facts, coverUrl: null, description: "" },
        before,
        async () =>
          fromAniList ??
          (facts.anilistId != null ? aniListPictures(facts.anilistId) : null),
      ),
  };
}

// Covers and blurbs being looked for after their page was answered: what's
// found is written into the saved answer, if it's still the same series
const coverLooks = new Set<Promise<void>>();
function fillAfterwards(
  slug: string,
  info: SeriesInfo,
  fill: () => Promise<SeriesInfo>,
) {
  const look: Promise<void> = fill()
    .then(async (filled) => {
      if (
        filled.coverUrl === info.coverUrl &&
        filled.description === info.description
      )
        return;
      const pictures = JSON.stringify({
        coverUrl: filled.coverUrl,
        description: filled.description,
      });
      await prisma.$executeRaw`
        UPDATE series_info
        SET info = info::jsonb || ${pictures}::jsonb
        WHERE slug = ${slug}
          AND info->>'anilistId' IS NOT DISTINCT FROM ${info.anilistId == null ? null : String(info.anilistId)}
          AND info->>'mangabakaId' IS NOT DISTINCT FROM ${info.mangabakaId == null ? null : String(info.mangabakaId)}
      `;
    })
    .catch((e: Error) =>
      console.error("series cover lookup failed:", e.message),
    )
    .finally(() => coverLooks.delete(look));
  coverLooks.add(look);
}

// for the tests: every cover still being looked for, done
// Kitsu's full-size picture of a series' best-known show (sources/kitsu.ts):
// taller than AniList's thin 1900x400 strip, so more of the art shows. Asked
// after the answer is sent and saved over AniList's banner when it has one,
// with AniList's kept beside it (aniListBanner) for the ANIME_BANNERS switch.
// The page shows AniList's until then. Only when the switch is "on"
function fillBannerAfterwards(slug: string, info: SeriesInfo) {
  const anime = info.anime;
  const showIds = anime && anime.state !== "none" ? anime.showIds : undefined;
  if (!showIds?.length || info.anilistId == null || bannerMode() !== "on")
    return;
  const look: Promise<void> = firstKitsuBanner(showIds)
    .then(async (kitsu) => {
      if (!kitsu) return;
      const picture = JSON.stringify({
        banner: kitsu,
        aniListBanner: anime!.banner ?? null,
      });
      await prisma.$executeRaw`
        UPDATE series_info
        SET info = jsonb_set(info::jsonb, '{anime}', (info::jsonb -> 'anime') || ${picture}::jsonb)
        WHERE slug = ${slug}
          AND info->>'anilistId' = ${String(info.anilistId)}
          AND info -> 'anime' ->> 'state' <> 'none'
      `;
    })
    .catch((e: Error) =>
      console.error("anime banner lookup failed:", e.message),
    )
    .finally(() => coverLooks.delete(look));
  coverLooks.add(look);
}

export const coverLooksDone = async () => {
  await Promise.all([...coverLooks]);
};

// keeps an answer, "there's none" included
// `forADay`: kept a day instead of a week (backupWasResting)
function saveInfo(
  slug: string,
  info: SeriesInfo | null,
  { forADay = false } = {},
) {
  // Prisma needs DbNull (SQL NULL) rather than a JS null for a Json column
  const value = info ?? Prisma.DbNull;
  const fetchedAt = forADay
    ? new Date(Date.now() - SERIES_FRESH_MS + MANGABAKA_FRESH_MS)
    : new Date();
  return prisma.seriesInfo.upsert({
    where: { slug },
    create: { slug, info: value, fetchedAt },
    update: { info: value, fetchedAt },
  });
}

// a series' info with the score it shows (scores.ts). What's saved keeps
// AniList's own score
// `aniListOnly`: AniList's word alone, as before MangaBaka (a light novel
// check on every series page: MangaBaka's answer isn't used there)
export async function getSeriesInfo(
  name: string,
  options: { aniListOnly?: boolean } = {},
): Promise<SeriesInfo | null> {
  // the owner's facts over the catalogs' (owner/catalog.ts)
  const info = withOwnerFacts(await savedOrAskedInfo(name, options));
  return info ? (await withShownScore([info]))[0]! : null;
}

// what's saved for each of these series, from the database only (never
// AniList): for a long list, such as the deals page's genres and covers,
// where asking AniList for each would run into its limits. A series with
// nothing saved is left out
export async function savedSeriesInfos(
  names: string[],
): Promise<Map<string, SeriesInfo>> {
  const slugOf = new Map(names.map((n) => [n, slugify(n)]));
  const slugs = [...new Set([...slugOf.values()].filter(Boolean))];
  const rows = slugs.length
    ? await prisma.seriesInfo.findMany({ where: { slug: { in: slugs } } })
    : [];
  const bySlug = new Map(
    rows.map((r) => [r.slug, r.info as SeriesInfo | null]),
  );
  const found = new Map<string, SeriesInfo>();
  for (const [name, slug] of slugOf) {
    const info = bySlug.get(slug);
    if (info) found.set(name, withOwnerFacts(tidy(info)));
  }
  return found;
}

// The covers saved with series (series_info), by their AniList or MangaBaka
// id: a browser's search lists use these before asking AniList (client
// lib/anilist.ts listCovers). Database only. Keys are "al:<id>", "mb:<id>"
export async function savedCoversByIds(
  anilistIds: number[],
  mangabakaIds: number[],
): Promise<Record<string, string>> {
  if (!anilistIds.length && !mangabakaIds.length) return {};
  const rows = await prisma.$queryRaw<
    { al: string | null; mb: string | null; cover: string }[]
  >`
    -- each series' newest saved answer, then only if it has a cover: an
    -- older answer's cover (another name's, maybe stale) never stands in
    SELECT al, mb, cover FROM (
      SELECT DISTINCT ON (series)
        info->>'anilistId' AS al, info->>'mangabakaId' AS mb,
        info->>'coverUrl' AS cover
      FROM series_info,
        -- the same AniList and MangaBaka number are different series
        LATERAL (SELECT COALESCE('al:' || (info->>'anilistId'),
          'mb:' || (info->>'mangabakaId')) AS series) ids
      WHERE info->>'anilistId' = ANY(${anilistIds.map(String)}::text[])
        OR info->>'mangabakaId' = ANY(${mangabakaIds.map(String)}::text[])
      ORDER BY series, fetched_at DESC
    ) newest
    WHERE cover IS NOT NULL
  `;
  const covers: Record<string, string> = {};
  for (const row of rows) {
    if (row.al) covers[`al:${row.al}`] = row.cover;
    if (row.mb) covers[`mb:${row.mb}`] = row.cover;
  }
  return covers;
}

// MangaBaka couldn't be asked for now (our share of its searches used, or
// it asked us to slow down): AniList's "none" stood. Kept a day, so a series
// only MangaBaka knows isn't hidden a week, and AniList isn't asked again
// on every view
const backupWasResting = (e: unknown) =>
  /^MangaBaka/.test((e as Error).message) &&
  /used up|responded 429/.test((e as Error).message);

// AniList-only answers (savedOrAskedInfo), by slug, for a day: never saved
// to series_info. Oldest dropped past a few thousand
const ANILIST_ONLY_MS = 24 * 60 * 60 * 1000;
const ANILIST_ONLY_MAX = 5000;
const aniListOnlyAnswers = new Map<
  string,
  { info: SeriesInfo | null; at: number }
>();
function rememberAniListOnly(slug: string, info: SeriesInfo | null) {
  aniListOnlyAnswers.delete(slug);
  aniListOnlyAnswers.set(slug, { info, at: Date.now() });
  if (aniListOnlyAnswers.size > ANILIST_ONLY_MAX) {
    const oldest = aniListOnlyAnswers.keys().next().value!;
    aniListOnlyAnswers.delete(oldest);
  }
}
// undefined: not asked lately
function aniListOnlyAnswer(slug: string) {
  const had = aniListOnlyAnswers.get(slug);
  if (!had || Date.now() - had.at > ANILIST_ONLY_MS) return undefined;
  return had.info;
}

async function savedOrAskedInfo(
  name: string,
  { aniListOnly = false } = {},
): Promise<SeriesInfo | null> {
  const slug = slugify(name);
  if (!slug) return null;
  const saved = await prisma.seriesInfo.findUnique({ where: { slug } });
  if (saved && savedAnswerStands(saved, name))
    return saved.info ? tidy(saved.info as SeriesInfo) : null;
  const remembered = aniListOnly ? aniListOnlyAnswer(slug) : undefined;
  if (remembered !== undefined) return remembered;
  // a search engine: the saved answer, even past its time, and AniList
  // isn't asked (crawlerVisit.ts)
  if (inCrawlerVisit())
    return saved?.info ? withAltNames(saved.info as SeriesInfo) : null;

  try {
    const { info, fill } = await askSeries(
      name,
      (saved?.info as SeriesInfo) ?? null,
      aniListOnly,
    );
    // AniList's word alone (a light novel check from its manga's page) is
    // a question, never the series' own answer: saving it would put "none"
    // over what MangaBaka knows of the novel for a week. Remembered here
    // for a day instead, so manga pages don't ask AniList each time
    if (aniListOnly) {
      rememberAniListOnly(slug, info);
      return info;
    }
    await saveInfo(slug, info);
    if (info && fill) fillAfterwards(slug, info, fill);
    if (info) fillBannerAfterwards(slug, info);
    return info;
  } catch (e) {
    // no match at all is an answer, kept like any other
    const noMatch = /responded 404/.test((e as Error).message);
    if (noMatch) {
      if (aniListOnly) rememberAniListOnly(slug, null);
      else await saveInfo(slug, null).catch(() => {});
      return null;
    }
    if (backupWasResting(e) && !saved?.info && !aniListOnly) {
      await saveInfo(slug, null, { forADay: true }).catch(() => {});
      return null;
    }
    // a stale answer beats none if AniList is down or rate limiting us
    if (!isAniListWait(e))
      console.error("AniList series lookup failed:", (e as Error).message);
    return saved?.info ? withAltNames(saved.info as SeriesInfo) : null;
  }
}

// manga and light novels in one request: AniList counts requests, not lists.
// 50 is the most AniList gives in a page; the search results page shows what
// comes back 30 at a time
const SEARCH_QUERY = `
  query ($search: String, $sort: [MediaSort] = [SEARCH_MATCH]) {
    manga: Page(perPage: 50) {
      media(search: $search, type: MANGA, format: MANGA, sort: $sort) {
        ...hit
      }
    }
    novel: Page(perPage: 25) {
      media(search: $search, type: MANGA, format: NOVEL, sort: $sort) {
        ...hit
      }
    }
  }
  fragment hit on Media {
    id averageScore volumes status
    title { english romaji }
    startDate { year }
    coverImage { large medium }
  }
`;

// the manga first and its novel right under it ("Overlord", then "Overlord
// Light Novel"); a novel with no manga here takes its own place in the order.
// Asked for novels ("overlord light novel"), the other way round
export function withNovels<T extends { name: string }>(
  manga: T[],
  novels: T[],
) {
  const key = (name: string) =>
    baseName(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
  // several novels can share a name: each waits its turn
  const byName = new Map<string, T[]>();
  for (const n of novels)
    byName.set(key(n.name), [...(byName.get(key(n.name)) ?? []), n]);
  const placed = new Set<T>();
  const out: T[] = [];
  const longest = Math.max(manga.length, novels.length);
  for (let i = 0; i < longest; i++) {
    const m = manga[i];
    if (m) {
      out.push(m);
      const pair = byName.get(key(m.name))?.find((n) => !placed.has(n));
      if (pair) {
        out.push(pair);
        placed.add(pair);
      }
    }
    const n = novels[i];
    // a novel whose manga comes later waits for it
    const mangaLater =
      n && manga.slice(i + 1).some((x) => key(x.name) === key(n.name));
    if (n && !placed.has(n) && !mangaLater) {
      out.push(n);
      placed.add(n);
    }
  }
  return out;
}

const searchCache = new Map<string, { at: number; items: SeriesHit[] }>();

// series matching what someone typed (the home page typeahead). `popular`:
// the most read first, not the closest names: a typo's retry by one of its
// words ("one" for "one peice") wants One Piece, not a series called "One"
// AniList's answer, even an empty one: MangaBaka only when AniList can't be
// asked. Its loose matches would beat that typo retry with junk, and each
// keystroke would spend searches a series page may need
export async function searchSeries(
  q: string,
  popular = false,
): Promise<SeriesHit[]> {
  try {
    const found = await firstFound<SeriesHit[]>(
      {
        anilist: () => searchAniList(q, popular),
        mangabaka: () => searchMangaBakaHits(q, popular),
      },
      () => true,
    );
    if (found?.length) return withKnownNovels(found);
    // AniList has nothing ("jojos bizarre adventure", typed without its
    // apostrophe): the series the site knows by that name, by the shared
    // rules (seriesNames.ts), before a "did you mean"
    const known = await knownSeriesHits(q).catch(() => []);
    return known.length ? known : withKnownNovels(found ?? []);
  } catch (e) {
    // neither could answer: the series the site already knows, so a search
    // for one of them still finds it (seriesNames.ts). Nothing known by that
    // name: the failure as it was
    const known = await knownSeriesHits(q).catch(() => []);
    if (known.length) return known;
    throw e;
  }
}

// what someone typed, without a closing "light novel": no catalog searches
// on it, and novels lead
const searchedFor = (q: string) => {
  const asked = q.replace(/\s*\b(light\s*novels?|ln)\s*$/i, "").trim();
  return {
    asked: asked || q,
    novelsFirst: asked !== q.trim() && asked.length > 0,
  };
};

// MangaBaka's matches as search hits: manga with an official English name,
// each novel under its manga (withNovels). No covers of its own (its licence,
// mangabaka.ts): saved ones, else AniList's (seriesSources.ts withListCovers)
async function searchMangaBakaHits(
  q: string,
  popular: boolean,
): Promise<SeriesHit[]> {
  const key = `mangabaka:${popular ? "popular:" : ""}${q.trim().toLowerCase()}`;
  const cached = searchCache.get(key);
  if (cached && Date.now() - cached.at < SEARCH_FRESH_MS) return cached.items;
  // full-width "ｌｎ" is "ln" too, and "light novel vol 3" a novel
  const { asked, novelsFirst } = searchedFor(searchText(q));
  const found = await searchMangaBakaAll(asked, {
    limit: 50,
    popular,
    typing: true,
  });
  const listed = found
    // not adult ones, as the site's other searches
    .filter((hit) => !isAdultHit(hit))
    .map(hitFacts)
    .filter((f) => f.name && (f.comic || f.novel))
    .map((f) => ({ f, name: f.novel ? novelName(f.name!) : f.name! }));
  const manga = listed.filter((x) => !x.f.novel);
  const novels = listed.filter((x) => x.f.novel);
  const ordered = novelsFirst
    ? withNovels(novels, manga)
    : withNovels(manga, novels);
  const hits = ordered.map(({ f, name }) => ({
    anilistId: f.anilistId,
    name,
    slug: slugify(name),
    ...(f.novel ? { lightNovel: true as const } : {}),
    year: f.year,
    score: f.score,
    volumes: f.volumes,
    status: f.status,
    coverUrl: null as string | null,
    thumbUrl: null as string | null,
  }));
  const items = await withShownScore(
    await withListCovers(hits, {
      saved: savedListCovers,
      anilist: aniListListCovers,
    }),
  );
  searchCache.set(key, { at: Date.now(), items });
  if (searchCache.size > 1000)
    searchCache.delete(searchCache.keys().next().value!);
  return items;
}

type Listed = { name: string; anilistId: number | null };

// the covers saved with these series (series_info), when what's saved is
// the same entry. Database only
async function savedListCovers<T extends Listed>(missing: T[]) {
  const saved = await savedSeriesInfos(missing.map((i) => i.name));
  const found = new Map<
    T,
    { coverUrl: string | null; thumbUrl: string | null }
  >();
  for (const item of missing) {
    const info = saved.get(item.name);
    const same =
      info?.anilistId == null ||
      item.anilistId == null ||
      info.anilistId === item.anilistId;
    // the dropdown's small picture is the same cover (it reads thumbUrl)
    if (info?.coverUrl && same)
      found.set(item, { coverUrl: info.coverUrl, thumbUrl: info.coverUrl });
  }
  return found;
}

const COVERS_QUERY = `
  query ($ids: [Int]) {
    Page(perPage: 50) {
      media(id_in: $ids, type: MANGA) { id coverImage { large medium } }
    }
  }
`;
// AniList's covers for a whole list, in one request: the last backup
async function aniListListCovers<T extends Listed>(missing: T[]) {
  const found = new Map<
    T,
    { coverUrl: string | null; thumbUrl: string | null }
  >();
  const ids = [
    ...new Set(
      missing.flatMap((i) => (i.anilistId == null ? [] : [i.anilistId])),
    ),
  ].slice(0, 50);
  if (!ids.length) return found;
  const data = await query<{
    Page: { media: Pick<Media, "id" | "coverImage">[] };
  }>(COVERS_QUERY, { ids });
  const byId = new Map(data.Page.media.map((m) => [m.id, m.coverImage]));
  for (const item of missing) {
    const cover = item.anilistId == null ? null : byId.get(item.anilistId);
    if (cover?.large || cover?.medium)
      found.set(item, {
        coverUrl: cover.large ?? cover.medium ?? null,
        thumbUrl: cover.medium ?? null,
      });
  }
  return found;
}

// a novel AniList doesn't list (Solo Leveling's, like many Korean web novels)
// but whose page we've built from the catalog: shown under its manga. A
// database check only, and asked fresh each time, so a novel found a minute
// ago shows now
async function withKnownNovels(items: SeriesHit[]): Promise<SeriesHit[]> {
  const listed = new Set(
    items.filter((i) => i.lightNovel).map((i) => slugify(i.name)),
  );
  const missing = items.filter(
    (i) => !i.lightNovel && !listed.has(slugify(novelName(i.name))),
  );
  // the novel by the manga's own name, or one the finder found under another
  // of its names (prices/novelFinder.ts)
  const found = await priceQueries
    .getFoundNovels(missing.map((i) => seriesOf(i.name)))
    .catch(() => new Map<string, { name: string; volumes: number }>());
  const novelOf = (i: SeriesHit) =>
    found.get(seriesOf(i.name))?.name ?? novelName(i.name);
  const sizes = await priceQueries
    .getSavedListSizes(missing.map((i) => volumesKey(novelOf(i))))
    .catch(() => new Map<string, { size: number; coverUrl: string | null }>());
  return items.flatMap((i) => {
    const list = missing.includes(i)
      ? sizes.get(volumesKey(novelOf(i)))
      : undefined;
    if (!list?.size || listed.has(slugify(novelOf(i)))) return [i];
    const name = novelOf(i);
    return [
      i,
      {
        name,
        slug: slugify(name),
        lightNovel: true,
        volumes: list.size,
        score: null,
        // the novel's own first volume (our cover route), not the manga's
        coverUrl: list.coverUrl ?? i.coverUrl,
        thumbUrl: list.coverUrl ?? i.thumbUrl,
      },
    ];
  });
}

async function searchAniList(
  q: string,
  popular: boolean,
): Promise<SeriesHit[]> {
  // by the search's own form: "I'm", "I’m" and "Iʼm" ask the same searches
  const key = `${popular ? "popular:" : ""}${searchText(q).toLowerCase()}`;
  const hit = searchCache.get(key);
  if (hit && Date.now() - hit.at < SEARCH_FRESH_MS) return hit.items;

  // full-width "ｌｎ" is "ln" too, and "light novel vol 3" a novel
  const { asked, novelsFirst } = searchedFor(searchText(q));
  // sent as the search wants it (searchText.ts searchForms): full-width
  // letters plain, accents off ("pokémon" finds nothing on AniList), and with
  // an apostrophe both ' and ’ ("I'm in love with the" never finds "I’m in
  // Love with the Villainess"). One that fails (AniList busy) doesn't sink the other; all failing is a
  // failure, as one search's was
  const settled = await Promise.allSettled(
    searchForms(asked).map((search) =>
      query<Record<"manga" | "novel", { media: Media[] }>>(SEARCH_QUERY, {
        search,
        ...(popular ? { sort: ["POPULARITY_DESC"] } : {}),
      }),
    ),
  );
  const answers = settled.flatMap((one) =>
    one.status === "fulfilled" ? [one.value] : [],
  );
  // with nothing found, a failure is the answer (AniList busy), never "no
  // such series": the search falls back as one failing search always did
  const failed = settled.find((one) => one.status === "rejected");
  if (
    failed &&
    !answers.some((one) => one.manga.media.length || one.novel.media.length)
  )
    throw (failed as PromiseRejectedResult).reason as Error;
  // one search (no apostrophe): AniList's own order, as it always was. Two:
  // taken in turn by rank, once each; names starting with what was typed
  // first, except for the most-read retry, which keeps popularity's order
  const merged = (kind: "manga" | "novel") => {
    if (answers.length === 1) return answers[0]![kind].media;
    const lists = answers.map((answer) => answer[kind].media);
    return popular
      ? onceEach(interleaved(lists), (m) => m.id)
      : mergedAnswers(
          lists,
          asked,
          (m) => m.title.english ?? "",
          (m) => m.id,
        );
  };
  const data = {
    manga: { media: merged("manga") },
    novel: { media: merged("novel") },
  };
  // our readers are in the US: only series with an official English title. A
  // novel goes by its novel name (lightNovel.ts), so it leads to its own page
  const hits = (media: Media[], novel: boolean) =>
    media
      .filter((m) => m.title.english)
      .map((m) => {
        const name = novel ? novelName(m.title.english!) : m.title.english!;
        return { m, name, novel };
      });
  const manga = hits(data.manga.media, false);
  const novels = hits(data.novel.media, true);
  const found = (
    novelsFirst ? withNovels(novels, manga) : withNovels(manga, novels)
  ).map(({ m, name, novel }) => ({
    anilistId: m.id,
    name,
    slug: slugify(name),
    ...(novel ? { lightNovel: true } : {}),
    year: m.startDate?.year ?? null,
    score: m.averageScore ?? null,
    volumes: m.volumes ?? null,
    status: m.status,
    coverUrl: m.coverImage?.large ?? m.coverImage?.medium ?? null,
    thumbUrl: m.coverImage?.medium ?? null,
  }));
  const items = await withShownScore(found);

  searchCache.set(key, { at: Date.now(), items });
  if (searchCache.size > 1000) {
    searchCache.delete(searchCache.keys().next().value!);
  }
  return items;
}

const ENGLISH_NAME_QUERY = `
  query ($search: String, $format: MediaFormat) {
    Media(search: $search, type: MANGA, format: $format, sort: SEARCH_MATCH) {
      title { english }
    }
  }
`;
const englishNames = new Map<string, Promise<string | null>>();

// official English name for a Japanese series title ("葬送のフリーレン" ->
// "Frieren: Beyond Journey's End"). Resolves to null when AniList has no
// match, and rejects when AniList couldn't answer (rate limit, outage), so
// the caller can tell "no English name" from "couldn't check right now"
export function englishSeriesName(
  japanese: string,
  // a light novel's Japanese title: its novel's English name
  novel = false,
): Promise<string | null> {
  // the promise itself is cached, so many results asking about the same
  // Japanese name at once share one AniList request
  const key = `${novel ? "novel" : "manga"}:${japanese}`;
  const cached = englishNames.get(key);
  if (cached) return cached;
  const lookup = query<{ Media: { title: { english: string | null } } | null }>(
    ENGLISH_NAME_QUERY,
    { search: japanese, format: novel ? "NOVEL" : "MANGA" },
  )
    .then(({ Media }) => Media?.title?.english?.replace(/’/g, "'") ?? null)
    .catch((e: Error) => {
      // a 404 means no match: a real answer, kept cached
      if (/responded 404/.test(e.message)) return null;
      if (!isAniListWait(e))
        console.error("AniList name lookup failed:", e.message);
      englishNames.delete(key);
      throw e;
    });
  englishNames.set(key, lookup);
  return lookup;
}

let trending: { at: number; items: SeriesHit[] } = { at: 0, items: [] };

const TRENDING_QUERY = `
  query {
    Page(perPage: 30) {
      media(type: MANGA, sort: TRENDING_DESC, countryOfOrigin: "JP", isAdult: false) {
        id averageScore
        title { english romaji }
        coverImage { large }
      }
    }
  }
`;

// popular this season. Only series with an English title, which is a good
// sign they're licensed in the US and have volumes to price
export async function getTrending(): Promise<SeriesHit[]> {
  if (Date.now() - trending.at < TRENDING_FRESH_MS) return trending.items;
  try {
    const { Page } = await query<{ Page: { media: Media[] } }>(TRENDING_QUERY);
    const found = Page.media
      // all 30: the home page keeps the ones with English books (service.ts)
      .filter((m) => m.title.english)
      .map((m) => ({
        anilistId: m.id,
        name: m.title.english!,
        slug: slugify(m.title.english!),
        coverUrl: m.coverImage?.large ?? null,
        score: m.averageScore ?? null,
      }));
    const items = await withShownScore(found);
    trending = { at: Date.now(), items };
  } catch (e) {
    if (!isAniListWait(e))
      console.error("AniList trending failed:", (e as Error).message);
  }
  return trending.items;
}
