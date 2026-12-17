// Finding a series by name from the reader's own browser or phone: AniList
// first, MangaBaka (lib/mangabaka.ts) as the backup when AniList can't be
// asked or has nothing (aniListFirst), as on the server
// (prices/seriesSources.ts). Covers are never MangaBaka's: its matches'
// come from listCovers.
// AniList's public GraphQL API: free, no key, ~30-90 requests a minute
import {
  interleaved,
  mergedAnswers,
  nameKey,
  onceEach,
  searchForms,
  searchText,
} from "./searchText";
import {
  MangaBakaBusy,
  aniListIdOf,
  formatOf,
  genresAndTags,
  isAdult,
  isComic,
  mangaBakaByAniList,
  malIdOf,
  otherNamesOf as bakaOtherNames,
  readersOf,
  searchMangaBaka,
  titlesOf,
  yearOf,
  type BakaHit,
} from "./mangabaka";

const ANILIST_URL = "https://graphql.anilist.co";

// ---------- a list's covers ----------

// The covers our server already has for these series (lib/api.ts plugs it
// in; this file stays free of the API so the import's tests can load it).
// Keys "al:<AniList id>", "mb:<MangaBaka id>"
type SavedCovers = (
  anilistIds: number[],
  mangabakaIds: number[],
  signal?: AbortSignal,
) => Promise<Record<string, string>>;
let savedCovers: SavedCovers | null = null;
export const setSavedCovers = (ask: SavedCovers | null) => {
  savedCovers = ask;
};

const COVERS_QUERY = `
  query ($ids: [Int]) {
    Page(perPage: 50) {
      media(id_in: $ids, type: MANGA) { id coverImage { extraLarge large } }
    }
  }
`;

// Each MangaBaka match's cover, in this order (as the server's
// seriesSources.ts LIST_COVER_SOURCES): what our server has saved, then
// AniList's, all in one request. Keyed by MangaBaka id; a match with none
// is left out. Never throws: a list without covers beats no list
export async function listCovers(
  hits: BakaHit[],
  signal?: AbortSignal,
): Promise<Map<number, string>> {
  const covers = new Map<number, string>();
  const missing = () => hits.filter((h) => !covers.has(h.id));
  if (savedCovers && hits.length) {
    const saved = await savedCovers(
      hits.flatMap((h) => (aniListIdOf(h) == null ? [] : [aniListIdOf(h)!])),
      hits.map((h) => h.id),
      signal,
    ).catch(() => ({}) as Record<string, string>);
    for (const h of hits) {
      const url = saved[`mb:${h.id}`] ?? saved[`al:${aniListIdOf(h)}`];
      if (url) covers.set(h.id, url);
    }
  }
  const ids = [
    ...new Set(
      missing().flatMap((h) =>
        aniListIdOf(h) == null ? [] : [aniListIdOf(h)!],
      ),
    ),
  ].slice(0, 50);
  // AniList just asked us to slow down: not asked again for covers until
  // its wait is over
  if (ids.length && Date.now() >= aniListRestsUntil) {
    try {
      const data = await askAniList<{
        Page?: {
          media?: {
            id: number;
            coverImage?: { extraLarge?: string; large?: string } | null;
          }[];
        };
      }>(COVERS_QUERY, { ids }, signal);
      const byId = new Map(
        (data?.Page?.media ?? []).map((m) => [
          m.id,
          m.coverImage?.extraLarge || m.coverImage?.large,
        ]),
      );
      for (const h of missing()) {
        const url = byId.get(aniListIdOf(h)!);
        if (url) covers.set(h.id, url);
      }
    } catch (e) {
      if (signal?.aborted) throw e;
      restAniList(e);
    }
  }
  return covers;
}

