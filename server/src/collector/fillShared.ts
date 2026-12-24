// What the background price jobs share, so each rule is written once:
//
//   filler.ts          eBay (and the other free stores alongside), slowly
//   usedFiller.ts      Better World Books' used price, once per shelf volume
//   newPriceFiller.ts  Books-A-Million's new price, a few hundred a day
//
// and animeFiller.ts (anime answers from MangaUpdates) uses the switch, the
// memory and the timer.
//
// Here: the switch that turns them on, which volumes they look at, which of
// those a store has never been asked about, the memory of what was tried
// lately, and the timer that runs a job.
//
// Whose volumes come first, in every job: the ones on a To buy list (someone
// is about to buy them), then shelves, then the books of the series'
// editions (editionBooks), then the popular series, then the rest.
import { asBackground, inBackground } from "../prices/callLog.js";
import config from "../config/config.js";
import { tablesOf, type Country } from "../models/priceTables.js";
import { prisma } from "../config/prisma.js";
import {
  isRebind,
  knownVolumesBySeries,
  titleVolume,
} from "../prices/service.js";
import { listKnownSeries } from "../prices/sources/anilist.js";
import { bookNumberOf, slugify } from "../prices/stores/match.js";
import { editionsKey, VOLUMES_KEY_VERSION } from "../prices/volumesKey.js";
import { FINAL } from "../prices/seriesCache.js";
import type { EditionLine } from "../prices/editionLines.js";
import { isOut, outOn, ownedSet, releaseDay } from "./shelfMath.js";
import { shelfSeries } from "./shelfSeries.js";
import { wantedNext } from "../prices/shelfDeals.js";

export const DAY_MS = 24 * 60 * 60_000;

// Background jobs run in production only, unless PRICE_FILL=on: a laptop
// shares the site's keys, and testing shouldn't spend its calls.
// PRICE_FILL=off stops them anywhere. Each job adds "and my store's keys
// are set"
export const fillSwitchOn = () =>
  config.COLLECTOR_TOOLS !== "off" &&
  config.PRICE_FILL !== "off" &&
  (config.PRICE_FILL === "on" || config.ENV === "PROD");

// How hard the background jobs press the stores we're affiliates of: eBay,
// Books-A-Million (through CJ) and Better World Books (through Impact).
// BACKGROUND_PACE "normal" (as always), "slow" (about a quarter of the
// calls) or "off" (none). A network may wonder at thousands of lookups a
// day from a site that sends few buyers yet; this turns them down without
// stopping the jobs. Only those stores' calls are paced: the free catalogs
// (Open Library, Google Books, AniList, Hardcover) keep their pace, and a
// visitor's own lookups are never paced
export const PACE_SHARE = { normal: 1, slow: 0.25, off: 0 } as const;
export const storePace = () => PACE_SHARE[config.BACKGROUND_PACE];
// a daily share, a run's size or a room, at today's pace. Never rounded
// down to nothing while the pace allows some: "slow" on a share of 3 is 1,
// not "off"
export const paced = (count: number) => {
  const share = Math.floor(count * storePace());
  return storePace() > 0 && count > 0 ? Math.max(1, share) : share;
};
// whether this run of a job may go ahead: every run at "normal", about one
// in four at "slow", none at "off". For a job whose answer needs the store:
// it sits a run out rather than saving an answer without the store
export const storeTurn = (roll = Math.random()) => roll < storePace();

// The timers' runs share one copy of the big lists they all read (every
// shelf, every known series) for ten minutes: five jobs asking every few
// minutes would otherwise each read every reader's shelf again, which is
// the first thing to slow down as the site grows. Only inside a timer's run
// (asBackground): anything else, a test or a script, reads afresh
const SHARED_MS = 10 * 60_000;
function sharedByJobs<T>(read: () => Promise<T>) {
  let kept: { at: number; value: Promise<T> } | null = null;
  return () => {
    if (!inBackground()) return read();
    if (!kept || Date.now() - kept.at > SHARED_MS) {
      const value = read();
      kept = { at: Date.now(), value };
      // a read that failed isn't kept: the next run reads again
      value.catch(() => {
        if (kept?.value === value) kept = null;
      });
    }
    return kept.value;
  };
}

// every series the site knows, as the jobs read it
export const knownSeries = sharedByJobs(listKnownSeries);

// every numbered volume out on any shelf, by ISBN: the ones readers own
// (they make up what shelves are worth), and the ones still to get. Only
// whole-numbered volumes, the ones shelf totals count: never a guidebook or
// anything else a list holds. Database only
const sharedShelf = sharedByJobs(() => readShelfVolumes(new Date()));
export const shelfVolumes = (now = new Date()) =>
  inBackground() ? sharedShelf() : readShelfVolumes(now);

