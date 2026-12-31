// One volume's prices: which sources are due a check, running them, saving
// what they say, and the page's data (offers, history, series, siblings).
// Only this file can spend a paid search, and at most once per volume every
// FRESH_FOR_MS. Part of the price service (service.ts lists the parts).
import { cardPrices } from "./cardPrices.js";
import { shownCopies } from "../models/priceBooks.js";
import { isHardToFindNew } from "./hardToFind.js";
import { volumeHeading, titleVolume, isWellKnown } from "./volumeNames.js";
import { trustedCatalogBook } from "./trustedBooks.js";
import { volumeAbout } from "./volumeDetails.js";
import { hasNoCover } from "../models/coversAndSitemap.js";
import priceQueries, {
  shownOnItsPage,
  type Book,
  type Country,
} from "../models/priceQueries.js";
import { englishAuthors, lookupIsbn } from "./sources/catalog.js";
import {
  editionOfTitle,
  isNovelBook,
  omnibusVolumes,
  seriesName,
  seriesOfBook,
} from "./stores/match.js";
import { enabledProviders } from "./providers/index.js";
import { ebayCallsLeft } from "./providers/ebay.js";
import { cjCallsLeft } from "./providers/booksAMillion.js";
import { serpApiSearchesLeft } from "./providers/serpapiClient.js";
import { SearchesUsedUp } from "./providers/serpapiKeys.js";
import {
  affiliateOfferUrl,
  buyableNow,
  isAffiliateUrl,
  isKnownShop,
  knownShopsFirst,
  preferDirectRows,
  storeLinks,
  storeName,
} from "./stores/storeLinks.js";
import { isDearResale, unlikelyNewTest } from "./stores/retailers.js";
import { isNovelName } from "./lightNovel.js";
import { type Offer, type Provider } from "./types.js";
import { notOutYet } from "./preorder.js";
import { publisherOf } from "./publishers.js";
import { getSeriesWithVolumes } from "./seriesService.js";
import { inBackground } from "./callLog.js";
import { asStoresNameIt } from "./heldVolumes.js";
import { bookInLine, restOfLine, type BookInLine } from "./editionBooks.js";
import {
  onlyBookOf,
  volumesByName,
  withoutEdition,
} from "../util/shelf/editionNames.js";
import { editionVolumes } from "../util/shelf/editions.js";
import { answeredVolumes } from "../util/shelf/bookVolumeAnswers.js";
import { isSetOfBooks, normalize } from "./stores/match.js";
import { scanIfNeverScanned } from "./boxSetScan.js";

// prices are re-fetched at most this often per volume; in between, people
// see the stored ones. 20 days: volume prices move slowly, every page offers
// several stores, and the free SerpApi allowance runs out in days at less
const FRESH_FOR_MS = 20 * 24 * 60 * 60 * 1000;
const PROVIDER_TIMEOUT_MS = 12000;

// ---------- one volume ----------

// one fetch per ISBN at a time, even if several people open it at once
const inFlight = new Map<string, Promise<unknown>>();

// asks every enabled provider at once; one failing doesn't stop the others
// Google Shopping (one paid search covering many stores) is asked only when
// the stores asked directly found no print copy: most checks then spend one
// paid search fewer. Ebooks don't count, Google Play only has those
const GOOGLE_SHOPPING = "serpapi";
export const needsGoogleShopping = (offers: Pick<Offer, "format">[]) =>
  !offers.some((o) => o.format === "print");

// ---------- source groups ----------

// Each price source belongs to a group, and each group checks a volume on its
// own schedule: eBay (free with eBay's own API) every few days, the paid
// searches every few weeks. eBay through SerpApi and eBay's API share a group,
// so switching between them keeps the prices
const GROUP_OF: Record<string, string> = {
  serpapi: "shopping",
  "serpapi-ebay": "ebay",
  ebay: "ebay",
  "serpapi-amazon": "amazon",
  keepa: "amazon",
  "google-books": "ebooks",
  walmart: "walmart",
};
export const groupOf = (provider: Pick<Provider, "id">) =>
  GROUP_OF[provider.id] ?? provider.id;

const DAY_MS = 24 * 60 * 60 * 1000;
// by provider, not group: eBay's own API is free, so it looks every few days;
// eBay through SerpApi is a paid search, so it keeps to the 20 days.
// Books-A-Million through CJ and Better World Books through Impact are free
// too: as often as eBay's
const FRESH_FOR_PROVIDER_MS: Record<string, number> = {
  ebay: 3 * DAY_MS,
  "books-a-million": 3 * DAY_MS,
  "better-world-books": 3 * DAY_MS,
};
// the stores asked for nothing: the ones a background check asks too
// (collector/filler.ts)
export const FREE_STORES = new Set([
  "ebay",
  "books-a-million",
  "better-world-books",
]);