// AniList first; MangaBaka when AniList can't be asked (busy, down, or
// refusing us), or finds nothing. `found`: whether AniList's answer stands;
// a search someone is typing takes AniList's empty answer (its "Did you
// mean" retry does better than MangaBaka's loose matches). When AniList
// failed and MangaBaka can't help either, AniList's failure is thrown, so
// an import waits and asks again as it always did
let leanedOnMangaBaka = 0;
// until when AniList asked us to wait (its own wait, or 30s), and whether
// it couldn't be reached at all (its stricter one-minute block)
let aniListRestsUntil = 0;
let restWasUnreachable = false;
// for the tests
export const forgetAniListWaits = () => {
  aniListRestsUntil = 0;
  restWasUnreachable = false;
  leanedOnMangaBaka = 0;
};
const restAniList = (e: unknown) => {
  const status = (e as { status?: number }).status;
  if (e instanceof AniListBusy) {
    aniListRestsUntil = Date.now() + e.waitSeconds * 1000;
    restWasUnreachable = e.unreachable;
  } else if (status === 429) {
    aniListRestsUntil = Date.now() + 30_000;
    restWasUnreachable = false;
  }
};
// AniList's wait, still running: it isn't asked meanwhile (asking during
// its block risks a longer one)
const aniListResting = () => {
  const left = aniListRestsUntil - Date.now();
  return left > 0
    ? new AniListBusy(Math.ceil(left / 1000), restWasUnreachable)
    : null;
};
// a list with something in it
const hasSome = (items: unknown[]) => items.length > 0;

// `backupFound`: what MangaBaka's answer must have to count, when that
// differs from AniList's (a search takes AniList's "nothing", never
// MangaBaka's: AniList couldn't be asked, so its failure is the answer)
async function aniListFirst<T>(
  fromAniList: () => Promise<T>,
  fromMangaBaka: () => Promise<T>,
  found: (answer: T) => boolean,
  signal?: AbortSignal,
  backupFound: (answer: T) => boolean = found,
): Promise<T> {
  let aniList: { answer: T } | null = null;
  let failure: unknown = aniListResting();
  if (!failure) {
    try {
      const answer = await fromAniList();
      if (found(answer)) return answer;
      aniList = { answer };
    } catch (e) {
      if (signal?.aborted) throw e;
      restAniList(e);
      failure = e;
    }
  }
  // counted as it's sent, found or not: an import's next rows go at
  // MangaBaka's pace (aniListGapMs), so a run of titles AniList doesn't
  // know never spends more than its 30 searches a minute
  leanedOnMangaBaka = Date.now();
  try {
    const answer = await fromMangaBaka();
    if (backupFound(answer)) return answer;
  } catch (e) {
    if (signal?.aborted) throw e;
    if (!(e instanceof MangaBakaBusy)) console.error(e);
  }
  if (aniList) return aniList.answer;
  throw failure;
}

const SEARCH_QUERY = `
  query ($search: String, $perPage: Int, $sort: [MediaSort] = [SEARCH_MATCH]) {
    Page(perPage: $perPage) {
      # adult entries aren't offered when adding ("…Goes Berserk" for Berserk)
      media(search: $search, type: MANGA, sort: $sort, isAdult: false) {
        id
        format
        title { english romaji }
        startDate { year }
        coverImage { extraLarge large }
        genres
        tags { name rank isMediaSpoiler }
      }
    }
  }
`;

// an AniList tag and how strongly it fits (0-100): "Historical" is one
export type Tag = { name: string; rank: number; isMediaSpoiler: boolean };

export type CoverHit = {
  id: number;
  title: string;
  year: number | null;
  cover: string;
  // what AniList says of it, for its genre (genreOfHit)
  genres: string[];
  tags: Tag[];
  lightNovel: boolean;
  // a one-chapter story (often a series' pilot, under the same name): said
  // in the list and put after the full series, so "Ao no Hako" the 2020
  // pilot isn't taken for Blue Box itself
  oneShot?: boolean;
};

// what's said under a match's name: its year, and "One-shot" for one
export const hitMeta = (hit: { year: number | null; oneShot?: boolean }) =>
  [hit.oneShot ? "One-shot" : null, hit.year].filter(Boolean).join(" · ");

// the full series first, one-shots after, each kept in its order
const oneShotsLast = (hits: CoverHit[]) => [
  ...hits.filter((h) => !h.oneShot),
  ...hits.filter((h) => h.oneShot),
];

