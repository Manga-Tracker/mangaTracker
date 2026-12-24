// A series' list of volumes: asked of the catalogs, merged into one list,
// saved, and read back for the series page. Part of the price service
// (service.ts lists the parts).
import { annIdOf } from "../models/releaseSources.js";
import { inCrawlerVisit } from "./crawlerVisit.js";
import { warn } from "../util/warn.js";
import { annEntryUrl } from "./sources/ann.js";
import { withoutBanners } from "./animeBanners.js";
import { isHardToFindNew, type NewSightings } from "./hardToFind.js";
import { isRebind } from "./rebinds.js";
import { coverlessOf } from "../models/coversAndSitemap.js";
import {
  editionIsbnsOf,
  editionsOwn,
  reissueOfOldVolume,
} from "./singlesRules.js";
import { runsPastItsEnd, withoutTheNovels } from "./novelsOnMangaPage.js";
import { editionSoldToday, hasReissue } from "./reissue.js";
import {
  recordSwaps,
  trustedSeriesKey,
  trustedVolumesIn,
  withTrustedBooks,
} from "./trustedBooks.js";
import {
  booksByRun,
  noteUnread,
  oneOfEach,
  unreadBooks,
  wholeSeriesBook,
} from "./bookTitles.js";
import { titleVolume } from "./volumeNames.js";
import { hasAnimeAnswer } from "./afterAnime/afterAnime.js";
import { attachNoBookReviews, seriesReviews } from "../reviews/reviews.js";
import { savedBoxSets, setsToShow } from "./boxSetScan.js";
import priceQueries, { type Country } from "../models/priceQueries.js";
import { canadaBoxSetLinks, canadaOfferLink } from "./canada/canadaLinks.js";
import { openLibraryTakes, searchVolumesDetailed } from "./sources/catalog.js";
import { getSeriesInfo, knownSeriesName } from "./sources/anilist.js";
import {
  ownerVolumesOf,
  withOwnerDetails,
  withOwnerSets,
  withOwnerVolumes,
} from "../owner/catalog.js";
import {
  isSingleVolume,
  normalize,
  seriesOf,
  slugify,
} from "./stores/match.js";
import {
  affiliateOfferUrl,
  isAffiliateUrl,
  boxSetLinks,
  storeName,
} from "./stores/storeLinks.js";
import { editionCoverId, warmHardcoverCovers } from "./sources/covers.js";
import { baseName, isNovelName, novelName } from "./lightNovel.js";
import { editionsKey, volumesKey } from "./volumesKey.js";
import { type CatalogBook, type SeriesInfo } from "./types.js";
import {
  googleSeriesVolumes,
  googleVolume,
} from "./sources/googleBooksCatalog.js";
import { notOutYet } from "./preorder.js";
import { inBackground } from "./callLog.js";
import {
  finalKey,
  forgetKnownVolumes,
  seriesVolumesCache,
} from "./seriesCache.js";
import { deliveredCents, isEbayStore } from "./shipping.js";
import { knownDaysOf, withDaysFilled, type KnownDay } from "./volumeDetails.js";

export { FINAL, finalKey } from "./seriesCache.js";

// ---------- series ----------

const SERIES_VOLUMES_FRESH_MS = 12 * 60 * 60 * 1000;
// with a saved list to show, the catalog being down can wait this long before
// anyone sits through asking it again
const SERIES_VOLUMES_RETRY_MS = 10 * 60 * 1000;

// every numbered volume of a series from the free catalog, one ISBN per
// volume number, cached half a day. Never spends a paid price search.
// "incomplete" means a catalog query or a title translation failed for a
// passing reason, so volumes may be missing; such a list is never cached,
// so the next visit tries again
// what's known already plus what the catalog says now, with its version of any
// volume winning. Its answers vary from one search to the next, and a volume it
// happened to leave out this time is still a real volume
export const mergeVolumes = (known: CatalogBook[], found: CatalogBook[]) => {
  const byNumber = new Map(known.map((v) => [v.volume, v]));
  const books = bookIsbns([...known, ...found]);
  for (const v of found) {
    // a book holding several volumes listed as if it were one isn't
    if (!v.inBook && books.has(v.isbn13)) continue;
    const had = byNumber.get(v.volume);
    // a volume sold on its own is never swapped for the book holding it,
    // nor the publisher's edition for a library rebind
    if (v.inBook && had && !had.inBook) continue;
    if (had && isRebind(v.isbn13) && !isRebind(had.isbn13)) continue;
    // nor the printed book for its digital edition
    if (had && v.ebook && !had.ebook) continue;
    // a release date already known isn't lost to an answer without one
    byNumber.set(
      v.volume,
      had?.published && !v.published && had.isbn13 === v.isbn13
        ? { ...v, published: had.published }
        : v,
    );
  }
  return [...byNumber.values()].sort(
    (a, b) => (a.volume ?? 0) - (b.volume ?? 0),
  );
};

// ---------- one list from several answers ----------

// library rebinds and the like, which the publisher's own edition always
// beats (rebinds.ts has the list)
export { isRebind };
// A series' volumes nearly all come from one publisher, so nearly all their
// ISBNs start alike (Hunter x Hunter's: 978-1-4215 and 978-1-5911, VIZ's).
// One whose ISBN starts like no other volume's is most likely not the
// publisher's book at all: a print-on-demand copy, a library rebind whose
// prefix isn't in REBIND, or a different book a catalog filed under the
// series' name (Hunter x Hunter 13, 14 and 27 were those three, with no
// cover and, for 27, no price). Such a volume is treated as a rebind is:
// another edition of it is preferred, and it's looked up again.
//
// Only said when the series clearly has a publisher: eight volumes or more,
// four in five of them under prefixes that at least three volumes share.
// The newest volume is never odd: a publisher's new prefix starts there.
// A volume wrongly called odd costs a lookup and keeps its place; nothing
// is dropped on this rule alone
const ODD_FROM_VOLUMES = 8;
const HOUSE_FROM_VOLUMES = 3;
const HOUSE_SHARE = 0.8;
// the start of an ISBN, as far as tells publishers apart: 978 and four more
const startOf = (isbn13: string) => isbn13.trim().slice(0, 7);
export function publisherCheck(
  volumes: Pick<CatalogBook, "isbn13" | "volume">[],
) {
  const counts = new Map<string, number>();
  for (const v of volumes)
    counts.set(startOf(v.isbn13), (counts.get(startOf(v.isbn13)) ?? 0) + 1);
  const house = new Set(
    [...counts].filter(([, n]) => n >= HOUSE_FROM_VOLUMES).map(([p]) => p),
  );
  const inHouse = volumes.filter((v) => house.has(startOf(v.isbn13))).length;
  const clear =
    volumes.length >= ODD_FROM_VOLUMES &&
    inHouse / volumes.length >= HOUSE_SHARE;
  const newest = Math.max(...volumes.map((v) => v.volume ?? 0));
  const odd = new Set(
    clear
      ? volumes
          .filter(
            (v) => counts.get(startOf(v.isbn13)) === 1 && v.volume !== newest,
          )
          .map((v) => v.isbn13.trim())
      : [],
  );
  return {
    // the volumes that look like another publisher's
    odd,
    // whether an edition is one of the series' publisher's (always, for a
    // series with no clear publisher)
    fits: (isbn13: string) => !clear || house.has(startOf(isbn13)),
  };
}

// the edition a volume should be listed under: a lone volume over a book
// holding it, the publisher's over a rebind, the printed over the digital
const betterEdition = (had: CatalogBook, v: CatalogBook) =>
  (had.inBook && !v.inBook) ||
  (isRebind(had.isbn13) && !isRebind(v.isbn13) && !v.inBook) ||
  // the printed book over the digital edition of the same volume
  (Boolean(had.ebook) && !v.ebook && !v.inBook && !isRebind(v.isbn13));

// the ISBNs of books holding several volumes ("Vinland Saga, Book 6")
const bookIsbns = (volumes: CatalogBook[]) =>
  new Set(volumes.filter((v) => v.inBook).map((v) => v.isbn13));