// a volume with no live price at all (out of print, sold out): the free
// stores look again an hour after, when someone opens its page, since a
// copy can be listed any time. Paid searches keep to their 20 days
const UNPRICED_FRESH_FOR_MS = 60 * 60 * 1000;

// `priced`: whether the volume's page shows any price now
export const freshForMs = (provider: Pick<Provider, "id">, priced = true) => {
  if (!priced && FREE_STORES.has(provider.id)) return UNPRICED_FRESH_FOR_MS;
  return FRESH_FOR_PROVIDER_MS[provider.id] ?? FRESH_FOR_MS;
};

const isPaid = (provider: Pick<Provider, "id">) =>
  provider.id.startsWith("serpapi");

// the enabled providers whose group's last look at this volume is old enough
// (sooner for the free stores while it has no price), or never happened. Paid ones only while a search is left this month, and
// eBay's own only while today's calls last: without them they'd only fail,
// and the volume would look due forever
// `freeOnly`: never a paid search, whatever is due (a box set's page)
// `freshForFree`: how old a free store's look may be (the background's
// watched To buy books are looked at every few hours: collector/filler.ts)
export async function dueProviders(
  isbn13: string,
  freeOnly = false,
  freshForFree?: number,
): Promise<Provider[]> {
  const [checks, shown, searchesLeft, ebayLeft, cjLeft] = await Promise.all([
    priceQueries.getSourceChecks(isbn13),
    // what the checks found (not the owner's prices, nor less a hidden
    // store): how often stores are asked goes by the stores alone
    priceQueries
      .getCheckedRows(isbn13)
      .then((rows) => rows.filter((r) => shownOnItsPage(r.fetchedAt))),
    serpApiSearchesLeft().catch(() => true),
    ebayCallsLeft().catch(() => true),
    cjCallsLeft().catch(() => true),
  ]);
  const priced = shown.length > 0;
  const now = Date.now();
  return enabledProviders().filter((p) => {
    if (freeOnly && !FREE_STORES.has(p.id)) return false;
    if (isPaid(p) && !searchesLeft) return false;
    // eBay's own API with today's calls used up: not due until tomorrow
    if (p.id === "ebay" && !ebayLeft) return false;
    if (p.id === "books-a-million" && !cjLeft) return false;
    if (failedRecently(isbn13, p)) return false;
    const at = checks.get(groupOf(p));
    const freshFor =
      freshForFree !== undefined && FREE_STORES.has(p.id)
        ? freshForFree
        : freshForMs(p, priced);
    return !at || now - at.getTime() >= freshFor;
  });
}

// A provider that failed for a volume waits a while before trying it again,
// so a source that keeps failing for one ISBN can't run (and maybe spend a
// paid search) on every page view: a day after an error, an hour after it
// only took too long (a slow store today isn't a broken one, and a day's
// wait left the volume without that store's price). In memory: a restart
// only means one more try
const FAILED_WAIT_MS = DAY_MS;
const SLOW_WAIT_MS = 60 * 60 * 1000;
// when each provider may be asked about each volume again
const failures = new Map<string, number>();
const failureKey = (isbn13: string, p: Pick<Provider, "id">) =>
  `${isbn13}|${p.id}`;
export const failedRecently = (
  isbn13: string,
  p: Pick<Provider, "id">,
  now = Date.now(),
) => (failures.get(failureKey(isbn13, p)) ?? 0) > now;
export const noteFailure = (
  isbn13: string,
  p: Pick<Provider, "id">,
  slow = false,
  now = Date.now(),
) => {
  failures.delete(failureKey(isbn13, p));
  failures.set(
    failureKey(isbn13, p),
    now + (slow ? SLOW_WAIT_MS : FAILED_WAIT_MS),
  );
  if (failures.size > 10_000) failures.delete(failures.keys().next().value!);
};