// returns [{ id, title, year, cover, genres, tags }], throws on network / rate limit errors
// perPage: the edit form's cover strip shows six; the add page's title
// dropdown lists thirty
// `popular`: the most read first, not the closest names (a typo's retry by
// one of its words, lib/nearMatches.ts)
// AniList's matches first, MangaBaka's when AniList can't be asked. AniList
// finding none stands: the add page's "Did you mean" retries by word
export const searchCovers = (
  search: string,
  signal?: AbortSignal,
  perPage = 6,
  popular = false,
): Promise<CoverHit[]> =>
  aniListFirst(
    () =>
      eachForm(
        search,
        (form) => aniListCovers(form, signal, perPage, popular),
        (hit) => hit.title,
        (hit) => hit.id,
        popular,
      ),
    () => mangaBakaCovers(searchText(search), signal, perPage, popular),
    () => true,
    signal,
    hasSome,
  ).then(oneShotsLast);

// MangaBaka's matches as cover hits: not adult ones (as AniList's search
// asks), each with its cover from listCovers, the ones without left out.
// `id` is the AniList id, else MangaBaka's as a negative number, so the two
// never clash
async function mangaBakaCovers(
  search: string,
  signal: AbortSignal | undefined,
  perPage: number,
  popular: boolean,
): Promise<CoverHit[]> {
  const hits = (
    await searchMangaBaka(search, { limit: perPage, popular, signal })
  ).filter((h) => !isAdult(h) && formatOf(h) !== null);
  const covers = await listCovers(hits, signal);
  return hits.flatMap((h) => {
    const cover = covers.get(h.id);
    const titles = titlesOf(h);
    const title = titles.english || titles.romaji;
    if (!cover || !title) return [];
    return [
      {
        id: aniListIdOf(h) ?? -h.id,
        title,
        year: yearOf(h),
        cover,
        ...genresAndTags(h),
        lightNovel: h.type === "novel",
      },
    ];
  });
}

async function aniListCovers(
  search: string,
  signal: AbortSignal | undefined,
  perPage: number,
  popular: boolean,
): Promise<CoverHit[]> {
  const response = await fetch(ANILIST_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      query: SEARCH_QUERY,
      variables: {
        search,
        perPage,
        ...(popular ? { sort: ["POPULARITY_DESC"] } : {}),
      },
    }),
    signal,
  });
  if (!response.ok)
    throw Object.assign(new Error(`AniList responded ${response.status}`), {
      status: response.status,
    });

  type Media = {
    id: number;
    format?: string | null;
    title: { english: string | null; romaji: string };
    startDate?: { year: number | null };
    coverImage?: { extraLarge?: string; large?: string };
    genres?: string[];
    tags?: Tag[];
  };
  const { data } = (await response.json()) as {
    data?: { Page?: { media?: Media[] } };
  };
  return (data?.Page?.media ?? [])
    .filter((m) => m.coverImage?.large)
    .map((m) => ({
      id: m.id,
      title: m.title.english || m.title.romaji,
      year: m.startDate?.year ?? null,
      cover: (m.coverImage!.extraLarge || m.coverImage!.large)!,
      genres: m.genres ?? [],
      tags: (m.tags ?? []).slice(0, 60),
      lightNovel: m.format === "NOVEL",
      oneShot: m.format === "ONE_SHOT",
    }));
}

// ---------- matching an imported series ----------

// a light novel only when the book says so: otherwise a novel by the same name
// would win over the manga. Five results, not one: AniList's top result for
// "Fairy Tail" can be something else that mentions it (matchFrom picks)
const MATCH_QUERY = `
  query ($search: String, $novel: Boolean!) {
    manga: Page(perPage: 5) @skip(if: $novel) {
      media(search: $search, type: MANGA, format_not: NOVEL, sort: SEARCH_MATCH) {
        ...match
      }
    }
    novel: Page(perPage: 5) @include(if: $novel) {
      media(search: $search, type: MANGA, format: NOVEL, sort: SEARCH_MATCH) {
        ...match
      }
    }
  }
  fragment match on Media {
    id
    idMal
    popularity
    isAdult
    synonyms
    title { english romaji native }
    coverImage { extraLarge large }
  }
`;