async function readShelfVolumes(now: Date) {
  // only what's read of a shelf entry: its name and what's owned of it
  const manga = await prisma.manga.findMany({
    where: { userId: { not: null } },
    select: {
      name: true,
      lightNovel: true,
      volumesOwned: true,
      ownedList: true,
    },
  });
  const owned: string[] = [];
  const missing: string[] = [];
  for (const series of await shelfSeries(manga)) {
    const mine = ownedSet(series.manga);
    for (const volume of series.volumes) {
      const counts =
        volume.isbn13 &&
        volume.volume !== null &&
        volume.volume >= 1 &&
        Number.isInteger(volume.volume) &&
        isOut(volume, now);
      if (!counts) continue;
      const list = mine.has(volume.volume!) ? owned : missing;
      list.push(volume.isbn13!);
    }
  }
  return { owned, missing };
}

// The volumes readers would buy next (prices/shelfDeals.ts wantedNext), for
// the deals page to have something for their shelf: everyone's next one
// before anyone's one after, and of those, what most readers need first. A
// volume twenty readers need is one look. Database only
const sharedWanted = sharedByJobs(() => readWantedVolumes(new Date()));
export const wantedVolumes = (now = new Date()) =>
  inBackground() ? sharedWanted() : readWantedVolumes(now);

async function readWantedVolumes(now: Date): Promise<string[]> {
  // only what says where they are in it
  const manga = await prisma.manga.findMany({
    where: { userId: { not: null } },
    select: {
      name: true,
      lightNovel: true,
      volumesOwned: true,
      ownedList: true,
      orderedList: true,
      planned: true,
      readVolume: true,
      edition: true,
    },
  });
  const wanted = new Map<string, { place: number; readers: number }>();
  for (const series of await shelfSeries(manga)) {
    const isbnOf = new Map<number, string>();
    for (const v of series.volumes)
      if (v.isbn13 && v.volume !== null && v.volume >= 1 && isOut(v, now))
        if (Number.isInteger(v.volume) && !isbnOf.has(v.volume))
          isbnOf.set(v.volume, v.isbn13.trim());
    wantedNext(series.manga, [...isbnOf.keys()]).forEach((volume, place) => {
      const isbn = isbnOf.get(volume)!;
      const had = wanted.get(isbn);
      wanted.set(isbn, {
        place: Math.min(place, had?.place ?? place),
        readers: (had?.readers ?? 0) + 1,
      });
    });
  }
  return [...wanted]
    .sort(([, a], [, b]) => a.place - b.place || b.readers - a.readers)
    .map(([isbn]) => isbn);
}

// The volumes on readers' To buy lists that are out now, the latest added
// first: someone means to buy each one, so every job looks at these before
// anything else. A preorder waits until it's out (it has no price to find).
// Database only
const sharedToBuy = sharedByJobs(() => readToBuyVolumes(new Date()));
// To buy volumes someone named a price for and gets alerts on, in a country:
// looked at every few hours, so the alert comes soon after the price does
// (collector/filler.ts WATCHED_MS, push/pushSender.ts alertNamedPrices).
// Only for a reader with a device that shows price alerts: the same rule as
// push/pushSender.ts deviceShows (a phone with the price channel shows them
// unless prices are muted; an older build shows them on its releases one)
export async function watchedVolumes(country: "us" | "ca") {
  const rows = await prisma.$queryRaw<{ isbn13: string }[]>`
    SELECT DISTINCT t.isbn13 FROM to_buy t
    JOIN users u ON u.id = t.user_id
    WHERE t.alert_cents IS NOT NULL
      AND COALESCE(u.prefs->>'country', 'us') = ${country}
      AND COALESCE(u.prefs->>'alertPrices', 'on') <> 'off'
      AND COALESCE(u.prefs->>'shelfOnly', 'off') <> 'on'
      AND EXISTS (
        SELECT 1 FROM push_subscriptions p
        WHERE p.user_id = t.user_id
          AND CASE WHEN p.price_channel THEN NOT p.muted_prices
                   ELSE NOT p.muted_releases END)`;
  return rows.map((r) => r.isbn13.trim());
}

export const toBuyVolumes = (now = new Date()) =>
  inBackground() ? sharedToBuy() : readToBuyVolumes(now);

// readers in shelf-only mode: their volumes aren't priced for them
const shelfOnlyReaders = async () =>
  (
    await prisma.$queryRaw<{ id: number }[]>`
      SELECT id FROM users WHERE prefs->>'shelfOnly' = 'on'`
  ).map((r) => r.id);