// asks the due providers at once; one failing doesn't stop the others.
// Google Shopping (one paid search covering many stores) is asked only when
// neither this round nor the other groups' current prices have a print copy
// (its own old prices don't count: they're what it's due to look at again);
// when it isn't needed it counts as looked at, so it isn't due again before
// its time. Only groups that answered get their prices replaced; one that
// failed, wasn't due or ran out of searches keeps its own. Nothing is saved
// unless a source really answered
export async function fetchProviders(
  isbn13: string,
  book: Book,
  due: Provider[],
  // a check nobody asked for (collector/filler.ts): marked "fill" in
  // price_checks, so the home page's "recently checked" leaves it out
  {
    background = false,
    // Leave every store that isn't asked exactly as it is. For scripts run
    // from a laptop: the tidy-up below clears a store's old prices when no
    // provider "serves it any more", and a laptop missing production's keys
    // would see every such store that way
    onlyThese = false,
    // Google Shopping asked whether or not it's needed (checkEveryStore)
    everyStore = false,
  }: {
    background?: boolean;
    onlyThese?: boolean;
    everyStore?: boolean;
  } = {},
) {
  // (a book of several volumes: which, so its listings are known for its own)
  const asked = {
    ...book,
    ...(due.length ? await asStoresNameIt(book) : { held: null, whole: null }),
  };
  const shopping = everyStore
    ? undefined
    : due.find((p) => p.id === GOOGLE_SHOPPING);
  const first = due.filter((p) => p !== shopping);
  const groups = new Map<string, Offer[]>();
  const sources: string[] = [];
  // other books' copies the answers gave, by source, then ISBN
  const others = new Map<Provider, Map<string, Offer[]>>();

  const ask = async (list: Provider[]) => {
    const results = await Promise.allSettled(
      list.map((p) =>
        p.fetchOffers(
          isbn13,
          AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
          asked,
          (other, offers) =>
            others.set(p, (others.get(p) ?? new Map()).set(other, offers)),
        ),
      ),
    );
    results.forEach((r, i) => {
      const provider = list[i]!;
      if (r.status === "fulfilled") {
        sources.push(provider.id);
        const group = groupOf(provider);
        groups.set(group, [...(groups.get(group) ?? []), ...r.value]);
      } else if (!(r.reason instanceof SearchesUsedUp)) {
        const slow = (r.reason as Error)?.name === "TimeoutError";
        noteFailure(isbn13, provider, slow);
        // a store that's slow today: one line, not a stack trace each time
        if (slow)
          console.error(`price provider ${provider.id} took too long, skipped`);
        else console.error(`price provider ${provider.id} failed:`, r.reason);
      }
    });
  };
  await ask(first);

  // what's still current from the groups not answering this round, and
  // this volume's usual new price for judging what's found (read once):
  // read together
  const [current, usual] = await Promise.all([
    // (the checks' own rows: the owner's prices never decide a check)
    priceQueries.getCheckedRows(isbn13),
    priceQueries.getNewPriceMedian(isbn13),
  ]);
  const kept = current.filter((o) => !groups.has(o.source));
  if (shopping) {
    // only print copies someone could buy and that we'd show count: an
    // out-of-stock one, or a "new" price we'd drop, doesn't make it not needed
    const fresh = [...groups.values()].flat();
    const others = kept.filter((o) => o.source !== groupOf(shopping));
    const buyable = [...fresh, ...others].filter((o) => o.inStock);
    const unbelievable = unlikelyNewTest(buyable, usual);
    // (nor does a reseller's dear copy: the stores may sell it for less)
    const found = buyable.filter((o) => !unbelievable(o) && !isDearResale(o));
    if (needsGoogleShopping(found)) await ask([shopping]);
    else groups.set(groupOf(shopping), []);
  }
  // nothing answered and nothing decided (an outage, searches out): nothing is
  // recorded, so every group keeps the prices it last found. Google Shopping
  // found not needed is still recorded, so it isn't due on every view
  if (!sources.length && !groups.size) return;

  // a group no enabled provider serves any more (its keys were removed, or the
  // migration sorted an old row into it) is cleared once it's past its time,
  // so its prices can't stay up for ever
  const served = new Set(enabledProviders().map(groupOf));
  const checks = await priceQueries.getSourceChecks(isbn13);
  for (const [group, at] of checks) {
    const abandoned =
      !served.has(group) && Date.now() - at.getTime() >= FRESH_FOR_MS;
    if (abandoned && !onlyThese) groups.set(group, []);
  }

  // judged against this volume's usual new price and against every price
  // that will be current alongside them (the other groups' too), so an
  // eBay-only check still drops a "new" copy far above the big stores'
  // stores saved under one name each, as they're shown
  const fresh = [...groups].map(
    ([group, offers]) =>
      [
        group,
        preferDirectRows(offers).map((o) => ({
          ...o,
          store: storeName(o.store),
        })),
      ] as const,
  );
  const alongside = [
    ...fresh.flatMap(([, offers]) => offers),
    ...kept.filter((o) => !groups.has(o.source)),
  ];
  const unlikely = unlikelyNewTest(alongside, usual);
  // then known stores first, among the copies believed (stores/storeLinks.ts)
  const judged = new Map(
    fresh.map(([group, offers]) => [
      group,
      knownShopsFirst(
        offers.filter((o) => !unlikely(o)),
        isKnownShop,
        buyableNow,
      ),
    ]),
  );
  await priceQueries.saveCheck(
    isbn13,
    background ? [...sources, "fill"] : sources,
    judged,
  );
  // anyone who named a price for it hears now, if it's there (not awaited:
  // a page visit never waits on alerts)
  void import("../push/pushSender.js")
    .then((m) => m.alertNamedPrices(isbn13, "us"))
    .catch((e) => console.error("named-price alerts failed:", e));
  // (nor on another book's prices; it catches its own errors)
  void saveOthers(others);
}