export type MatchCandidate = {
  id: number;
  idMal: number | null;
  popularity: number | null;
  // missing from answers cached before it was asked for
  isAdult?: boolean | null;
  synonyms: string[] | null;
  title: {
    english: string | null;
    romaji: string | null;
    native: string | null;
  };
  coverImage?: { extraLarge?: string | null; large?: string | null } | null;
};

// names compared without case, spacing or punctuation. "×" is "x", "&" is
// "and", a leading "The" or "A" doesn't count, and long vowels are spelt the
// way AniList's romaji spells them: "Fushigi Yûgi" is "Fushigi Yuugi"
export const plain = nameKey;

// a guess is only trusted when one name starts with the other, and they share
// at least this much: "Crying Freeman: Portrait of a Killer" is Crying Freeman,
// but "Saga" isn't "New Saga" and "Rave" isn't "Rave!! Betrayal"
const SHARED_AT_LEAST = 5;

// its titles, then its other names. AniList's other names are added by
// anyone and can be loose: an adult series' are left out, as "Ulysses" is one
// of an adult manga's, not Joyce's (server/src/util/shelf/sharedMatches.ts and
// scripts/seedImportMatches.ts leave them out the same way)
const ownTitlesOf = (m: MatchCandidate) =>
  [m.title.english, m.title.romaji, m.title.native].filter((n): n is string =>
    Boolean(n),
  );
const otherNamesOf = (m: MatchCandidate) =>
  m.isAdult ? [] : (m.synonyms ?? []);
const namesOf = (m: MatchCandidate) => [...ownTitlesOf(m), ...otherNamesOf(m)];
const plainAll = (names: string[]) => names.map(plain).filter(Boolean);

// "Chunchu: The Genocide Fiend" carries on from "Chunchu" after a colon, so
// it's that series with its subtitle; "Justice Now!" just carries on, so it's
// another title that happens to start the same. A slash joins two names
// instead: "Darkstalkers/Red Earth" isn't UDON's "Darkstalkers"
const SUBTITLE_MARK = /^[\s]*[:\-–—(~|]/;
// or only says what it is: "RWBY: The Official" + "Manga"
const JUST_THE_FORMAT = /^(the)?(manga|comics?|graphicnovel)$/;
function subtitleAfter(name: string, wanted: string) {
  // the original name, read until it has said as much as the search
  for (let i = 0; i < name.length; i++) {
    const said = plain(name.slice(0, i + 1));
    if (said.length >= wanted.length) {
      const rest = name.slice(i + 1);
      return (
        said === wanted &&
        // "Negima!" goes on as "Negima! Magister Negi Magi"
        (SUBTITLE_MARK.test(rest) ||
          /^[!?.]/.test(rest) ||
          JUST_THE_FORMAT.test(plain(rest)))
      );
    }
  }
  return false;
}

const morePopular = (a: MatchCandidate, b: MatchCandidate) =>
  (b.popularity ?? 0) > (a.popularity ?? 0) ? b : a;

// the one that's called exactly that (any of its titles), the most popular if
// several are. Failing that, the one whose name the search starts with, or that
// starts with the search, sharing the most; never anything else AniList offers
export function matchFrom(
  search: string,
  results: MatchCandidate[],
  exactOnly = false,
) {
  const wanted = plain(search);
  // called that by its own title first: another series' other name doesn't
  // beat it, however popular
  const byTitle = results.filter((m) =>
    plainAll(ownTitlesOf(m)).includes(wanted),
  );
  const exact = byTitle.length
    ? byTitle
    : results.filter((m) => plainAll(otherNamesOf(m)).includes(wanted));
  let best = exact.length ? exact.reduce(morePopular) : undefined;
  // not called exactly that: the series is the search cut short ("Dance in
  // the Vampire Bund" for "…: Forgotten Tales", so maybe a spin-off it isn't)
  // or the search is the series cut short ("Chunchu" for "Chunchu: The
  // Genocide Fiend")
  let fit: "exact" | "parent" | "longer" = "exact";
  // the parts the search is the start of: "JoJo's Bizarre Adventure" starts
  // all nine ("…Part 3: Stardust Crusaders"), and the most read is a guess
  const parts = new Set<number>();
  if (!best && !exactOnly && wanted.length >= SHARED_AT_LEAST) {
    let shared = 0;
    for (const m of results) {
      for (const name of namesOf(m)) {
        const t = plain(name);
        if (t.length < SHARED_AT_LEAST) continue;
        if (t.startsWith(wanted) && /^part\d/.test(t.slice(wanted.length)))
          parts.add(m.id);
        // the search is that name plus a subtitle, or that name is the search
        // plus a subtitle
        const fits =
          (wanted.startsWith(t) && t !== wanted) ||
          (t.startsWith(wanted) && subtitleAfter(name, wanted));
        const length = Math.min(t.length, wanted.length);
        // as good a fit as the last: the more popular one
        const better =
          length > shared ||
          (length === shared &&
            best &&
            (m.popularity ?? 0) > (best.popularity ?? 0));
        if (fits && better) {
          shared = length;
          best = m;
          fit = wanted.startsWith(t) ? "parent" : "longer";
        }
      }
    }
  }
  // the start of more than one part's name: no telling which
  if (fit === "longer" && parts.size > 1) best = undefined;
  return best
    ? {
        anilistId: best.id,
        malId: best.idMal,
        name: best.title.english || best.title.romaji || search,
        cover: best.coverImage?.extraLarge || best.coverImage?.large || null,
        fit,
        // every name it goes by, for telling a spin-off from the same series
        // named twice (isNamedFor)
        names: namesOf(best),
      }
    : null;
}

// ---------- the same series, named another way ----------

// letters apart, for "Magic Monsters" and "Magical Monsters"
function editDistance(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 3) return 99;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(
        row[j]! + 1,
        next[j - 1]! + 1,
        row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    row = next;
  }
  return row[b.length]!;
}