// a volume found again, under another name or by another catalog, into the
// list being built. The first answer for a number stays, except that a volume
// sold on its own beats a book holding it. A listing whose ISBN is such a book
// (Google Books calls Vinland Saga's Book 6 "Vinland Saga 6"), or that's
// already in the list under another number, isn't a volume of its own. A
// release date the kept one lacks is taken from the same ISBN, or noted
function addVolume(
  byNumber: Map<number | null, CatalogBook>,
  v: CatalogBook,
  books: Set<string>,
  datedElsewhere: Map<number | null, string>,
) {
  // a series sold as books holding several volumes (Vinland Saga in English)
  // takes no lone volumes from other answers: Google Books lists its books
  // as "Vinland Saga 12", under ISBNs Open Library doesn't use
  if (!v.inBook && books.size > 0) return;
  if (
    !v.inBook &&
    [...byNumber.values()].some(
      (b) => b.isbn13 === v.isbn13 && b.volume !== v.volume,
    )
  )
    return;
  const had = byNumber.get(v.volume);
  if (!had || betterEdition(had, v)) byNumber.set(v.volume, v);
  else if (v.published && !had.published) {
    if (had.isbn13 === v.isbn13)
      byNumber.set(v.volume, { ...had, published: v.published });
    else datedElsewhere.set(v.volume, v.published);
  }
}

// the catalogs can give an upcoming volume different ISBNs: its date still
// says it's a preorder. The last few volumes only: an old volume's special
// edition coming out later must never make the volume itself look unreleased
function adoptUpcomingDates(
  byNumber: Map<number | null, CatalogBook>,
  datedElsewhere: Map<number | null, string>,
) {
  const newest = Math.max(0, ...[...byNumber.keys()].map(Number));
  for (const [n, date] of datedElsewhere) {
    const had = byNumber.get(n);
    if (
      had &&
      !had.published &&
      n != null &&
      n >= newest - 2 &&
      notOutYet(date)
    )
      byNumber.set(n, { ...had, published: date });
  }
}

// Open Library often can't say which format a book is: the Shield Hero novels
// are filed as "Comics & graphic novels", like the manga. Length can: light
// novels run about 230 to 400 pages, manga volumes about 130 to 200. Only
// used for a series that has both, so a long manga with no novel (Vinland
// Saga's 450-page hardcovers) is never touched
const NOVEL_PAGES = 230;
// a manga "volume" this long is an omnibus holding three: single volumes run
// about 130 to 250 pages, a 3-in-1 about 580 to 630. Light novels are left
// alone, some of them run long
const OMNIBUS_PAGES = 500;
export const isOmnibusLength = (v: Pick<CatalogBook, "pages" | "inBook">) =>
  !v.inBook && (v.pages ?? 0) >= OMNIBUS_PAGES;
// Or it says so itself: "Hunter x Hunter (3-in-1 Edition), Vol. 2" has no
// page count on file, and was listed as volume 2. Only "2-in-1" and
// "3-in-1": those are always single volumes collected again, where a
// series can come out as an "omnibus" and nothing else
const SAYS_SEVERAL_IN_ONE = /\b[2-5]\s*-?\s*in\s*-?\s*1\b/i;
export const isOmnibus = (v: Pick<CatalogBook, "pages" | "inBook" | "title">) =>
  isOmnibusLength(v) || SAYS_SEVERAL_IN_ONE.test(v.title);
const isLong = (v: CatalogBook) => (v.pages ?? 0) >= NOVEL_PAGES && !v.comic;

// a light novel by exactly this name. AniList's search answers almost any
// name with some novel ("Berserk" -> Berserk: The Flame Dragon Knight), and
// treating that as Berserk's own would drop its long volumes from the manga.
// AniList's word only: MangaBaka knows novels AniList doesn't, and a manhwa's
// print volumes run 240 pages, so its answer took Omniscient Reader's
// vols. 5-9 off the manga's list
const sameSeries = (a: string, b: string) => seriesOf(a) === seriesOf(b);
async function hasLightNovel(name: string) {
  const info = await getSeriesInfo(novelName(name), {
    aniListOnly: true,
  }).catch(() => null);
  if (!info || info.source === "mangabaka") return false;
  return [info.name, ...info.altNames].some((n) =>
    sameSeries(baseName(n), name),
  );
}

// searchAs: look the series up by another name and file what's found under
// `name`: its Japanese one ("ヴィンランド・サガ"), which Open Library files some
// US editions under. google: ask Google Books instead of Open Library (new and
// upcoming volumes), kept for days so its 1,000 free lookups a day go far.
// Each saved apart from the English lookup
const GOOGLE_VOLUMES_FRESH_MS = 3 * 24 * 60 * 60 * 1000;
type SavedList = {
  at: number;
  volumes: CatalogBook[];
  // (in memory only: lookUpSeriesVolumes)
  standIns?: CatalogBook[];
};
// When the ways of reading a book's title last grew (bookTitles.ts): a
// search saved as finding nothing before then is asked again at once, so a
// series whose books couldn't be read isn't empty for another half day.
// Always a moment already past. Not Google's: its lookups a day are few, and
// Open Library has these books
export const TITLES_READ_FROM = Date.UTC(2026, 11, 24, 7, 22);
const emptyFromBefore = (saved: SavedList, google: boolean) =>
  !google && !saved.volumes.length && saved.at < TITLES_READ_FROM;
// whether a saved answer can be used as it is: young enough, and not such
// an empty one
export const savedStillGood = (
  saved: SavedList,
  freshFor: number,
  google: boolean,
  now = Date.now(),
) => now - saved.at < freshFor && !emptyFromBefore(saved, google);

// where a lookup's answer is saved: each kind of lookup apart
// (the author's-title search has its own: it runs beside the Japanese-name
// one, and sharing would leave one of them never asked)
export function listKey(
  name: string,
  searchAs: string | undefined,
  google: boolean,
  byAuthor = false,
) {
  if (searchAs && byAuthor) return `${volumesKey(name)}:author`;
  if (searchAs) return `${volumesKey(name)}:native`;
  if (google) return `${volumesKey(name)}:google`;
  return volumesKey(name);
}
export async function seriesVolumes(
  name: string,
  {
    searchAs,
    byAuthor = false,
    google = false,
    alsoTitled = [],
    hasPage = false,
    besides = google || Boolean(searchAs),
  }: {
    searchAs?: string;
    // searchAs is "<author>'s <name>" (authorTitle): saved apart
    byAuthor?: boolean;
    google?: boolean;
    alsoTitled?: string[];
    // the series already has a whole page saved (finalKey): a visitor is
    // never kept waiting on a search that found nothing last time
    hasPage?: boolean;
    // asked besides the series' own name: one never looked up before doesn't
    // hold up a page there already is, either
    besides?: boolean;
  } = {},
): Promise<VolumeList> {
  const key = listKey(name, searchAs, google, byAuthor);
  const freshFor = google ? GOOGLE_VOLUMES_FRESH_MS : SERIES_VOLUMES_FRESH_MS;
  // memory first, then the database, which outlives a restart. A database
  // problem just means asking the catalog
  const hit: SavedList | null =
    seriesVolumesCache.get(key) ??
    (await priceQueries.getSeriesVolumes(key).catch((e: Error) => {
      console.error("Couldn't read saved series volumes:", e.message);
      return null;
    }));
  // (its stand-ins: only a list still in memory has them)
  const standIns = hit?.standIns?.length ? { standIns: hit.standIns } : {};
  if (hit && savedStillGood(hit, freshFor, google)) {
    seriesVolumesCache.set(key, hit);
    return { volumes: hit.volumes, incomplete: false, ...standIns };
  }
  // a search engine: what's saved, even past its time, and no lookup
  // behind it. Nothing saved goes ahead as skipped, so the page's saved list
  // stands in and nothing is saved over it (askEveryCatalog)
  if (inCrawlerVisit())
    return hit
      ? {
          volumes: hit.volumes.filter(
            (v) => isNovelName(name) || !isOmnibus(v),
          ),
          incomplete: false,
          ...standIns,
        }
      : { volumes: [], incomplete: false, skipped: true };
  const lookUp = () =>
    lookUpSeriesVolumes(
      name,
      { searchAs, google, alsoTitled, byAuthor },
      key,
      hit,
      freshFor,
    ).then((result) => remember(key, result));
  const lookUpBehindThePage = () => {
    if (rebuilding.has(key) || failedLately(key)) return;
    rebuilding.set(
      key,
      lookUp()
        .catch((e: Error) =>
          console.error("series volume rebuild failed:", e.message),
        )
        .finally(() => rebuilding.delete(key)),
    );
  };
  // past its time but there: shown now, looked up again in the background.
  // A rebuild takes the catalogs 10 to 30 seconds, which a visitor (or a
  // search engine) shouldn't sit through twice a day per series. One that
  // found nothing counts too when the series has a page: most other names
  // find nothing (Shingeki no Kyojin), and each used to be waited for again
  // every 12 hours
  if (hit && (hit.volumes.length || hasPage)) {
    lookUpBehindThePage();
    return {
      volumes: hit.volumes.filter((v) => isNovelName(name) || !isOmnibus(v)),
      incomplete: false,
      ...standIns,
    };
  }
  // one that came back incomplete a moment ago: that answer again, rather
  // than another 10 to 20 seconds that would end the same way
  const failed = failedLately(key);
  if (failed) return failed;
  // never looked up: the page goes ahead on the list it has saved
  // (askEveryCatalog), and has this one's answer on the next visit
  if (!hit && hasPage && besides) {
    lookUpBehindThePage();
    return { volumes: [], incomplete: false, skipped: true };
  }
  return lookUp();
}