async function readToBuyVolumes(now: Date) {
  const [rows, bySeries] = await Promise.all([
    // (not a shelf-only reader's: no prices are shown to them)
    prisma.toBuy.findMany({
      where: { userId: { notIn: await shelfOnlyReaders() } },
      orderBy: { addedAt: "desc" },
      select: { isbn13: true },
    }),
    knownVolumesBySeries(),
  ]);
  // each listed volume's release date, where a series' list knows it
  const publishedOf = new Map<string, string>();
  for (const volumes of bySeries.values())
    for (const volume of volumes.values())
      if (volume.published)
        publishedOf.set(volume.isbn13.trim(), volume.published);
  const isbns = rows.map((row) => row.isbn13.trim());
  return [...new Set(isbns)].filter((isbn) => {
    const day = releaseDay(publishedOf.get(isbn));
    return !day || day <= now;
  });
}

// The most popular series' volumes, a series' in order: a collector weighing
// up One Piece sees "Check price" on most of it otherwise, and its "collect
// every volume" total is mostly a guess. Whole volumes out now, never a
// library rebind
const POPULAR_SERIES = 150;

export async function popularVolumes(now = new Date()): Promise<string[]> {
  const [everySeries, bySeries] = await Promise.all([
    knownSeries(),
    knownVolumesBySeries(),
  ]);
  const mostPopular = everySeries
    .filter((series) => series.popularityRank != null)
    .sort((one, other) => one.popularityRank! - other.popularityRank!)
    .slice(0, POPULAR_SERIES);
  const today = now.toISOString().slice(0, 10);
  const isbns: string[] = [];
  for (const series of mostPopular) {
    const known = [...(bySeries.get(slugify(series.name))?.values() ?? [])];
    const volumes = known
      // (a book holding several volumes goes in its books' order: "Vinland
      // Saga, Book 9")
      .map((volume) => ({
        ...volume,
        number: titleVolume(volume.title) ?? bookNumberOf(volume.title),
      }))
      .filter(
        (volume) =>
          volume.number != null &&
          volume.number >= 1 &&
          Number.isInteger(volume.number) &&
          !isRebind(volume.isbn13) &&
          outOn(volume.published, today),
      )
      .sort((one, other) => one.number! - other.number!);
    isbns.push(...volumes.map((volume) => volume.isbn13.trim()));
  }
  return [...new Set(isbns)];
}

// of these volumes, the ones a store has never been asked about, in the
// order given. `source` is the store's group in price_source_checks (or,
// for Canada, ca_price_source_checks)
export async function neverLooked(
  isbns: string[],
  source: string,
  country: Country = "us",
) {
  const all = [...new Set(isbns)];
  if (!all.length) return [];
  const looked = await prisma.$queryRaw<{ isbn13: string }[]>`
    SELECT isbn13 FROM ${tablesOf(country).checks}
    WHERE isbn13 = ANY(${all}::text[]) AND source = ${source}
  `;
  const done = new Set(looked.map((row) => row.isbn13.trim()));
  return all.filter((isbn) => !done.has(isbn));
}

// of these volumes, the ones a country's eBay last looked at over this long
// ago, oldest first
export async function olderThan(
  isbns: string[],
  ms: number,
  country: Country,
  now = Date.now(),
) {
  if (!isbns.length) return [];
  const rows = await prisma.$queryRaw<{ isbn13: string }[]>`
    SELECT isbn13 FROM ${tablesOf(country).checks}
    WHERE source = 'ebay' AND isbn13 = ANY(${isbns}::text[])
      AND checked_at < ${new Date(now - ms)}
    ORDER BY checked_at ASC
  `;
  return rows.map((r) => r.isbn13.trim());
}

// What a job tried lately, whatever came of it. A look that fails saves
// nothing, so the volume would stay at the head of the queue and be asked
// again on every run, spending the day's calls on the same few volumes.
// Remembered here, it steps aside for a day and the queue moves on.
// In memory: a restart forgets it, which costs one more try each
export function triedLately(waitMs = DAY_MS) {
  const tried = new Map<string, number>();
  return {
    // not tried within the wait
    isDue: (isbn13: string, now: number) =>
      now - (tried.get(isbn13) ?? 0) > waitMs,
    mark(isbn13: string, now: number) {
      tried.set(isbn13, now);
      if (tried.size > 50_000) tried.delete(tried.keys().next().value!);
    },
    // it wasn't tried after all (the day's share had run out)
    unmark: (isbn13: string) => tried.delete(isbn13),
    clear: () => tried.clear(),
  };
}

// Every job started here, by name, for the owner area's Operations
// (owner/operationsRouter.ts): when it last ran and how it went, and a way
// to run it now or pause it. Pausing skips its turns until resumed; a run
// already going finishes
export type Job = {
  name: string;
  everyMs: number;
  running: boolean;
  paused: boolean;
  lastStart: Date | null;
  lastEnd: Date | null;
  lastError: string | null;
  runs: number;
  // starts a run now, unless one is going; false if one was
  runNow: () => boolean;
  timer?: NodeJS.Timeout;
};
export const jobs = new Map<string, Job>();