// is a book's whole title just this series' name, said another way? Its
// English and romaji titles together ("Animal Academy: Hakobune Hakusho"), or
// one of its names but for a couple of letters ("…Magic Monsters" for
// "…Magical Monsters"). A spin-off's title isn't: "Dance in the Vampire Bund:
// Forgotten Tales" adds words that aren't any of the series' names
export function isNamedFor(title: string, names: string[]) {
  const wanted = plain(title);
  const all = names.map(plain).filter((n) => n.length >= SHARED_AT_LEAST);
  if (all.some((n) => n === wanted)) return true;
  // two letters apart from 12 letters on ("Magic"/"Magical"), a few more on
  // long titles
  const allowed =
    wanted.length >= 12 ? Math.max(2, Math.floor(wanted.length / 15)) : 0;
  if (allowed && all.some((n) => editDistance(n, wanted) <= allowed))
    return true;
  return all.some((a) => all.some((b) => a !== b && wanted === a + b));
}

const NAMES_QUERY = `
  query ($id: Int) {
    Media(id: $id) { isAdult synonyms title { english romaji native } }
  }
`;

// the names a series goes by, for a match that came without them (from the
// shared matches or an older import), by its AniList id: AniList's, else
// MangaBaka's. Throws AniListBusy as searchManga does
export const seriesNames = (
  id: number,
  signal?: AbortSignal,
): Promise<string[] | null> =>
  aniListFirst(
    () => aniListNames(id, signal),
    async () => {
      const hit = await mangaBakaByAniList(id, signal);
      return hit ? namesOf(asCandidate(hit, null)) : null;
    },
    (names) => Boolean(names?.length),
    signal,
  );

async function aniListNames(
  id: number,
  signal?: AbortSignal,
): Promise<string[] | null> {
  const response = await fetch(ANILIST_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query: NAMES_QUERY, variables: { id } }),
    signal,
  }).catch((e: unknown) => {
    if (signal?.aborted) throw e;
    throw new AniListBusy(60, true);
  });
  readLimit(response.headers);
  if (response.status === 429) {
    throw new AniListBusy(Number(response.headers.get("Retry-After")) || 30);
  }
  if (response.status >= 500) throw new AniListBusy(15);
  if (!response.ok) return null;
  const { data } = (await response.json()) as {
    data?: { Media?: MatchCandidate | null };
  };
  return data?.Media ? namesOf(data.Media) : null;
}