// A lookup that came back incomplete (a catalog refused, or Google's day
// ran out) isn't saved, so every visit used to look it up again: Blue
// Period was asked 11 times in a row while Google was out. Its answer is
// kept for half an hour instead, and no rebuild starts meanwhile.
//
// A background job's failure is kept apart, and only the background goes by
// it: it can fail just because the background's share of Google is used up,
// and visitors may still ask. It used to be kept nowhere, so each volume a
// job priced asked about its series again (1,400 lookups turned away in a
// day, the same few series over and over). Now the job waits an hour, then
// twice as long each time it fails again, up to 12 hours. Any lookup that
// works clears it. A lookup that failed with a saved list to fall back on
// counts too (retryLater): the list is shown as it was, but for a job it's
// still a failure
//
// A catalog that only stumbled (a timeout, a 503) is asked again after a
// minute: the page says "it usually works on the next try", and for half an
// hour its Try again button got the same failure back without asking. One
// asking us to wait, or with its line backed up, still gets its half hour;
// so does Google, whose every try counts against its day
const RETRY_INCOMPLETE_MS = 30 * 60 * 1000;
const RETRY_STUMBLE_MS = 60 * 1000;
const BACKGROUND_RETRY_FIRST_MS = 60 * 60 * 1000;
const BACKGROUND_RETRY_MOST_MS = 12 * 60 * 60 * 1000;
export const backgroundRetryMs = (fails: number) =>
  Math.min(
    BACKGROUND_RETRY_FIRST_MS * 2 ** (fails - 1),
    BACKGROUND_RETRY_MOST_MS,
  );
const KEEP_AT_MOST = 2000;

type LookUp = {
  volumes: CatalogBook[];
  incomplete: boolean;
  // the catalogs failed, and a saved list stood in (lookUpSeriesVolumes)
  retryLater?: boolean;
  // every failure was a passing one (RETRY_STUMBLE_MS)
  stumbled?: boolean;
  // books that can stand in for the series' volumes when no numbered one is
  // found anywhere (bookTitles.ts), and titles nothing could be read from
  standIns?: CatalogBook[];
  unread?: string[];
};
const incompleteLately = new Map<string, { at: number; result: LookUp }>();
const backgroundFailures = new Map<
  string,
  { fails: number; until: number; result: LookUp }
>();

// a map that keeps its newest entries: the oldest goes first
function keep<T>(map: Map<string, T>, key: string, value: T) {
  map.delete(key);
  map.set(key, value);
  if (map.size > KEEP_AT_MOST) map.delete(map.keys().next().value!);
}

export function failedLately(
  key: string,
  now = Date.now(),
  background = inBackground(),
) {
  const kept = incompleteLately.get(key);
  const wait = kept?.result.stumbled ? RETRY_STUMBLE_MS : RETRY_INCOMPLETE_MS;
  if (kept && now - kept.at < wait) return kept.result;
  if (!background) return null;
  const failing = backgroundFailures.get(key);
  return failing && now < failing.until ? failing.result : null;
}

export function remember(
  key: string,
  result: LookUp,
  now = Date.now(),
  background = inBackground(),
) {
  const failed = result.incomplete || result.retryLater;
  if (!failed) {
    incompleteLately.delete(key);
    backgroundFailures.delete(key);
  } else if (background) {
    const fails = (backgroundFailures.get(key)?.fails ?? 0) + 1;
    keep(backgroundFailures, key, {
      fails,
      until: now + backgroundRetryMs(fails),
      result,
    });
  } else if (result.incomplete) {
    keep(incompleteLately, key, { at: now, result });
  }
  return result;
}
export const forgetFailedLookups = () => {
  incompleteLately.clear();
  backgroundFailures.clear();
};

// series lists being looked up again in the background, one at a time each
const rebuilding = new Map<string, Promise<unknown>>();

// every list being looked up again right now, finished. For the background
// refresh (seriesFiller.ts): it opens a series to set these off, waits here,
// and opens it again to save what they found
export const rebuildsDone = () => Promise.all([...rebuilding.values()]);

// what to search Open Library for. The plain name finds more, the quoted
// title is more precise; the answers are merged. A light novel's editions
// mostly go by the manga's name ("Overlord, Vol. 3"), so the quoted one is
// the base name either way. A novel also gets "<name> novel": "… Light Novel"
// alone can come back as junk (Solo Leveling's did), yet it finds some the
// other misses (two of Spice & Wolf's). One Open Library refuses as too
// short is left out: "X" is found by its quoted title alone
export function catalogQueries(name: string, searchAs: string | undefined) {
  if (searchAs) return [searchAs].filter(openLibraryTakes);
  const quotedTitle = `title:"${baseName(name).replace(/"/g, "")}"`;
  const queries = isNovelName(name)
    ? [name, `${baseName(name)} novel`, quotedTitle]
    : [name, quotedTitle];
  return queries.filter(openLibraryTakes);
}

const EXPECTED_HITCH = /used up|responded 429|slow down|waiting before/i;
// a failure that says to wait, not to try again
const SAYS_WAIT = /used up|responded 429|slow down|waiting before|backed up/i;

// asks Google Books, or Open Library with each query, and gathers the books.
// Long runners can have 100+ volumes
async function askCatalog(name: string, queries: string[], google: boolean) {
  const searches = google
    ? [
        googleSeriesVolumes(name).then((books) => ({
          books,
          degraded: false,
        })),
      ]
    : queries.map((query) =>
        searchVolumesDetailed(query, {
          max: 250,
          timeoutMs: 20000,
          seriesName: name,
        }),
      );
  const results = await Promise.allSettled(searches);

  const books: CatalogBook[] = [];
  const failures: string[] = [];
  // a title this lookup couldn't translate right now
  let untranslated = false;
  for (const result of results) {
    if (result.status === "rejected") {
      failures.push((result.reason as Error)?.message ?? "unknown error");
      continue;
    }
    books.push(...result.value.books);
    if (result.value.degraded) untranslated = true;
  }
  // one line a lookup, with which series, so a refusal (Open Library's 422)
  // can be looked into: "(2 of 3 searches)"
  // a catalog only asking us to wait (Google's day used up, a 429) is a
  // warning; anything else is an error worth reading
  if (failures.length)
    (failures.every((f) => EXPECTED_HITCH.test(f)) ? warn : console.error)(
      `series volume lookup failed for ${name}: ${[...new Set(failures)].join("; ")} (${failures.length} of ${results.length} searches)`,
    );
  return {
    books,
    anyFailed: failures.length > 0,
    untranslated,
    // (a title not translated, or a work's editions not read, is a stumble
    // too: neither is kept waiting longer than a minute by its own source)
    stumbled: !google && !failures.some((f) => SAYS_WAIT.test(f)),
  };
}

