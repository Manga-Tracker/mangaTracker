// AniList's public GraphQL API: free, no key, ~30-90 requests a minute
const ANILIST_URL = "https://graphql.anilist.co";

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
};

// returns [{ id, title, year, cover, genres, tags }], throws on network / rate limit errors
// perPage: the edit form's cover strip shows six; the add page's title
// dropdown lists thirty
// `popular`: the most read first, not the closest names (a typo's retry by
// one of its words, lib/nearMatches.ts)
export async function searchCovers(
  search: string,
  signal?: AbortSignal,
  perPage = 6,
  popular = false,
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
export const plain = (name: string) =>
  name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ûū]/g, "uu")
    .replace(/[ôō]/g, "ou")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFKC")
    .replace(/×/g, "x")
    .replace(/&/g, " and ")
    .replace(/^\s*(the|a|an)\s+/, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");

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
// shared matches or an older import). Throws AniListBusy as searchManga does
export async function seriesNames(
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

// AniList's own limit, from the headers on its last answer: how long to leave
// between lookups so a long import never runs into it
let limit = { perMinute: 30, remaining: 30, resetAt: 0 };
export function aniListGapMs() {
  if (limit.remaining <= 1 && limit.resetAt > Date.now())
    return limit.resetAt - Date.now() + 500;
  return Math.ceil(60_000 / Math.max(limit.perMinute, 1)) + 100;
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

// Latin accents only, so Japanese keeps its voiced marks
const withoutAccents = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFKC");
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

// AniList's top five for a name, manga or light novels. Throws AniListBusy
// when it asks to slow down (or can't be reached)
const searchManga = (
  search: string,
  signal?: AbortSignal,
  novel = false,
): Promise<MatchCandidate[] | null> =>
  searchOnce(withoutAccents(search), signal, novel);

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

// what AniList has by a name, for someone choosing the series themselves (the
// book import's Edit). Throws AniListBusy when it asks to slow down
export async function searchSeries(
  search: string,
  signal?: AbortSignal,
  // the most read first (a typo's retry, lib/nearMatches.ts)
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
      search: withoutAccents(search),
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
  const results = await searchManga(search, signal, novel);
  const found = matchFrom(search, results ?? [], exactOnly);
  if (found || !LONG_VOWEL.test(search)) return found;
  // nothing by "Sajo": AniList may spell it "Sajou"
  await wait(aniListGapMs());
  if (signal?.aborted) return null;
  const again = await searchOnce(
    withoutAccents(withLongVowels(search)),
    signal,
    novel,
  );
  return matchFrom(search, again ?? [], exactOnly);
}