// How long to leave between lookups so a long import never runs into a
// limit: AniList's own, from the headers on its last answer. For a minute
// after MangaBaka stood in, at least its 30 searches a minute
const MANGABAKA_GAP_MS = 2100;
let limit = { perMinute: 30, remaining: 30, resetAt: 0 };
export function aniListGapMs() {
  if (limit.remaining <= 1 && limit.resetAt > Date.now())
    return limit.resetAt - Date.now() + 500;
  const aniListGap = Math.ceil(60_000 / Math.max(limit.perMinute, 1)) + 100;
  return Date.now() - leanedOnMangaBaka < 60_000
    ? Math.max(MANGABAKA_GAP_MS, aniListGap)
    : aniListGap;
}
const readLimit = (headers: Headers) => {
  const perMinute = Number(headers.get("X-RateLimit-Limit"));
  const remaining = Number(headers.get("X-RateLimit-Remaining"));
  const reset = Number(headers.get("X-RateLimit-Reset"));
  if (perMinute > 0) {
    limit = {
      perMinute,
      remaining: Number.isFinite(remaining) ? remaining : perMinute,
      resetAt: reset > 0 ? reset * 1000 : 0,
    };
  }
};

export class AniListBusy extends Error {
  waitSeconds: number;
  // no answer came back at all: the stricter limit, or no connection
  unreachable: boolean;
  constructor(waitSeconds: number, unreachable = false) {
    super("AniList asked us to slow down");
    this.waitSeconds = waitSeconds;
    this.unreachable = unreachable;
  }
}

// Every search below sends what was typed through searchForms
// (lib/searchText.ts): full-width letters plain, accents off (AniList finds
// "Fushigi Yugi" but nothing for "Fushigi Yûgi"), and with an apostrophe both
// ' and ’, as AniList matches only the one the publisher used
// `keepOrder`: the most-read retry, whose order is AniList's popularity
export async function eachForm<T>(
  typed: string,
  ask: (form: string) => Promise<T[] | null>,
  nameOf: (item: T) => string,
  keyOf: (item: T) => unknown,
  keepOrder = false,
): Promise<T[]> {
  const forms = searchForms(typed);
  if (forms.length === 1) return (await ask(forms[0]!)) ?? [];
  const settled = await Promise.allSettled(forms.map(ask));
  const answers = settled.flatMap((one) =>
    one.status === "fulfilled" ? [one.value ?? []] : [],
  );
  // one that failed (AniList busy) doesn't sink another's finds; but with
  // nothing found, a failure is the answer, never "not on AniList": the
  // import waits and asks again, and AniList is rested (aniListFirst)
  const failed = settled.find((one) => one.status === "rejected");
  if (failed && !answers.some((list) => list.length))
    throw (failed as PromiseRejectedResult).reason;
  return keepOrder
    ? onceEach(interleaved(answers), keyOf)
    : mergedAnswers(answers, typed, nameOf, keyOf);
}

// how many AniList searches a typed text costs (one per form): an import
// waits that many turns after it, so it keeps to AniList's pace
export const searchCost = (typed: string) => searchForms(typed).length;
// a long vowel the way AniList's romaji often spells it: "Sajō" is "Sajou".
// Only a second try, as plenty are spelt without it ("Tokyo", "Ookami")
const LONG_VOWEL = /[ōôūûŌÔŪÛ]/;
const withLongVowels = (text: string) =>
  text
    .replace(/[ōô]/g, "ou")
    .replace(/[ŌÔ]/g, "Ou")
    .replace(/[ūû]/g, "uu")
    .replace(/[ŪÛ]/g, "Uu");