// A publisher can put both of a series' names in a title at once: Seven
// Seas' Chinese novels and comics are "Grandmaster of Demonic Cultivation:
// Mo Dao Zu Shi (Novel) Vol. 1". Read plainly that's a series called
// "Grandmaster of Demonic Cultivation: Mo Dao Zu Shi", which nobody's shelf
// has, so its books were all left out. These are the names such a title
// would give: the English name, a colon, and another of its names (the
// romanised one first). A novel's are the novel's
export function joinedNamesOf(name: string, info: SeriesInfo | null) {
  if (!info) return [];
  const english = [baseName(name), baseName(info.name ?? "")].filter(Boolean);
  const others = info.altNames.slice(0, 3).map(baseName).filter(Boolean);
  const joined = english.flatMap((first) =>
    others
      .filter((other) => seriesOf(other) !== seriesOf(first))
      .map((other) => `${first}: ${other}`),
  );
  return [...new Set(joined)].map((title) =>
    isNovelName(name) ? novelName(title) : title,
  );
}

// the books that are single volumes of this series, one for each number
export function volumesOfSeries(
  found: CatalogBook[],
  name: string,
  // the manga's series has a light novel too
  hasNovel: boolean,
  // other names a book of this series can carry in its title (joinedNamesOf)
  alsoTitled: string[] = [],
  // only books titled by one of those other names
  onlyAlsoTitled = false,
) {
  const isNovel = isNovelName(name);
  const series = seriesOf(name);
  const alsoSeries = new Set(alsoTitled.map(seriesOf));
  const baseSeries = seriesOf(baseName(name));

  const byNumber = new Map<number | null, CatalogBook>();
  // dates given a volume under another ISBN than the one kept
  const datedElsewhere = new Map<number | null, string>();
  const books = bookIsbns(found);
  for (const book of found) {
    let v = book;
    // a long book under the manga's name is the novel's: a novel's list
    // takes it under its own name, a manga's list leaves it out
    const isUnmarkedNovel =
      seriesOf(v.title) === baseSeries && v.volume !== null && isLong(v);
    if (isNovel && isUnmarkedNovel)
      v = { ...v, title: `${name}, Vol. ${v.volume}` };
    if (!isNovel && hasNovel && isUnmarkedNovel) continue;
    // titled by both its names at once: this series' book, under its name
    const underOtherName =
      v.volume !== null && alsoSeries.has(seriesOf(v.title));
    if (onlyAlsoTitled && !underOtherName) continue;
    if (underOtherName) v = { ...v, title: `${name}, Vol. ${v.volume}` };

    if (seriesOf(v.title) !== series || v.volume === null) continue;
    // "Kaiju No. 8" alone is the series, not its eighth volume
    if (normalize(v.title) === normalize(name)) continue;
    // a set is only ever sold as a set, so it can't stand in for one volume
    if (!isSingleVolume(v.title)) continue;
    // nor a 3-in-1 omnibus numbered like one ("One Piece, Vol. 5 (It's All
    // Right!!! / Instinct / Straight Ahead!!!)", 584 pages): its price and
    // cover aren't the volume's
    if (!isNovel && isOmnibus(v)) continue;
    addVolume(byNumber, v, books, datedElsewhere);
  }
  adoptUpcomingDates(byNumber, datedElsewhere);
  return [...byNumber.values()];
}

// the books of an answer that can stand in for the series' volumes: those
// named by the volumes they hold, or else the one book a short manga is
// sold whole in (bookTitles.ts)
async function standInsFor(
  found: CatalogBook[],
  name: string,
  alsoTitled: string[],
  byAuthor: boolean,
  hasNovel: boolean,
  // the search found numbered volumes: no need to look for its one book
  hasVolumes: boolean,
) {
  // (the author's-title search keeps only books titled that way)
  const runs = booksByRun(
    found,
    name,
    byAuthor ? alsoTitled : [name, ...alsoTitled],
  );
  if (runs.length || byAuthor || hasVolumes || !found.length) return runs;
  const info = await getSeriesInfo(name).catch(() => null);
  return wholeSeriesBook(found, name, info, hasNovel);
}

// asks a catalog for a series' volumes, merges the answer into the saved
// list, and saves it. When the catalog fails, a saved list covers for it and
// the catalog gets another go soon; with nothing saved, the list is marked
// incomplete
async function lookUpSeriesVolumes(
  name: string,
  {
    searchAs,
    google = false,
    alsoTitled = [],
    byAuthor = false,
  }: {
    searchAs?: string;
    google?: boolean;
    alsoTitled?: string[];
    byAuthor?: boolean;
  },
  key: string,
  saved: SavedList | null,
  freshFor: number,
): Promise<LookUp> {
  const isNovel = isNovelName(name);
  const [answer, hasNovel] = await Promise.all([
    askCatalog(name, catalogQueries(name, searchAs), google),
    // a manga whose series has a novel too: its long books are the novel's
    isNovel ? Promise.resolve(true) : hasLightNovel(name),
  ]);
  // lists saved before the omnibus rule lose theirs too. And a novel's list
  // loses any book the catalog now says is a comic: saved from before
  // "(The Comic / Manhua)" was read as one (catalog.ts saysComic)
  const comics = new Set(
    answer.books.filter((b) => b.comic).map((b) => b.isbn13),
  );
  const savedVolumes = (saved?.volumes ?? []).filter((v) =>
    isNovel ? !comics.has(v.isbn13) : !isOmnibus(v),
  );
  const volumes = mergeVolumes(
    savedVolumes,
    // (the author's-title search keeps only books titled that way: a plain
    // "Vagabond, Volume 3" it turns up is some other seller's listing)
    volumesOfSeries(answer.books, name, hasNovel, alsoTitled, byAuthor),
  );

  // No numbered volume: its books may be named another way (two volumes to
  // a book, or the whole of it in one). They stand in only if the page ends
  // up with no numbered volume from anywhere (getSeriesWithVolumes), so they
  // are never saved here as the series' volumes
  const standIns = await standInsFor(
    answer.books,
    name,
    alsoTitled,
    byAuthor,
    hasNovel,
    volumes.length > 0,
  );
  const titles =
    volumes.length || standIns.length ? [] : unreadBooks(answer.books, name);
  // "nothing" would be wrong for a search with such books: it's kept in
  // memory only, and asked again after a restart
  const notNothing = !volumes.length && (standIns.length || titles.length);
  const more = {
    ...(standIns.length ? { standIns } : {}),
    ...(titles.length ? { unread: titles } : {}),
  };

  const catalogHadTrouble = answer.anyFailed || answer.untranslated;
  if (catalogHadTrouble) {
    if (!saved?.volumes.length)
      return {
        volumes,
        incomplete: true,
        ...(answer.stumbled ? { stumbled: true } : {}),
        ...more,
      };
    // kept as it was, and timed to go stale again after the retry wait
    const at = Date.now() - freshFor + SERIES_VOLUMES_RETRY_MS;
    seriesVolumesCache.set(key, { at, volumes: saved.volumes });
    return { volumes, incomplete: false, retryLater: true };
  }

  seriesVolumesCache.set(key, {
    at: Date.now(),
    volumes,
    ...(standIns.length ? { standIns } : {}),
  });
  // an empty answer is saved too: every other name a series goes by would
  // otherwise be asked about again after each restart (but see notNothing:
  // the page's own saved list has such a series' books)
  await (
    notNothing
      ? priceQueries.forgetSeriesVolumes(key)
      : priceQueries.saveSeriesVolumes(key, volumes)
  ).catch((e: Error) =>
    console.error("Couldn't save series volumes:", e.message),
  );
  // oldest out first, so the cache can't grow without end
  if (seriesVolumesCache.size > 500) {
    seriesVolumesCache.delete(seriesVolumesCache.keys().next().value!);
  }
  return { volumes, incomplete: false, ...more };
}