// Another book's copies, found in an answer about this one, saved as that
// book's own look at the store: its page has the price, and its next search
// can wait. Only a book we know already (an ISBN from a store's answer never
// makes a new one), and never over a check of it under way
async function saveOthers(found: Map<Provider, Map<string, Offer[]>>) {
  for (const [provider, books] of found)
    for (const [isbn13, offers] of books)
      try {
        const known =
          (await priceQueries.getBook(isbn13)) ??
          (await priceQueries.getSavedVolume(isbn13));
        if (!known) continue;
        const group = groupOf(provider);
        const saved = await checkAlone(isbn13, async () => {
          // the answer has no word on this book's Kindle edition, and a look
          // replaces all the store's prices: one showing is left to the
          // book's own search
          const now = await priceQueries.getCheckedRows(isbn13);
          const kindle = now.some(
            (o) =>
              o.source === group &&
              o.format === "ebook" &&
              shownOnItsPage(o.fetchedAt),
          );
          if (kindle || !(await getOrCreateBook(isbn13))) return;
          await priceQueries.saveCheck(
            isbn13,
            [provider.id, "fill"],
            new Map([[group, offers]]),
          );
        });
        if (saved)
          void import("../push/pushSender.js")
            .then((m) => m.alertNamedPrices(isbn13, "us"))
            .catch((e) => console.error("named-price alerts failed:", e));
      } catch (e) {
        console.error("another book's price wasn't saved:", e);
      }
}

// a live check: only the providers that are due look again. Answers with the
// last check when nothing was due, so the caller needn't read it again
// What's due is worked out inside the one-at-a-time lock, so two visitors
// opening the same volume can't both start the same (maybe paid) check
// runs a check of a volume unless one is already under way (a page visit's
// or another): false when it didn't run. For the background pricing
export async function checkAlone(isbn13: string, run: () => Promise<unknown>) {
  if (inFlight.has(isbn13)) return false;
  const running = run().finally(() => inFlight.delete(isbn13));
  inFlight.set(isbn13, running);
  await running;
  return true;
}

// Every store asked about one volume now, however lately each was: the
// owner's button (owner/pricesRouter.ts), for prices a check got wrong. Up to
// three paid searches (Amazon's, its page when the search doesn't know the
// book, and Google Shopping's); with none left this
// month, the free stores alone. A store that doesn't answer keeps its last
// price. null when the volume is being checked already
export async function checkEveryStore(
  book: Book,
  providers = enabledProviders(),
  searchesLeft = serpApiSearchesLeft,
): Promise<{
  answered: string[];
  // asked, and no answer
  silent: string[];
  // paid searches used up, so not asked
  notAsked: string[];
} | null> {
  const isbn13 = book.isbn13.trim();
  const paidLeft = await searchesLeft().catch(() => true);
  // (Google Shopping never finds a set of books, only its volumes)
  const wanted = providers.filter(
    (p) => p.id !== GOOGLE_SHOPPING || !isSetOfBooks(book.title),
  );
  const asked = wanted.filter((p) => paidLeft || !isPaid(p));
  let before = new Map<string, Date>();
  const ran = await checkAlone(isbn13, async () => {
    before = await priceQueries.getSourceChecks(isbn13);
    await fetchProviders(isbn13, book, asked, {
      onlyThese: true,
      everyStore: true,
    });
  });
  if (!ran) return null;
  // (a source that fails is skipped, and its check isn't written)
  const after = await priceQueries.getSourceChecks(isbn13);
  const answered = (p: Provider) => {
    const at = after.get(groupOf(p))?.getTime();
    return at !== undefined && at !== before.get(groupOf(p))?.getTime();
  };
  const names = (list: Provider[]) => [...new Set(list.map((p) => p.store))];
  return {
    answered: names(asked.filter(answered)),
    silent: names(asked.filter((p) => !answered(p))),
    notAsked: names(wanted.filter((p) => !asked.includes(p))),
  };
}