// one request, its "slow down"s and hiccups thrown as AniListBusy. Null when
// AniList has nothing (404)
async function askAniList<T>(
  query: string,
  variables: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T | null> {
  const response = await fetch(ANILIST_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query, variables }),
    signal,
  }).catch((e: unknown) => {
    if (signal?.aborted) throw e;
    // AniList's stricter "slow down" (a minute) comes without the header that
    // lets a browser read it, so it arrives as a failed request: wait it out
    throw new AniListBusy(60, true);
  });
  readLimit(response.headers);
  if (response.status === 429) {
    throw new AniListBusy(Number(response.headers.get("Retry-After")) || 30);
  }
  if (response.status === 404) return null;
  // AniList having a moment: worth waiting a little, like a "slow down"
  if (response.status >= 500) throw new AniListBusy(15);
  if (!response.ok) throw new Error(`AniList responded ${response.status}`);
  return ((await response.json()) as { data?: T }).data ?? null;
}

// one search, as given
async function searchOnce(
  search: string,
  signal?: AbortSignal,
  novel = false,
): Promise<MatchCandidate[] | null> {
  // accents already off (searchManga): AniList's search finds "Fushigi
  // Yugi" but nothing for "Fushigi Yûgi"
  const data = await askAniList<
    Record<"manga" | "novel", { media: MatchCandidate[] } | null | undefined>
  >(MATCH_QUERY, { search, novel }, signal);
  return (novel ? data?.novel : data?.manga)?.media ?? [];
}

// MangaBaka's matches as AniList's (matchFrom reads both the same): only
// ones with an AniList id, as the import keeps its matches by it
export function asCandidate(
  hit: BakaHit,
  cover: string | null,
): MatchCandidate {
  const titles = titlesOf(hit);
  const own = new Set(
    [titles.english, titles.romaji, titles.native].filter(Boolean),
  );
  return {
    id: aniListIdOf(hit) ?? -hit.id,
    idMal: malIdOf(hit),
    popularity: readersOf(hit),
    isAdult: isAdult(hit),
    synonyms: bakaOtherNames(hit).filter((n) => !own.has(n)),
    title: titles,
    coverImage: cover ? { large: cover } : null,
  };
}

// MangaBaka's top five for a name, manga or light novels. Their covers are
// asked for only when one of them is the series (matchFrom): an import's
// row with no match shouldn't cost an AniList request
async function mangaBakaCandidates(
  search: string,
  signal: AbortSignal | undefined,
  novel: boolean,
  isTheSeries: (found: MatchCandidate[]) => boolean,
): Promise<MatchCandidate[]> {
  const hits = (await searchMangaBaka(search, { limit: 10, signal }))
    .filter((h) => (novel ? h.type === "novel" : isComic(h)))
    .filter((h) => aniListIdOf(h) != null)
    .slice(0, 5);
  const bare = hits.map((h) => asCandidate(h, null));
  if (!isTheSeries(bare)) return bare;
  const covers = await listCovers(hits, signal);
  return hits.map((h) => asCandidate(h, covers.get(h.id) ?? null));
}

// A name's top five, manga or light novels: AniList's when one of them is
// the series (matchFrom), else MangaBaka's. Throws AniListBusy when AniList
// asks to slow down (or can't be reached) and MangaBaka can't stand in
const searchManga = (
  search: string,
  signal?: AbortSignal,
  novel = false,
  exactOnly = false,
): Promise<MatchCandidate[] | null> =>
  aniListFirst<MatchCandidate[] | null>(
    () =>
      eachForm(
        search,
        (form) => searchOnce(form, signal, novel),
        (found) => found.title.english ?? found.title.romaji ?? "",
        (found) => found.id,
      ),
    () =>
      mangaBakaCandidates(searchText(search), signal, novel, (found) =>
        Boolean(matchFrom(search, found, exactOnly)),
      ),
    (found) => Boolean(found && matchFrom(search, found, exactOnly)),
    signal,
  );

const PICK_QUERY = `
  query ($search: String, $sort: [MediaSort] = [SEARCH_MATCH]) {
    Page(perPage: 8) {
      media(search: $search, type: MANGA, sort: $sort) {
        id
        idMal
        format
        isAdult
        title { english romaji }
        startDate { year }
        coverImage { large }
      }
    }
  }
`;