const JAPANESE_SCRIPT = /[\u3040-ヿ㐀-鿿]/;

// Is this other name a sequel sold in English as a series of its own: the
// name plus a short tag ("Dragon Ball Z", "Dragonball GT")? AniList lists
// Dragon Ball Z among Dragon Ball's names (Japan publishes them as one run),
// but in English Dragon Ball Z starts again at vol. 1, so its vols. 17 to 26
// filled Dragon Ball's list as if they were Dragon Ball's
const SEQUEL_TAG = /^[a-z0-9]{1,3}$/;
export function isSequelName(name: string, other: string) {
  const words = seriesOf(other).split(" ");
  const tag = words.pop() ?? "";
  // spaces don't count: "Dragonball Z" is Dragon Ball's too. The tag is a
  // word of its own, so "Haikyuu" isn't "Haikyu" plus "u"
  const squeezed = (text: string) => text.replace(/\s+/g, "");
  return (
    words.length > 0 &&
    SEQUEL_TAG.test(tag) &&
    squeezed(words.join(" ")) === squeezed(seriesOf(name))
  );
}

// The author's-title search is asked only where it can help, since most
// series' English books aren't titled so: a series with no page yet, one
// with fewer volumes than AniList counts (or than its highest number), or
// one this search has found books for before (they'd go if it stopped)
async function needsAuthorSearch(
  name: string,
  byAuthor: string,
  info: SeriesInfo | null,
  page: CatalogBook[],
) {
  const numbers = new Set(
    page.flatMap((v) => (v.volume === null ? [] : [v.volume])),
  );
  if (!numbers.size) return true;
  const wanted = info?.volumes ?? Math.max(...numbers);
  if (numbers.size < wanted) return true;
  const key = listKey(name, byAuthor, false, true);
  const sizes = await priceQueries.getSavedListSizes([key]).catch(() => null);
  return (sizes?.get(key)?.size ?? 0) > 0;
}