async function refreshIfStale(isbn13: string, book: Book, freeOnly = false) {
  if (!inFlight.has(isbn13)) {
    inFlight.set(
      isbn13,
      (async () => {
        const due = await dueProviders(isbn13, freeOnly);
        if (due.length) await fetchProviders(isbn13, book, due);
      })().finally(() => inFlight.delete(isbn13)),
    );
  }
  await inFlight.get(isbn13);
}

// the stored book, or the catalog's answer stored for next time. A series
// list that holds this ISBN has the last word on its name and format: it saw
// the English edition (where the ISBN's own record can be Japanese) and told
// the novel from the manga by length. A book stored under the other format is
// renamed to match
// where a volume page finds its book first: stored, or in a series list
// the stored book, and how a series' saved list (or, for a book no list
// has, a trusted source such as a collector's list) describes it
const storedOrSaved = (isbn13: string) =>
  Promise.all([
    priceQueries.getBook(isbn13),
    priceQueries
      .getSavedVolume(isbn13)
      .catch(() => null)
      .then(
        async (saved) =>
          saved ?? (await trustedCatalogBook(isbn13).catch(() => null)),
      ),
  ]);

// An ISBN no catalog has a book for, as a background job found: the jobs
// don't look it up again for a day. Each of them tries a volume it couldn't
// price again the next day anyway (fillShared.ts triedLately), but they
// share these, so between them one was looked up in Open Library many
// times a day. Only the jobs go by it: a person opening the page still has
// it looked up, so a book catalogued since shows at once. A lookup that
// failed (the catalog unreachable) isn't kept: that says nothing about the
// book
const UNKNOWN_FOR_MS = 24 * 60 * 60 * 1000;
const unknownToJobs = new Map<string, number>();
export const forgetUnknownBooks = () => unknownToJobs.clear();

export async function getOrCreateBook(isbn13: string, now = Date.now()) {
  const background = inBackground();
  const [stored, saved] = await storedOrSaved(isbn13);
  if (
    stored &&
    saved &&
    (isNovelBook(saved.title) !== isNovelBook(stored.title) ||
      // a book holding several volumes stored before it was known as one
      // ("Vinland Saga, Vol. 18" for Book 9): searched and scanned by its
      // book name from now on
      // (or a short manga's one book, stored under its bare name before it
      // was listed: "Look Back, Vol. 1")
      ((saved.inBook || saved.standIn) && stored.title !== saved.title))
  ) {
    await priceQueries.upsertBook({ ...stored, title: saved.title });
    return priceQueries.getBook(isbn13);
  }
  if (stored) return stored;
  if (!saved && background) {
    const at = unknownToJobs.get(isbn13);
    if (at !== undefined && now - at < UNKNOWN_FOR_MS) return null;
  }
  // the catalog being down shouldn't break a page the series list can name
  let lookupFailed = false;
  const found =
    saved ??
    (await lookupIsbn(isbn13).catch((e: Error) => {
      console.error("ISBN lookup failed:", e.message);
      lookupFailed = true;
      return null;
    }));
  if (!found) {
    if (background && !lookupFailed) {
      unknownToJobs.delete(isbn13);
      unknownToJobs.set(isbn13, now);
      if (unknownToJobs.size > 20_000)
        unknownToJobs.delete(unknownToJobs.keys().next().value!);
    }
    return null;
  }
  unknownToJobs.delete(isbn13);
  await priceQueries.upsertBook(found);
  return priceQueries.getBook(isbn13);
}

// whether a volume page would find its book, the way getOrCreateBook does, but
// without storing anything: for telling search engines a page is really
// missing. A catalog that can't be reached throws, so that's never "missing"
//
// Remembered a day, and a failure a few minutes (as a throw), so crawlers
// walking unknown ISBNs can't keep Open Library busy: a burst of lookups
// gets the whole server blocked there, covers included
const EXISTS_MS = 24 * 60 * 60 * 1000;
const EXISTS_FAILED_MS = 5 * 60 * 1000;
const EXISTS_MAX = 5000;
const existsCache = new Map<
  string,
  { at: number; ttl: number; answer: boolean | null }
>();

// and at most so many catalog lookups a minute for the whole server: past
// that the answer is "don't know" (the page stays up), so many different
// unknown ISBNs can't queue up Open Library for everyone else
const EXISTS_LOOKUPS_PER_MIN = 20;
let existsLookups: number[] = [];