// runs a job a little after the server starts, then on a timer. A run that
// throws is logged and the next one still happens. Never keeps the server
// alive on its own
export function startEvery(
  name: string,
  run: () => Promise<unknown>,
  { everyMs, firstAfterMs }: { everyMs: number; firstAfterMs: number },
) {
  // its calls count as the background's, apart from visitors' (callLog.ts).
  // A run still going when the next is due: that turn is skipped, never two
  // at once
  const job: Job = {
    name,
    everyMs,
    running: false,
    paused: pausedAtStart.has(name),
    lastStart: null,
    lastEnd: null,
    lastError: null,
    runs: 0,
    runNow: () => start(true),
  };
  // started again under the same name (a test, a second call): the old
  // timer stops, so only the one listed runs
  const had = jobs.get(name);
  if (had?.timer) clearInterval(had.timer);
  jobs.set(name, job);
  const start = (asked = false) => {
    if (job.running || (job.paused && !asked)) return false;
    job.running = true;
    job.lastStart = new Date();
    void asBackground(run, name)
      .then(() => {
        job.lastError = null;
      })
      .catch((e: Error) => {
        job.lastError = e.message;
        console.error(`${name} failed:`, e.message);
      })
      .finally(() => {
        job.running = false;
        job.lastEnd = new Date();
        job.runs++;
      });
    return true;
  };
  const safely = () => void start();
  setTimeout(safely, firstAfterMs).unref();
  const timer = setInterval(safely, everyMs);
  timer.unref();
  job.timer = timer;
  return timer;
}

// jobs the owner paused, read from the site's settings before any starts
// (owner/siteSettings.ts), so a pause outlives a restart
const pausedAtStart = new Set<string>();
export function pauseAtStart(names: string[]) {
  pausedAtStart.clear();
  for (const name of names) pausedAtStart.add(name);
}

// The books of every series' editions (Deluxe, Definitive, VIZBIG...), as
// the edition job saved their lines (editionFiller.ts): the series on
// readers' shelves first, then the most popular, then the rest. Out now,
// with an ISBN. Without this no job ever priced them: an out-of-print
// VIZBIG had no price until someone happened to open its page, so the cost
// box couldn't weigh it against singles. All of them, not a first slice:
// each job drops the ones its store has already seen (neverLooked) and
// works down what's left, so a cap here would hand it the same done books
// for ever. Database only
//
// Only a series with its final volume list saved (seriesService.ts
// saveFinalList): pricing a book saves its row, and every row's title feeds
// knownVolumesBySeries, which files "One Piece (Omnibus Edition), Vol. 1"
// under One Piece. A series with a final list ignores such rows (they
// aren't its volumes); one without would count an omnibus as its vol. 1
const sharedEditions = sharedByJobs(() => readEditionBooks(new Date()));
export const editionBooks = (now = new Date()) =>
  inBackground() ? sharedEditions() : readEditionBooks(now);

async function readEditionBooks(now: Date) {
  const [rows, finals, everySeries, shelved] = await Promise.all([
    prisma.seriesVolumes.findMany({
      // today's lists only: older versions' are left behind on purpose
      // (volumesKey.ts), and an old final list doesn't settle a series
      where: {
        key: { startsWith: VOLUMES_KEY_VERSION, endsWith: ":editions" },
      },
      select: { key: true, volumes: true },
    }),
    prisma.seriesVolumes.findMany({
      where: { key: { startsWith: VOLUMES_KEY_VERSION, endsWith: FINAL } },
      select: { key: true },
    }),
    knownSeries(),
    prisma.manga.findMany({
      where: { userId: { not: null } },
      select: { name: true },
      distinct: ["name"],
    }),
  ]);
  const onShelf = new Set(shelved.map((m) => slugify(m.name)));
  // each series' place: on a shelf first, then by popularity
  const rank = new Map<string, number>();
  for (const series of everySeries)
    rank.set(
      editionsKey(series.name),
      (onShelf.has(slugify(series.name)) ? 0 : 1e6) +
        (series.popularityRank ?? 5e5),
    );
  const today = now.toISOString().slice(0, 10);
  const isbns: string[] = [];
  const ordered = [...rows].sort(
    (a, b) => (rank.get(a.key) ?? 2e6) - (rank.get(b.key) ?? 2e6),
  );
  const settled = new Set(finals.map((row) => row.key));
  for (const row of ordered) {
    if (!settled.has(row.key.slice(0, -":editions".length) + FINAL)) continue;
    const lines = row.volumes as unknown as EditionLine[];
    if (!Array.isArray(lines)) continue;
    for (const line of lines)
      for (const book of line.books ?? [])
        if (book.isbn13 && outOn(book.published, today))
          isbns.push(book.isbn13.trim());
  }
  return [...new Set(isbns)];
}