// "Naoki Urasawa's Monster": the series' name after its first author's,
// as some English editions are titled. None without an author in English
// letters, or for a name that already says it
export function authorTitle(
  name: string,
  info: Pick<SeriesInfo, "authors"> | null,
) {
  const author = info?.authors?.[0]?.trim();
  if (!author || !/^[\p{Script=Latin}\s.'-]+$/u.test(author)) return null;
  if (seriesOf(name).includes(seriesOf(author))) return null;
  return `${author}'s ${name}`;
}

// AniList's official English name plus up to three other English names,
// skipping any that are the link's own name, or a sequel's (isSequelName)
const otherNamesFor = (name: string, info: SeriesInfo | null) => {
  const seen = new Set([seriesOf(name)]);
  return [info?.name, ...(info?.altNames ?? []).slice(0, 3)].filter(
    (alt): alt is string => {
      if (!alt || seen.has(seriesOf(alt))) return false;
      if (isSequelName(info?.name || name, alt)) return false;
      seen.add(seriesOf(alt));
      return true;
    },
  );
};

// ---------- volumes the series searches missed ----------

// numbered gaps below the highest known volume, and volumes whose only
// edition is a library rebind, asked for one at a time (googleVolume). A
// series asks about a few a day, in turn, and what's found is saved and kept,
// so its gaps close over the days; the site asks a capped number a day, out
// of Google Books' ~1,000
const GAPS_PER_SERIES = 8;
const GAP_LOOKUPS_A_DAY = 150;
const GAPS_ASKED_MS = 24 * 60 * 60 * 1000;
const gapDay = () => new Date().toISOString().slice(0, 10);

export async function gapVolumes(
  name: string,
  byNumber: Map<number | null, CatalogBook>,
  // the series' publisher, as its volumes show it (publisherCheck)
  publisher: ReturnType<typeof publisherCheck>,
  // the numbers its trusted books fill (trustedBooks.ts trustedVolumesIn):
  // never asked of Google
  trustedFill: () => Promise<Set<number>> = async () => new Set(),
): Promise<CatalogBook[]> {
  const key = `${volumesKey(name)}:gaps`;
  const saved = await priceQueries.getSeriesVolumes(key).catch(() => null);
  const had = saved?.volumes ?? [];
  // asked at most once a day; what was found is kept and added to
  if (saved && Date.now() - saved.at < GAPS_ASKED_MS) return had;
  const numbers = [...byNumber.keys()].filter(
    (n): n is number => n != null && Number.isInteger(n) && n >= 1,
  );
  const highest = Math.max(0, ...numbers);
  const known = new Set(had.map((b) => titleVolume(b.title)));
  const gaps: number[] = [];
  for (let n = 1; n <= highest; n++) {
    const was = byNumber.get(n);
    // a rebind, a digital edition, or another publisher's by the look of it
    const isSuspect =
      was &&
      (isRebind(was.isbn13) ||
        Boolean(was.ebook) ||
        publisher.odd.has(was.isbn13.trim()));
    if ((!was || isSuspect) && !known.has(n)) gaps.push(n);
  }
  if (!gaps.length) return had;
  // (asked only now, with gaps to ask about: a list with none reads nothing
  // more. Failing, every gap is asked as before)
  const filled = await trustedFill().catch(() => new Set<number>());
  const open = gaps.filter((n) => !filled.has(n));
  // (every gap filled: still marked asked today, so the check above isn't
  // made again on every build of the list)
  if (!open.length) {
    await priceQueries.saveSeriesVolumes(key, had).catch(() => {});
    return had;
  }
  gaps.length = 0;
  gaps.push(...open);
  // a few a day, in turn, so a long series with many gaps (Detective Conan)
  // is worked through over the days rather than asking the same ones again
  const day = gapDay();
  const turn = Math.floor(Date.parse(day) / 86_400_000);
  const start = (turn * GAPS_PER_SERIES) % gaps.length;
  const wanted = [...gaps.slice(start), ...gaps.slice(0, start)].slice(
    0,
    GAPS_PER_SERIES,
  );
  const found: CatalogBook[] = [...had];
  for (const n of wanted) {
    const allowed = await priceQueries
      .claimApiCall(`gbgap:${day}`, GAP_LOOKUPS_A_DAY, `${day.slice(0, 7)}-01`)
      .catch(() => false);
    // the day's share used: what was found so far, asked again another day
    if (!allowed) break;
    // never a rebind, nor a copy from another publisher than the series'
    const book = await googleVolume(
      name,
      n,
      undefined,
      (isbn13) => isRebind(isbn13) || !publisher.fits(isbn13),
    ).catch(() => null);
    if (book && !isRebind(book.isbn13) && !isOmnibus(book))
      found.push({ ...book, title: `${name}, Vol. ${n}` });
  }
  await priceQueries.saveSeriesVolumes(key, found).catch(() => {});
  return found;
}

// ---------- one list for the whole site ----------

// The series page's list is the careful one: every catalog's answer merged,
// the publisher's edition over a rebind or UK printing, gaps filled, no
// 3-in-1 standing in for a volume. It's saved as it's built, and the shelf
// tools (collector/shelfSeries.ts), the index, sitemap, fillers and link
// previews (knownVolumesBySeries) all read that one list, so they can't
// disagree with the page about which book is vol. 8. A series whose page
// hasn't been built since this was added falls back to the raw lists
const FINAL_RESAVE_MS = 24 * 60 * 60 * 1000;
const finalSaved = new Map<string, { sign: string; at: number }>();
function saveFinalList(name: string, volumes: CatalogBook[]) {
  if (!volumes.length) return;
  const key = finalKey(name);
  const sign = volumes
    .map((v) => `${v.volume}:${v.isbn13.trim()}:${v.published ?? ""}`)
    .join("|");
  const was = finalSaved.get(key);
  if (was?.sign === sign && Date.now() - was.at < FINAL_RESAVE_MS) return;
  finalSaved.set(key, { sign, at: Date.now() });
  if (finalSaved.size > 5000)
    finalSaved.delete(finalSaved.keys().next().value!);
  priceQueries
    .saveSeriesVolumes(key, volumes)
    .then(forgetKnownVolumes)
    .catch(() => finalSaved.delete(key));
}

// A novel AniList doesn't list (most Chinese and Korean ones) still goes by
// its comic's names: "Grandmaster of Demonic Cultivation Light Novel" is
// sold as "Grandmaster of Demonic Cultivation: Mo Dao Zu Shi (Novel)", the
// comic's full name. So its comic's names, as a novel's, are where its
// volumes are looked for. Only for finding volumes: the page shows no
// AniList details that are really the comic's. The comic has to be this
// series by name (its name, another of its names, or its name, a colon and
// more), never AniList's loose first guess
export function novelNamesFromComic(
  name: string,
  comic: SeriesInfo | null,
): SeriesInfo | null {
  if (!comic || !isNovelName(name)) return null;
  const base = baseName(name);
  // "its name and more" only after a colon: "Blue" is not "Blue Lock"
  const withMore = `${base.toLowerCase()}:`;
  const isIt = [comic.name, ...comic.altNames].some(
    (n) =>
      seriesOf(n) === seriesOf(base) || n.toLowerCase().startsWith(withMore),
  );
  if (!isIt) return null;
  return {
    ...comic,
    name: novelName(comic.name),
    altNames: comic.altNames.map(novelName),
  };
}
async function namesToSearch(name: string, info: SeriesInfo | null) {
  if (info || !isNovelName(name)) return info;
  const comic = await getSeriesInfo(baseName(name)).catch(() => null);
  return novelNamesFromComic(name, comic);
}

type VolumeList = {
  volumes: CatalogBook[];
  incomplete: boolean;
  // not waited for: its answer isn't in yet (seriesVolumes)
  skipped?: boolean;
  standIns?: CatalogBook[];
  unread?: string[];
};
type NumberedBook = CatalogBook & { volume: number };

// every catalog asked about a series, side by side: the name as given, its
// other names, its Japanese name, and Google Books
async function askEveryCatalog(name: string) {
  // whether the series has a page already: then nothing that found no books
  // last time holds it up (seriesVolumes)
  const savedPage = await priceQueries
    .getSeriesVolumes(finalKey(name))
    .catch(() => null);
  const hasPage = Boolean(savedPage?.volumes.length);
  const infoLookup = getSeriesInfo(name);
  // the other names only need AniList's answer, so they're searched while
  // the main name's catalog search is still running
  const namesLookup = infoLookup.then((info) => namesToSearch(name, info));
  const otherNamesLookup = namesLookup.then(async (info) => {
    const lookups = otherNamesFor(name, info).map((other) =>
      seriesVolumes(other, { hasPage, besides: true }),
    );
    // its Japanese name too, when it has one in Japanese script (MONSTER's
    // or PLUTO's would only find unrelated books). Manga only: a novel's
    // Japanese name is its manga's too. Not one too short for Open Library
    // (マギ, 銃夢)
    const japaneseName = info?.nativeName;
    const searchJapanese =
      japaneseName &&
      JAPANESE_SCRIPT.test(japaneseName) &&
      openLibraryTakes(japaneseName) &&
      !isNovelName(name);
    if (searchJapanese)
      lookups.push(seriesVolumes(name, { searchAs: japaneseName, hasPage }));
    // under its author's name too: VIZ sells some runs titled that way
    // ("Naoki Urasawa's Monster, Vol. 2"), and under a common word alone
    // ("Monster") the catalogs bury them. Its books count as the series'
    const byAuthor = authorTitle(info?.name || name, info);
    if (
      byAuthor &&
      !isNovelName(name) &&
      (await needsAuthorSearch(name, byAuthor, info, savedPage?.volumes ?? []))
    )
      lookups.push(
        seriesVolumes(name, {
          searchAs: byAuthor,
          byAuthor: true,
          alsoTitled: [byAuthor],
          hasPage,
          besides: true,
        }),
      );
    return Promise.all(lookups);
  });
  // Google Books, once, under AniList's official English name (it knows
  // Frieren by its full one): new and upcoming volumes Open Library lacks
  // (and with the names a title carrying two of them would give: Google
  // is where Seven Seas' Chinese novels are, titled that way)
  const googleLookup = namesLookup.then((info) =>
    seriesVolumes(info?.name || name, {
      google: true,
      hasPage,
      alsoTitled: joinedNamesOf(info?.name || name, info),
    }),
  );
  const [info, main, underOtherNames, fromGoogle] = await Promise.all([
    infoLookup,
    seriesVolumes(name, { hasPage }),
    otherNamesLookup,
    googleLookup,
  ]);
  // one not waited for, or that failed (a catalog down, Google's day used
  // up): the books the page had stand in for what it would find, so a page
  // never loses books to an outage. The same when nothing came back at all:
  // with AniList down, a series' other names aren't known (Temppal is sold
  // as Overgeared). One not waited for leaves the saved list as it is, too
  const lists = [main, ...underOtherNames, fromGoogle];
  const skipped = lists.some((list) => list.skipped);
  const failed = lists.some((list) => list.incomplete);
  const nothing = lists.every((list) => !list.volumes.length);
  if (savedPage && (skipped || failed || nothing))
    underOtherNames.push({ volumes: savedPage.volumes, incomplete: false });
  return { info, main, underOtherNames, fromGoogle, skipped };
}

// the catalogs' answers as one list, one book for each volume number.
// The link's name may be short ("Frieren") while the volumes carry the full
// English name ("Frieren: Beyond Journey's End"), and a series can be sold
// under other names (Detective Conan is mostly catalogued as Case Closed).
// So volumes found under the other names are merged in by volume number,
// with the same rules as within one search (addVolume), Google's last
async function mergeIntoOneList(
  name: string,
  info: SeriesInfo | null,
  main: VolumeList,
  others: VolumeList[],
): Promise<NumberedBook[]> {
  // a book one of its edition lines holds is never a single (singlesRules.ts)
  const editionIsbns = editionIsbnsOf(
    (await priceQueries.getSeriesVolumes(editionsKey(name)).catch(() => null))
      ?.volumes,
  );
  const byNumber = new Map<number | null, CatalogBook>(
    main.volumes.map((v) => [v.volume, v]),
  );
  const datedElsewhere = new Map<number | null, string>();
  const everyVolume = [main, ...others].flatMap((list) => list.volumes);
  const books = bookIsbns(everyVolume);

  // a 3-in-1 omnibus numbered like a volume isn't one, from any list (a
  // light novel may run long)
  const isOneVolume = (v: CatalogBook) =>
    (isNovelName(name) || !isOmnibus(v)) && !editionsOwn(editionIsbns, v);
  for (const [number, v] of byNumber)
    if (!isOneVolume(v)) byNumber.delete(number);
  for (const list of others) {
    for (const v of list.volumes)
      if (isOneVolume(v)) addVolume(byNumber, v, books, datedElsewhere);
  }

  // A volume that looks like another publisher's (publisherCheck): any
  // catalog's edition of it that is the series' publisher's takes its place
  // Only the odd ones that also have no cover: that's what a wrong edition
  // looks like on the page, and it leaves alone a real volume that just
  // has an older ISBN (a publisher's first volumes often do)
  const check = publisherCheck([...byNumber.values()]);
  const coverless = await coverlessOf([...check.odd], {
    butHardcover: true,
  }).catch(() => new Set<string>());
  const publisher = {
    ...check,
    odd: new Set([...check.odd].filter((isbn13) => coverless.has(isbn13))),
  };
  const takeTheirs = (v: CatalogBook) => {
    const had = byNumber.get(v.volume);
    if (!had || !publisher.odd.has(had.isbn13.trim())) return;
    if (publisher.odd.has(v.isbn13.trim()) || !publisher.fits(v.isbn13)) return;
    if (isRebind(v.isbn13) || v.inBook || !isOneVolume(v)) return;
    byNumber.set(v.volume, v);
  };
  everyVolume.forEach(takeTheirs);

  // still a gap, only a library rebind, or still an odd one out: those
  // volumes asked for one by one (saved a week, a few a series, under a
  // daily cap)
  if (!books.size) {
    // (a reissue's list takes no trusted books: seriesService below)
    const takesTrusted = !hasReissue([name, info?.name]);
    const found = await gapVolumes(
      info?.name || name,
      byNumber,
      publisher,
      () =>
        takesTrusted
          ? trustedVolumesIn(
              name,
              info,
              [...byNumber].flatMap(([n, b]) =>
                n == null ? [] : [{ ...b, volume: n }],
              ),
            )
          : Promise.resolve(new Set<number>()),
    );
    // never an edition's book, nor a reissue dated after the later volumes
    for (const v of found)
      if (isOneVolume(v) && !reissueOfOldVolume(v, byNumber)) {
        addVolume(byNumber, v, books, datedElsewhere);
        takeTheirs(v);
      }
  }
  adoptUpcomingDates(byNumber, datedElsewhere);

  // numbered ones only: pages list and page through volumes by number, so a
  // numberless book (the catalog's search can return one) has no place there
  return [...byNumber.values()]
    .filter((v): v is NumberedBook => v.volume != null)
    .sort((a, b) => a.volume - b.volume);
}

// every ISBN on the saved lists of a series' light novel ("Accel World Light
// Novel"): its own search, Google's, and its page's. None when it has none
async function novelIsbnsOf(name: string) {
  const key = volumesKey(novelName(name));
  const lists = await Promise.all(
    [key, `${key}:google`, finalKey(novelName(name))].map((k) =>
      priceQueries.getSeriesVolumes(k).catch(() => null),
    ),
  );
  return new Set(
    lists.flatMap((list) => list?.volumes ?? []).map((v) => v.isbn13.trim()),
  );
}

// a finished manga has as many volumes as AniList counts: a "vol. 35" past
// Attack on Titan's 34 is an art book or a box set a catalog numbered on (it
// was listed at $249.99). Only a stray one or two are dropped: a longer run
// past the count means the English edition is numbered its own way (or
// AniList is behind), and stays. Books holding several volumes keep their
// own numbering, and a novel's English count can differ
function withoutStraysPastTheEnd(
  numbered: NumberedBook[],
  info: SeriesInfo | null,
  name: string,
) {
  const isFinishedManga = info?.status === "FINISHED" && !isNovelName(name);
  const lastVolume = isFinishedManga && info.volumes ? info.volumes : null;
  if (lastVolume === null) return numbered;
  const pastTheEnd = numbered.filter((v) => !v.inBook && v.volume > lastVolume);
  const areStrays = pastTheEnd.length >= 1 && pastTheEnd.length <= 2;
  return areStrays ? numbered.filter((v) => !pastTheEnd.includes(v)) : numbered;
}

const BOX_SETS_SHOWN = 4;
// a seller on a big store ("eBay - pele-onfyah") counts as the store
const storeOfSeller = (store: string) => store.split(/\s[-–—|]\s/)[0]!.trim();

type CollectionOffer = Awaited<
  ReturnType<typeof priceQueries.getCollectionOffers>
>[number];

// a series' box sets and omnibuses, cheapest first by what a reader pays
// (eBay's shipping counted; one whose shipping isn't known by its own price,
// prices/shipping.ts), each with our affiliate
// tag where we have one. The same set at the same price from the same store,
// listed more than once (eBay sellers often post several), shows as one row.
// Canadian ones link the Canadian way (canadaLinks.ts)
function boxSetRows(offers: CollectionOffer[], country: Country) {
  const paid = (offer: CollectionOffer) =>
    deliveredCents(offer) ?? offer.priceCents;
  const cheapestFirst = [...offers].sort((a, b) => paid(a) - paid(b));
  const seen = new Set<string>();
  const oneOfEach = cheapestFirst.filter((offer) => {
    const key = [
      storeOfSeller(offer.store).toLowerCase(),
      offer.format,
      offer.condition,
      offer.priceCents,
    ].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  // the cheapest few of each kind, not of both together: a run of cheap
  // omnibus listings would otherwise leave no room for a box set, and the
  // page shows the two apart (client pages/Prices/SetsBox.tsx)
  const taken = new Map<string, number>();
  const fewOfEach = oneOfEach.filter((offer) => {
    const soFar = taken.get(offer.format) ?? 0;
    taken.set(offer.format, soFar + 1);
    return soFar < BOX_SETS_SHOWN;
  });
  return fewOfEach.map((offer) => {
    const link =
      country === "ca"
        ? canadaOfferLink(offer, offer.isbn13.trim())
        : (() => {
            const url = affiliateOfferUrl(offer, offer.isbn13.trim());
            return { url, affiliate: isAffiliateUrl(url) };
          })();
    return {
      store: storeName(storeOfSeller(offer.store)),
      priceCents: offer.priceCents,
      // eBay's shipping beside the price (0: free, null: at checkout)
      ...(isEbayStore(offer.store) && { shippingCents: offer.shippingCents }),
      format: offer.format,
      condition: offer.condition,
      ...link,
    };
  });
}

// a series' page: its details, its volumes with the prices we know, and its
// box sets. Asks the catalogs (askEveryCatalog), merges their answers into
// one list (mergeIntoOneList), saves that list for the rest of the site, then
// adds stored prices: the US ones, or Canada's when that's the country asked
// for (never a mix: a Canadian sees Canadian prices or none)
export async function getSeriesWithVolumes(
  name: string,
  country: Country = "us",
) {
  const asked = await askEveryCatalog(name);
  const { info, skipped } = asked;
  // books that only stand in for volumes (a saved page's list can hold them
  // too) are kept apart: every rule below is for numbered volumes
  const everyList = [asked.main, ...asked.underOtherNames, asked.fromGoogle];
  const standIns = everyList.flatMap((list) => [
    ...(list.standIns ?? []),
    ...list.volumes.filter((v) => v.standIn),
  ]);
  const numberedOnly = (list: VolumeList) => ({
    ...list,
    volumes: list.volumes.filter((v) => !v.standIn),
  });
  const main = numberedOnly(asked.main);
  const underOtherNames = asked.underOtherNames.map(numberedOnly);
  const fromGoogle = numberedOnly(asked.fromGoogle);
  const numbered = await mergeIntoOneList(name, info, main, [
    ...underOtherNames,
    fromGoogle,
  ]);
  // a series sold today as a reissue numbered its own way: that edition,
  // not a mix of it and the older run (reissue.ts, a hand table). Every
  // catalog's books, one-volume ones only, as the merge takes them
  const candidates = [main, ...underOtherNames, fromGoogle]
    .flatMap((list) => list.volumes)
    .filter((v) => isNovelName(name) || !isOmnibus(v));
  const ofTheEdition = editionSoldToday(
    [name, info?.name],
    numbered,
    candidates,
  );
  // a manga page that picked up its light novel's volumes: those go
  // (novelsOnMangaPage.ts). The novel's lists are read only for a finished
  // manga running well past its count
  const finishedWith =
    info?.status === "FINISHED" && !isNovelName(name) && info.volumes
      ? info.volumes
      : null;
  const novelIsbns = runsPastItsEnd(ofTheEdition, finishedWith)
    ? await novelIsbnsOf(name)
    : new Set<string>();
  const catalogVolumes = withoutStraysPastTheEnd(
    withoutTheNovels(ofTheEdition, finishedWith, novelIsbns),
    info,
    name,
  );
  // the books a collector's list (or another trusted source) knows for
  // certain: a volume the catalogs had none for, or gave an ISBN no store
  // ever priced (trustedBooks.ts). A reissue's list is left as it is
  const untouched = { volumes: catalogVolumes, swaps: [], endsAt: null };
  const trusted = hasReissue([name, info?.name])
    ? untouched
    : await withTrustedBooks(name, info, catalogVolumes).catch(() => untouched);
  // then the owner's word, over all of it (owner/catalog.ts)
  const ownerSlug = slugify(info?.name ?? name);
  const ownerRows = await ownerVolumesOf(ownerSlug).catch(() => []);
  // (a book the owner places always has its number)
  const listed = withOwnerVolumes(
    trusted.volumes,
    ownerRows,
  ) as typeof trusted.volumes;
  // no numbered volume from any catalog, trusted source or the owner: the
  // books that can stand in are the list. Never beside numbered ones, so a
  // series that has volumes is listed as it always was
  const volumes = listed.length
    ? listed
    : (oneOfEach(standIns) as typeof listed);
  // for the owner: a page with no volumes though a catalog has its books,
  // or one listing fewer volumes than its books of several hold (they were
  // passed over for the numbered ones, which may be strays)
  const held = oneOfEach(standIns);
  noteUnread(
    name,
    volumes.length,
    // (titles a search under another of its names couldn't read say
    // nothing of a page that has its volumes: "The Spiral Of Sand")
    !listed.length
      ? everyList.flatMap((list) => list.unread ?? [])
      : held.length > listed.length
        ? [...new Set(held.map((v) => v.title))]
        : [],
  );
  if (trusted.swaps.length)
    recordSwaps(trustedSeriesKey(info?.name ?? name), trusted.swaps).catch(
      (e: Error) => console.error("trusted book swaps:", e.message),
    );

  // start finding every cover now, in one batch, so they're ready by the
  // time the browser asks for them (failures are retried when it asks).
  // Then the ones Open Library has none for, from Hardcover in one go: its
  // vol. 1 is the series' English cover (englishCover.ts)
  const coverIsbns = volumes.map((v) => v.isbn13);
  void Promise.allSettled(coverIsbns.map((isbn) => editionCoverId(isbn)))
    .then(() => warmHardcoverCovers(coverIsbns))
    .catch((e: Error) => console.error("hardcover covers:", e.message));

  // the main name's problems always count. An other name's only count when
  // they left the page nearly empty: a slow obscure alias shouldn't flag a
  // series that already has its volumes
  const anOtherNameFailed = underOtherNames.some((list) => list.incomplete);
  const incomplete =
    main.incomplete || (anOtherNameFailed && volumes.length < 3);
  // the list every other part of the site reads (finalKey): saved whenever
  // it's whole and has changed
  // (with the owner's titles and days, so every page reads them)
  if (!incomplete && !skipped)
    saveFinalList(name, withOwnerDetails(volumes, ownerRows));

  const isbns = volumes.map((v) => v.isbn13);
  // readers' reviews of a volume written before we had its book are that
  // book's from now on (reviews/reviews.ts); never holds the page up
  await attachNoBookReviews(
    slugify(info?.name ?? name),
    new Map(
      volumes.flatMap((v) =>
        Number.isInteger(v.volume)
          ? [[v.volume, v.isbn13.trim()] as const]
          : [],
      ),
    ),
  ).catch(() => {});
  const [
    known,
    cheapest,
    recorded,
    pricedSets,
    scanned,
    animeAnswer,
    reviews,
    sightings,
    days,
  ] = await Promise.all([
    priceQueries.getKnownPrices(isbns, country),
    // each volume's cheapest used copy in stock now, for what collecting it
    // second-hand costs (Better World Books' and eBay's, mostly)
    priceQueries
      .getCheapestCopies(isbns, undefined, country)
      .catch(() => new Map<string, { used: { cents: number } | null }>()),
    // what each has usually sold for new: for estimates, when no store has
    // it today (never goes stale: every price ever recorded counts)
    priceQueries
      .getRecordedMedians(isbns, country)
      .catch(() => new Map<string, { new: number | null }>()),
    // box sets and omnibuses found while pricing its volumes
    priceQueries.getCollectionOffers(isbns, country).catch(() => []),
    // and the sets a scan by the series' name found (boxSetScan.ts)
    savedBoxSets(name, country).catch(() => null),
    // whether "after the anime" has a page for it (afterAnime.ts)
    info ? hasAnimeAnswer(info.name).catch(() => false) : false,
    // readers' ratings of its volumes, sent with the page so the scores
    // on the covers never arrive late
    seriesReviews(slugify(info?.name ?? name)).catch(() => null),
    // when each was last seen new, and who looked: "Hard to find new"
    priceQueries
      .getNewSightings(isbns, country)
      .catch(() => new Map<string, NewSightings>()),
    // every source's saved day, for the list (volumeDetails.ts
    // withDaysFilled: a day it lacks, or a more exact one)
    knownDaysOf(isbns).catch(() => new Map<string, KnownDay>()),
  ]);
  const dated = withOwnerDetails(withDaysFilled(volumes, days), ownerRows);
  const ratingOf = new Map(
    (reviews?.volumes ?? []).map((rated) => [rated.isbn13, rated.average]),
  );
  // (failing, no link: it never holds the page up)
  const annId = await annIdOf(trustedSeriesKey(info?.name ?? name)).catch(
    () => null,
  );
  // a scanned set has no book of its own: it borrows the first volume's ISBN
  const scannedSets = setsToShow(scanned).map((set) => ({
    ...set,
    shippingCents: set.shippingCents ?? null,
    isbn13: volumes[0]?.isbn13 ?? "",
  }));

  return {
    name,
    slug: slugify(name),
    // without the anime's banner addresses: only After the anime shows one
    info: withoutBanners(info),
    incomplete,
    // which country's prices these are, so a page can't show them as the other's
    country,
    boxSets: await withOwnerSets(
      ownerSlug,
      boxSetRows([...pricedSets, ...scannedSets], country),
      country,
    ),
    // whether the series' box sets have ever been looked for, by name
    boxSetsScanned: Boolean(scanned),
    boxSetLinks:
      country === "ca"
        ? canadaBoxSetLinks(info?.name ?? name)
        : boxSetLinks(info?.name ?? name),
    hasAnimeAnswer: animeAnswer,
    // its Anime News Network entry, once the release fill matched one: the
    // page links it as the source of its release data (ANN's terms)
    annUrl: annId ? annEntryUrl(annId) : null,
    // a trusted source's last volume in English, when the list ends there
    // too: "Complete in English, 17 volumes"
    completeInEnglish:
      trusted.endsAt != null && volumes.at(-1)?.volume === trusted.endsAt
        ? trusted.endsAt
        : null,
    volumes: dated.map((v) => ({
      isbn13: v.isbn13,
      title: v.title,
      volume: v.volume,
      coverUrl: v.coverUrl,
      knownPriceCents: known.get(v.isbn13)?.priceCents ?? null,
      // when that price was checked: a total counting one over a week old
      // says "About" (priceAge.ts)
      knownCheckedAt: known.get(v.isbn13)?.checkedAt ?? null,
      recordedCents: recorded.get(v.isbn13)?.new ?? null,
      usedCents: cheapest.get(v.isbn13)?.used?.cents ?? null,
      // no store we check has had it new for a while (prices/hardToFind.ts),
      // and when one last did
      ...(isHardToFindNew(v.published, sightings.get(v.isbn13.trim()))
        ? {
            hardToFindNew: true,
            lastNewAt:
              sightings.get(v.isbn13.trim())?.lastNewAt?.toISOString() ?? null,
          }
        : {}),
      // readers' average for this volume, when any have rated it
      rating: ratingOf.get(v.isbn13.trim()) ?? null,
      ...(v.inBook ? { inBook: v.inBook } : {}),
      ...(v.published ? { published: v.published } : {}),
    })),
  };
}

export async function getSeries(asked: string, country: Country = "us") {
  const name = await knownSeriesName(asked);
  const series = await getSeriesWithVolumes(name, country);
  if (!series.info && !series.volumes.length) {
    // nothing at all because the catalog was down isn't "not found"
    if (series.incomplete) throw new Error("catalog unavailable");
    return null;
  }
  return series;
}