export async function volumeExists(isbn13: string): Promise<boolean> {
  // stored or listed now counts at once, whatever was remembered before
  const [stored, saved] = await storedOrSaved(isbn13);
  if (stored || saved) return true;
  const hit = existsCache.get(isbn13);
  if (hit && Date.now() - hit.at < hit.ttl) {
    if (hit.answer === null) throw new Error("catalog unavailable");
    return hit.answer;
  }
  const remember = (answer: boolean | null, ttl: number) => {
    existsCache.delete(isbn13);
    existsCache.set(isbn13, { at: Date.now(), ttl, answer });
    if (existsCache.size > EXISTS_MAX)
      existsCache.delete(existsCache.keys().next().value!);
  };
  const now = Date.now();
  existsLookups = existsLookups.filter((t) => now - t < 60_000);
  if (existsLookups.length >= EXISTS_LOOKUPS_PER_MIN)
    throw new Error("too many catalog lookups right now");
  existsLookups.push(now);
  try {
    const answer = Boolean(await lookupIsbn(isbn13));
    remember(answer, EXISTS_MS);
    return answer;
  } catch (e) {
    remember(null, EXISTS_FAILED_MS);
    throw e;
  }
}

// THE preorder rule, for every kind of book: its release date while it's
// still to come. A single's date is its series' (dates found under other
// names and catalogs included); an edition's book the singles don't list
// (Definitive 9) has its edition line's, the date the editions page draws it
// dashed by. `inLine`: its edition book when already looked up
async function preorderOf(
  series: {
    name: string;
    volumes: { isbn13: string; published?: string | null }[];
  },
  isbn13: string,
  inLine?: BookInLine | null,
) {
  const single = series.volumes.find((v) => v.isbn13.trim() === isbn13);
  if (single?.published) return notOutYet(single.published);
  const book =
    inLine ?? (await bookInLine(series, isbn13, false).catch(() => null));
  return notOutYet(book?.book.published);
}

// a book's release date while it's still to come (preorderOf). For the
// Canada prices, which have only the ISBN: a preorder spends no paid
// searches there either
export async function upcomingReleaseOf(isbn13: string) {
  const book = await priceQueries.getBook(isbn13).catch(() => null);
  if (!book) return null;
  const series = await getSeriesWithVolumes(seriesOfBook(book.title)).catch(
    () => null,
  );
  return series ? preorderOf(series, isbn13) : null;
}

// when a volume's prices were checked: the oldest of its source checks (as
// shelf and series prices and the home page say), so an eBay look every few
// days doesn't make 20-day-old store prices read as fresh. Before sources
// were timed apart, the last check of any kind
async function pricesCheckedAt(isbn13: string) {
  const [lastCheck, sourceChecks] = await Promise.all([
    priceQueries.getLastCheck(isbn13),
    priceQueries.getSourceChecks(isbn13),
  ]);
  // only the looks whose prices are still shown on this page (priceAge.ts)
  const times = [...sourceChecks.values()]
    .filter((at) => shownOnItsPage(at))
    .map((at) => at.getTime());
  return times.length ? new Date(Math.min(...times)) : lastCheck?.checkedAt;
}

// What an edition's book holds when its series' lines don't list it, the
// most certain first, as a scan reads it (scanService.ts): its own title
// ("Omnibus 1 (Vol. 1-3)", each volume's name in brackets), the hand-kept
// table of uneven editions, then its edition's name when the name is the
// count (a VIZBIG is three). null when nothing says
function heldByItsOwnWord(
  ownName: string,
  title: string,
  edition: NonNullable<ReturnType<typeof editionOfTitle>>,
) {
  const stated = omnibusVolumes(title);
  if (stated?.length) return stated;
  const number = titleVolume(title);
  return (
    editionVolumes(ownName, title, number) ??
    volumesByName(edition, number ?? onlyBookOf(edition))
  );
}

// the rest of a series' books, each once: a book holding two volumes is
// listed under both numbers
function otherBooksOf<T extends { isbn13: string }>(
  volumes: T[],
  thisIsbn: string,
) {
  const seen = new Set([thisIsbn]);
  return volumes.filter((v) => {
    if (seen.has(v.isbn13)) return false;
    seen.add(v.isbn13);
    return true;
  });
}