export type SeriesHit = {
  anilistId: number;
  malId: number | null;
  name: string;
  // AniList's other title, when it isn't the one shown
  otherName: string | null;
  year: number | null;
  format: string | null;
  // shown as such, not hidden: some people's books are
  adult: boolean;
  cover: string | null;
};

// what AniList has by a name (MangaBaka's when AniList can't be asked), for
// someone choosing the series themselves (the book import's Edit). Only series with
// an AniList id: the import keeps its matches by it. Throws AniListBusy when
// AniList asks to slow down
export const searchSeries = (
  search: string,
  signal?: AbortSignal,
  // the most read first (a typo's retry, lib/nearMatches.ts)
  popular = false,
): Promise<SeriesHit[]> =>
  aniListFirst(
    () =>
      eachForm(
        search,
        (form) => aniListSeries(form, signal, popular),
        (hit) => hit.name,
        (hit) => hit.anilistId,
        popular,
      ),
    async () => {
      const hits = (
        await searchMangaBaka(searchText(search), {
          limit: 8,
          popular,
          signal,
        })
      )
        // only series the import can keep (an AniList id), with a name to
        // show: a hit with no English or romanised name would be a blank row
        .filter((h) => aniListIdOf(h) != null)
        .filter((h) => {
          const titles = titlesOf(h);
          return Boolean(titles.english || titles.romaji);
        });
      const covers = await listCovers(hits, signal);
      return hits.map((h) => {
        const titles = titlesOf(h);
        const name = titles.english || titles.romaji || "";
        return {
          anilistId: aniListIdOf(h)!,
          malId: malIdOf(h),
          name,
          otherName:
            titles.romaji && plain(titles.romaji) !== plain(name)
              ? titles.romaji
              : null,
          year: yearOf(h),
          format: formatOf(h),
          adult: isAdult(h),
          cover: covers.get(h.id) ?? null,
        };
      });
    },
    () => true,
    signal,
    hasSome,
  );

async function aniListSeries(
  search: string,
  signal?: AbortSignal,
  popular = false,
): Promise<SeriesHit[]> {
  type Media = {
    id: number;
    idMal: number | null;
    format: string | null;
    isAdult?: boolean | null;
    title: { english: string | null; romaji: string | null };
    startDate?: { year: number | null } | null;
    coverImage?: { large?: string | null } | null;
  };
  const data = await askAniList<{ Page?: { media?: Media[] } }>(
    PICK_QUERY,
    {
      search,
      ...(popular ? { sort: ["POPULARITY_DESC"] } : {}),
    },
    signal,
  );
  return (data?.Page?.media ?? []).map((m) => {
    const name = m.title.english || m.title.romaji || "";
    return {
      anilistId: m.id,
      malId: m.idMal,
      name,
      otherName:
        m.title.romaji && plain(m.title.romaji) !== plain(name)
          ? m.title.romaji
          : null,
      year: m.startDate?.year ?? null,
      format: m.format,
      adult: Boolean(m.isAdult),
      cover: m.coverImage?.large ?? null,
    };
  });
}

// the manga (or light novel) a series name most likely is, with its MyAnimeList
// id so the server can fetch its cover and genre. Null when AniList has nothing
// by that name, which for a book app's export usually means it isn't manga
export async function findManga(
  search: string,
  signal?: AbortSignal,
  novel = false,
  // only something called exactly that, not AniList's best guess
  exactOnly = false,
  // the wait before a second search; the import passes its own, which a
  // hidden tab doesn't slow down and Stop cuts short
  wait: (ms: number) => Promise<void> = (ms) =>
    new Promise((done) => setTimeout(done, ms)),
) {
  const results = await searchManga(search, signal, novel, exactOnly);
  const found = matchFrom(search, results ?? [], exactOnly);
  if (found || !LONG_VOWEL.test(search)) return found;
  // nothing by "Sajo": AniList may spell it "Sajou"
  await wait(aniListGapMs());
  if (signal?.aborted) return null;
  const again = await eachForm(
    withLongVowels(search),
    (form) => searchOnce(form, signal, novel),
    (found) => found.title.english ?? found.title.romaji ?? "",
    (found) => found.id,
  );
  return matchFrom(search, again ?? [], exactOnly);
}