// `refresh: false` shows what's stored without fetching new prices (crawlers)
// `refresh`: a live check may run. `report`: say whether one would (the
// page's "refreshable"); crawlers never run one, so they're spared asking
// `country`: the prices of the rest of the series (the "same series" row) in
// the country they shop in. This volume's own offers are always the US ones;
// a Canadian's are /ca/:isbn (prices/canada)
export async function getVolumePrices(
  isbn13: string,
  {
    refresh = true,
    report = true,
    country = "us" as Country,
  }: { refresh?: boolean; report?: boolean; country?: Country } = {},
) {
  const book = await getOrCreateBook(isbn13);
  if (!book) return null;

  // a book of an edition belongs to its series: "Vagabond VIZBIG Edition,
  // Vol. 1" is Vagabond's (util/shelf/editionNames.ts). Looked up under the
  // series' own name, so the page knows the series, and under the edition's
  // name nothing is found
  const ownName = seriesName(book.title);
  const edition = editionOfTitle(book.title);
  // (a box set too: "Claymore Complete Box Set" is Claymore's)
  const series = await getSeriesWithVolumes(seriesOfBook(book.title), country);
  // which book of the edition it is, from the series' edition lines (only
  // what's saved for a crawler, which never sets off a search). A book the
  // catalog titles plainly ("Vagabond, Vol. 8" is Definitive 8) that isn't
  // one of the singles is looked for by its ISBN in what's saved
  const inSingles = series.volumes.some((v) => v.isbn13.trim() === isbn13);
  let inLine = edition ? await bookInLine(series, isbn13, refresh) : null;
  if (!edition && !inSingles) inLine = await bookInLine(series, isbn13, false);
  // such a book goes by its edition line's own title ("Vagabond Definitive
  // Edition, Vol. 8"): its heading and edition say what it is
  const ownTitle =
    !edition && inLine?.book.title ? inLine.book.title : book.title;
  const itsEdition = edition ?? (inLine ? editionOfTitle(ownTitle) : null);
  // a person's first look at it (what's stored, shown at once): the lines
  // are looked up behind the page, so the next look has its edition's books
  if (edition && !inLine && report && !refresh)
    void bookInLine(series, isbn13, true);
  // an edition's book the lines don't list yet still counts when the
  // catalog's own title for this ISBN names the series and an edition of it
  const editionOfKnownSeries =
    Boolean(inLine) ||
    Boolean(
      edition &&
      series.info &&
      // by any name the series goes by: the VIZBIG "Dragon Ball Z" is
      // AniList's "Dragon Ball", which lists that name too
      [series.info.name, ...(series.info.altNames ?? [])].some(
        (name) => normalize(name) === normalize(withoutEdition(ownName)),
      ),
    );
  // paid searches only for a volume of a series AniList knows, as the catalog
  // lists it: anyone can open a page for any ISBN, and made-up or unrelated
  // ones mustn't spend the month's searches
  // a light novel AniList doesn't list (Solo Leveling's) still counts when the
  // catalog lists the volume as one of the novel's
  // (a set of books is never "a volume", even where a catalog lists it
  // among them: "Naruto #28-48" isn't vol. 48)
  const isSet = isSetOfBooks(book.title);
  const known =
    !isSet &&
    (Boolean(series.info) || isNovelName(series.name)) &&
    (series.volumes.some((v) => v.isbn13.trim() === isbn13) ||
      editionOfKnownSeries);
  // not out yet (preorderOf): no paid search, its free stores' prices and
  // the preorder links instead
  const preorder = await preorderOf(series, isbn13, inLine);
  // a box set of a series we know: its prices are worth a look too, at the
  // free stores only (eBay, Books-A-Million, Better World Books). Never a
  // paid search: those stay for volumes
  const boxSet = isSet && Boolean(series.info);
  if (refresh && known && !preorder) {
    // its series' box sets, if nobody has looked for them yet
    void scanIfNeverScanned(series.name, series.volumes);
    await refreshIfStale(isbn13, book);
  } else if (refresh && (boxSet || (known && preorder))) {
    // a preorder's live prices: the free stores only, never a paid search
    await refreshIfStale(isbn13, book, true);
  }

  // what's stored now, read at once (none of these waits on another).
  // `stillDue`: whether a live check (with Turnstile) would look again: the
  // page shows these stored prices first and only asks for one when it would
  // (a preorder is checked at the free stores only, as a box set is)
  const askable = report && (known || boxSet);
  const [checkedAt, [coverRow], stillDue, stored, usual] = await Promise.all([
    pricesCheckedAt(isbn13),
    priceQueries.getCoverIds([isbn13]).catch(() => []),
    askable
      ? dueProviders(isbn13, !known || Boolean(preorder))
      : Promise.resolve([]),
    priceQueries.getCurrentOffers(isbn13),
    priceQueries.getNewPriceMedian(isbn13),
  ]);
  const refreshable = askable && stillDue.length > 0;
  // then what needs those, and the rest of the page, at once too: the
  // history (the median once, not again inside it), what's known of the
  // book, its series' other books, and what readers say an edition's book
  // holds when nothing else does
  const heldByWord = itsEdition
    ? (inLine?.book.volumes ?? heldByItsOwnWord(ownName, ownTitle, itsEdition))
    : null;
  const [history, about, siblings, answered, sightings, card] =
    await Promise.all([
      priceQueries.getPriceHistory(isbn13, usual),
      // (its day as its list shows it)
      volumeAbout(book.isbn13.trim(), series.name).catch(() => null),
      inLine
        ? restOfLine(series.info?.name ?? series.name, inLine, country)
        : otherBooksOf(series.volumes, book.isbn13),
      itsEdition && !heldByWord
        ? answeredVolumes(isbn13).catch(() => null)
        : null,
      // when a store last had it new, and who looked: "Hard to find new"
      priceQueries.getNewSightings([isbn13], country).catch(() => new Map()),
      // the price its series card shows, by the very same rule
      // (cardPrices.ts): the cheapest new copy, else the cheapest used one
      cardPrices([isbn13], country)
        .then((prices) => prices.get(isbn13.trim()) ?? null)
        .catch(() => null),
    ]);
  // checks saved before a rule changed still get held to it
  const offers = shownCopies(stored, usual, "us");
  // nothing from the last 90 days, and a live check about to run: its last
  // prices from up to a year ago, for the page to show (dimmed, with their
  // month) while today's come in, so it isn't empty meanwhile
  const olderOffers =
    refreshable && !offers.length
      ? shownCopies(
          await priceQueries.getOlderOffers(isbn13).catch(() => []),
          usual,
          "us",
        )
      : [];

  // a book holding several volumes says which, rather than a volume number
  const inBook =
    series.volumes.find((v) => v.isbn13 === book.isbn13 && v.inBook)?.inBook ??
    null;
  const listed = series.volumes.find((v) => v.isbn13.trim() === book.isbn13);
  const seen = sightings.get(book.isbn13.trim());
  return {
    // no store we check has had it new for a while (hardToFind.ts), with
    // when one last did; null when it isn't
    hardToFindNew: isHardToFindNew(listed?.published ?? about?.published, seen)
      ? { lastNewAt: seen?.lastNewAt?.toISOString() ?? null }
      : null,
    refreshable,
    olderOffers: olderOffers.map((o) => {
      const url = affiliateOfferUrl(o, isbn13);
      return {
        ...o,
        url,
        affiliate: isAffiliateUrl(url),
        knownStore: isWellKnown(o.store),
      };
    }),
    // the one price its series card shows ("$8.99 new"), said above the
    // buttons: what a reader pays (eBay's shipping counted), with its store
    cardPrice: card?.new
      ? { kind: "new" as const, ...card.new }
      : card?.used
        ? { kind: "used" as const, ...card.used }
        : null,
    heading: volumeHeading(ownTitle, series.info?.name ?? series.name, listed),
    series: { name: series.name, slug: series.slug, info: series.info },
    volume: inBook ? null : titleVolume(book.title),
    inBook,
    // its release date, when it isn't out yet
    preorder,
    // what's known of the book itself: its English release date, pages,
    // description and list price (a collector's list first, then Google's:
    // volumeDetails.ts)
    about,
    // the rest of the series, for the "from the same series" row: each book
    // once, though it holds two volumes
    // (an edition's book: the other books of its edition, so "next" is the
    // next Deluxe, not the next paperback)
    siblings,
    // the edition it's a book of, and the volumes of the series it holds
    // (named as its own title names it: a Black Edition's line may be filed
    // under "2-in-1")
    edition: itsEdition
      ? {
          label: itsEdition.label,
          // its line's word, its own title's, or what three readers agreed
          // it holds when nothing else says
          volumes: heldByWord ?? answered,
        }
      : null,
    book: {
      isbn13: book.isbn13,
      title: book.title,
      // saved before englishAuthors: "尾田栄一郎" alone shows none
      authors:
        englishAuthors(book.authors?.split(/,\s*/)) ??
        (series.info?.authors?.join(", ") || null),
      // saved before publisherOf: a foreign edition's publisher is fixed here
      publisher: publisherOf(book.isbn13, { work: [book.publisher] }),
      // an edition known to have no cover: none, as the preview tags have it,
      // so the page (and its tags) never point at an image that answers 404
      coverUrl: hasNoCover(coverRow) ? null : book.coverUrl,
      year: book.year,
    },
    offers: offers.map((o) => {
      const url = affiliateOfferUrl(o, isbn13);
      // a store readers know by name: the page points out the cheapest of
      // these when the cheapest overall is a seller nobody has heard of
      return {
        ...o,
        url,
        affiliate: isAffiliateUrl(url),
        knownStore: isWellKnown(o.store),
      };
    }),
    // only once there's been a check, when it has a first and last date
    history:
      history.checks && history.since && history.lastSeen
        ? { ...history, since: history.since, lastSeen: history.lastSeen }
        : null,
    checkedAt: checkedAt ?? null,
    liveSources: enabledProviders().map((p) => p.store),
    storeLinks: storeLinks(isbn13),
  };
}
