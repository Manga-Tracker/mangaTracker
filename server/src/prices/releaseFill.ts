// The release fill: each week, for each series (the most popular first),
// what Penguin Random House and Anime News Network say of its printed books,
// saved as trusted books (releaseRecords.ts says how). The series' lists
// take them by the rules every trusted book goes by, as they're rebuilt:
//   its own list (trustedBooks.ts applyTrusted): a volume the catalogs
//     missed, an upcoming one's day, a wrong ISBN two sources agree on
//   its edition lines (editionSource.ts): the edition books, with the
//     volumes a source says each holds
// So nothing here touches a list, an alert or a page: those read the lists
// as they always have.
//
// For each series, a run asks:
//   PRH    a search by its name (its series and editions' series), each of
//          those series' books, and the back cover of an edition book no
//          source says the volumes of (once per book)
//   ANN    its entry: found once by name, among the ones sharing two or more
//          of its ISBNs, then asked straight by id
import config from "../config/config.js";
import { claimApiCall } from "../models/apiAllowance.js";
import priceQueries from "../models/priceQueries.js";
import {
  type Answered,
  releaseCheckedAt,
  markReleaseChecked,
  notePrhImprints,
  releaseSourceOf,
  seriesKeyFits,
  shelfSeriesKeys,
  saveFoundBooks,
  saveReleaseSource,
} from "../models/releaseSources.js";
import {
  fillSwitchOn,
  knownSeries,
  startEvery,
} from "../collector/fillShared.js";
import { isNovelName } from "./lightNovel.js";
import { finalKey } from "./seriesCache.js";
import { trustedSeriesKey } from "./trustedBooks.js";
import {
  fromAnn,
  fromPenguin,
  holdsFromBlurb,
  mergeFound,
  ownPenguinSeries,
  type FoundBook,
} from "./releaseRecords.js";
import {
  claimPenguinCall,
  notPenguins,
  penguinAskable,
  penguinPageOf,
  type PenguinPage,
  penguinSeriesOf,
  penguinTitlesOf,
  type PenguinTitle,
} from "./sources/penguin.js";
import {
  annManga,
  annMangas,
  annOtherNames,
  annSearch,
  type AnnManga,
} from "./sources/ann.js";
import { fillCalendar } from "./releaseCalendar.js";
import type { SeriesInfo } from "./types.js";

// a day's asking of ANN (one a second; PRH's: sources/penguin.ts)
export const ANN_DAILY = 600;
// each run, every ten minutes: six series, their ANN entries asked for
// together (so a week's looks, about 1,000, take a day or two)
const SERIES_PER_RUN = 6;
const EVERY_MS = 10 * 60 * 1000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
// books' pages read in one series' look, at most (a long series' are read
// over a few weeks)
const MOST_PAGES = 40;
// ISBNs an ANN entry must share with the series to be its
const SHARED_TO_MATCH = 2;
// a series ANN has no entry for is searched again after this long
const ANN_SEARCH_AGAIN_MS = 30 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
// a look that failed is due again in a day (checked "six days ago")
const againInADay = (now: Date) => new Date(now.getTime() - WEEK_MS + DAY_MS);

const today = () => new Date().toISOString().slice(0, 10);
const claimPenguin = () => claimPenguinCall(today());
const claimAnn = () => claimApiCall(`ann:${today()}`, ANN_DAILY);
// a day's share used: the run stops there, nothing saved as "none"
class OutOfCalls extends Error {}
// ANN's share of the day used: ANN counts as down for the rest of the run
// (PRH still asked, the series looked at again in a day), never the run's
// end: PRH's work goes on while ANN waits for its new day
class AnnUsedUp extends Error {}
// the day "ANN's day used up" was last said
let usedUpSaid = "";

// ---------- the queue ----------

// the manga series not looked at this week: the ones on readers' shelves
// first, then the most popular (one with no saved list too: what's found
// waits for its list)
export async function releaseQueue(now = Date.now()): Promise<SeriesInfo[]> {
  const [series, checked, shelf] = await Promise.all([
    knownSeries(),
    releaseCheckedAt(),
    shelfSeriesKeys(),
  ]);
  const onShelf = (one: SeriesInfo) =>
    Number(shelf.has(trustedSeriesKey(one.name)));
  return series
    .filter((one) => !isNovelName(one.name) && seriesKeyFits(one.name))
    .filter((one) => {
      const at = checked.get(trustedSeriesKey(one.name));
      return !at || now - at.getTime() >= WEEK_MS;
    })
    .sort(
      (a, b) =>
        onShelf(b) - onShelf(a) ||
        (a.popularityRank ?? Infinity) - (b.popularityRank ?? Infinity),
    );
}

// ---------- one series ----------

// The ANN entry that's this series: of those found by name, the one
// sharing the most of its ISBNs, at least SHARED_TO_MATCH (or all of a
// shorter list's). null when none does
export function pickAnnEntry(
  found: AnnManga[],
  ours: Set<string>,
): AnnManga | null {
  const need = Math.min(SHARED_TO_MATCH, ours.size);
  if (!need) return null;
  let best: AnnManga | null = null;
  let bestShared = 0;
  for (const entry of found) {
    const shared = entry.releases.filter((r) => ours.has(r.isbn13)).length;
    if (shared > bestShared) {
      best = entry;
      bestShared = shared;
    }
  }
  return bestShared >= need ? best : null;
}

type Looked = {
  books: FoundBook[];
  prhCodes: string[];
  annId: number | null;
  blurbHolds: Record<string, number[]>;
  // which sources answered in full (releaseSources.ts saveFoundBooks)
  answered: Answered;
  // the manga publishers PRH's books came from (releaseCalendar.ts)
  imprints: { code: string; name: string }[];
  // when ANN was last searched for it
  annSearchedAt: Date | null;
  // a source failed (down, refused): the series is looked at again in a
  // day, not a week
  failed: boolean;
  // ANN failed: not asked again this run
  annFailed: boolean;
  // ANN's share of the day was used up (said once a run: fillReleases)
  annUsedUp: boolean;
};

// The volumes read off the pages of two edition books with different
// numbers ("1,2,3"): the series' blurb, said of every book, not what one
// holds, so neither takes them. Each ISBN counts once, by the number either
// source gives it (ANN's "(GN 1-3)" has none, PRH's same book has 1); a
// book with no number is no evidence, and the hardcover and paperback of
// one book share a number
export function seriesBlurbs(
  books: FoundBook[],
  pagesRead: Record<string, number[]>,
): Set<string> {
  const numberOf = new Map<string, number>();
  for (const book of books)
    if (book.kind === "edition" && book.number != null)
      if (!numberOf.has(book.isbn13)) numberOf.set(book.isbn13, book.number);
  const numbersSaying = new Map<string, Set<number>>();
  for (const [isbn13, number] of numberOf) {
    const said = pagesRead[isbn13]?.join();
    if (!said) continue;
    numbersSaying.set(said, (numbersSaying.get(said) ?? new Set()).add(number));
  }
  return new Set(
    [...numbersSaying].filter(([, n]) => n.size > 1).map(([said]) => said),
  );
}

// What the sources say of one series' books. `listed`: the ISBNs of its
// saved list
export async function lookAtSeries(
  name: string,
  listed: string[],
  known: {
    annId: number | null;
    blurbHolds: Record<string, number[]>;
    prhCodes?: string[];
    // its ANN entry, already asked for with the run's others (null: ANN
    // has none by its id); undefined: not asked yet
    annEntry?: AnnManga | null;
    // ANN failed earlier in the run: not asked again till the next
    annDown?: boolean;
    annSearchedAt?: Date | null;
  },
  now = new Date(),
): Promise<Looked> {
  const ours = new Set(listed);
  const answered: Answered = { prh: false, ann: false };
  let failed = false;
  let annFailed = false;
  let annUsedUp = false;

  // PRH: the series and its editions' series (the ones found before kept:
  // a long series' can fall out of a search's answers), each one's books.
  // PRH counts as answering only when it had a series to ask and gave all
  // of each: without a key, or finding none, its books saved before stay
  const titles: PenguinTitle[] = [];
  let prhCodes: string[] = known.prhCodes ?? [];
  if (penguinAskable()) {
    try {
      if (!(await claimPenguin())) throw new OutOfCalls();
      const found = ownPenguinSeries(name, await penguinSeriesOf(name));
      prhCodes = [...new Set([...found.map((one) => one.code), ...prhCodes])];
      let complete = prhCodes.length > 0;
      const gone = new Set<string>();
      for (const code of prhCodes) {
        if (!(await claimPenguin())) throw new OutOfCalls();
        const books = await penguinTitlesOf(code);
        if (books.gone) gone.add(code);
        titles.push(...books.titles);
        complete &&= books.complete;
      }
      prhCodes = prhCodes.filter((code) => !gone.has(code));
      answered.prh = complete;
    } catch (e) {
      if (e instanceof OutOfCalls) throw e;
      console.error("Releases: PRH stopped:", (e as Error).message);
      // (half an answer isn't matched or merged: its books stay as saved)
      titles.length = 0;
      failed = true;
    }
  }
  for (const t of titles) ours.add(t.isbn13);

  // ANN: its entry, by id once known. One not found (0) is searched again
  // monthly, as ANN may add it; a series with no ISBN to match one by
  // isn't searched at all
  let annId = known.annId;
  let annSearchedAt = known.annSearchedAt ?? null;
  let entry: AnnManga | null = null;
  const searchDue =
    ours.size > 0 &&
    (!annSearchedAt ||
      now.getTime() - annSearchedAt.getTime() >= ANN_SEARCH_AGAIN_MS);
  try {
    // (ANN down: a failure only for a series that would have asked it)
    if (known.annDown) {
      if (annId || searchDue) failed = true;
    } else if (annId) {
      // (the run asked for its series' entries together: fillReleases)
      if (known.annEntry !== undefined) entry = known.annEntry;
      else {
        if (!(await claimAnn())) throw new AnnUsedUp();
        entry = await annManga(annId);
      }
      // an entry ANN no longer has (merged, taken down) says nothing of the
      // books: it's searched for again next week
      if (entry) answered.ann = true;
      else {
        annId = 0;
        // (searched again next week, not after the monthly wait)
        annSearchedAt = null;
      }
    } else if (searchDue) {
      if (!(await claimAnn())) throw new AnnUsedUp();
      entry = pickAnnEntry(await annSearch(name), ours);
      // none by its main name: by its other names ("The Apothecary
      // Diaries" is ANN's "Apothecary Diaries")
      if (!entry) {
        if (!(await claimAnn())) throw new AnnUsedUp();
        const ids = await annOtherNames(name);
        if (ids.length) {
          if (!(await claimAnn())) throw new AnnUsedUp();
          entry = pickAnnEntry([...(await annMangas(ids)).values()], ours);
        }
      }
      annId = entry?.id ?? 0;
      answered.ann = true;
      // (only a search that finished: one that failed is tried in a day)
      annSearchedAt = now;
    }
  } catch (e) {
    if (e instanceof OutOfCalls) throw e;
    // (used up is no error: said once a run, by fillReleases)
    if (e instanceof AnnUsedUp) annUsedUp = true;
    else console.error("Releases: ANN stopped:", (e as Error).message);
    failed = true;
    annFailed = true;
  }
  const fromAnnBooks = (entry?.releases ?? []).flatMap(
    (release) => fromAnn(name, release) ?? [],
  );

  // Each book's page on PRH, read once (`pagesRead`, by ISBN: the volumes
  // it says it collects, [] for none): its description and cover go on
  // the book, and an edition book no source says the volumes of takes
  // what its back cover says (Dark Horse's Berserk Deluxe, only in ANN's
  // list by number, says "collecting volumes 1–3" there). Edition books
  // still missing their volumes first, then the newest. A coming book
  // with no cover yet is read again next week
  const penguinBooks = titles.flatMap((t) => fromPenguin(name, t) ?? []);
  const annHolds = new Map(
    fromAnnBooks.map((book) => [book.isbn13, book.holds]),
  );
  const pagesRead = { ...known.blurbHolds };
  const needsVolumes = (book: FoundBook) =>
    book.kind === "edition" &&
    !book.holds.length &&
    !annHolds.get(book.isbn13)?.length;
  // (each book once; never one of a publisher PRH doesn't sell)
  const once = new Set<string>();
  const unread = [...penguinBooks, ...fromAnnBooks]
    .filter(
      (book) =>
        !(book.isbn13 in pagesRead) &&
        !notPenguins(book.isbn13) &&
        !once.has(book.isbn13) &&
        Boolean(once.add(book.isbn13)),
    )
    .sort(
      (a, b) =>
        Number(needsVolumes(b)) - Number(needsVolumes(a)) ||
        (b.published ?? "").localeCompare(a.published ?? ""),
    );
  const pages = new Map<string, PenguinPage>();
  let asked = 0;
  for (const book of unread) {
    if (!penguinAskable()) break;
    if (asked >= MOST_PAGES || !(await claimPenguin())) break;
    asked++;
    const page = await penguinPageOf(book.isbn13).catch((e: Error) => e);
    // PRH not answering: none of this series' other pages this time (each
    // would wait out the same), and the series is looked at again in a day
    if (page instanceof Error) {
      console.error("Releases: PRH pages stopped:", page.message);
      failed = true;
      break;
    }
    if (page) pages.set(book.isbn13, page);
    // read for good: PRH has no page for it, or gave its cover, or it's out
    // (a coming book with no cover yet is read again next week)
    const coming = !book.published || book.published > today();
    if (!page || page.coverUrl || !coming)
      pagesRead[book.isbn13] = holdsFromBlurb(page?.words);
  }
  const saidTwice = seriesBlurbs([...penguinBooks, ...fromAnnBooks], pagesRead);
  const withPage = (book: FoundBook): FoundBook => {
    const page = pages.get(book.isbn13);
    const read = pagesRead[book.isbn13] ?? holdsFromBlurb(page?.words);
    const said = saidTwice.has(read.join()) ? [] : read;
    return {
      ...book,
      ...(page
        ? { description: page.description, coverUrl: page.coverUrl }
        : {}),
      ...(needsVolumes(book) && said.length ? { holds: said } : {}),
    };
  };

  return {
    books: mergeFound(penguinBooks.map(withPage), fromAnnBooks.map(withPage)),
    prhCodes,
    annId,
    blurbHolds: pagesRead,
    answered,
    imprints: titles.flatMap((t) =>
      t.manga && t.imprintCode && t.publisher
        ? [{ code: t.imprintCode, name: t.publisher }]
        : [],
    ),
    annSearchedAt,
    failed,
    annFailed,
    annUsedUp,
  };
}

// one series looked at and what was found saved; how many books
export async function fillSeries(
  series: SeriesInfo,
  now = new Date(),
  annEntries?: Map<number, AnnManga> | "down",
) {
  const seriesKey = trustedSeriesKey(series.name);
  const [saved, known] = await Promise.all([
    priceQueries.getSeriesVolumes(finalKey(series.name)),
    releaseSourceOf(seriesKey),
  ]);
  const listed = (saved?.volumes ?? []).map((v) => v.isbn13.trim());
  const annId = known?.annId ?? null;
  const looked = await lookAtSeries(
    series.name,
    listed,
    {
      annId,
      annSearchedAt: known?.annSearchedAt ?? null,
      blurbHolds: known?.blurbHolds ?? {},
      prhCodes: known?.prhCodes ?? [],
      annDown: annEntries === "down",
      ...(annId && annEntries instanceof Map
        ? { annEntry: annEntries.get(annId) ?? null }
        : {}),
    },
    now,
  );
  const count = await saveFoundBooks(
    { name: series.name, seriesKey },
    looked.books,
    looked.answered,
  );
  await notePrhImprints(looked.imprints);
  await saveReleaseSource(
    {
      seriesKey,
      name: series.name,
      prhCodes: looked.prhCodes,
      annId: looked.annId,
      annSearchedAt: looked.annSearchedAt,
      blurbHolds: looked.blurbHolds,
    },
    // (a source that failed: looked at again in a day)
    looked.failed ? againInADay(now) : now,
  );
  return {
    count,
    annFailed: looked.annFailed,
    annUsedUp: looked.annUsedUp,
  };
}

// one run: the next few series due
export async function fillReleases(howMany = SERIES_PER_RUN) {
  // PRH's coming books, of the publishers due this week
  await fillCalendar().catch((e: Error) =>
    console.error("Calendar:", e.message),
  );
  const queue = (await releaseQueue()).slice(0, howMany);
  // the run's ANN entries known by id, asked for together (one request)
  const ids = (
    await Promise.all(
      queue.map((one) => releaseSourceOf(trustedSeriesKey(one.name))),
    )
  ).flatMap((row) => (row?.annId ? [row.annId] : []));
  // (ANN failing that one: down for the rest of the run, not asked again
  // by each series)
  let annEntries: Map<number, AnnManga> | "down" | undefined;
  if (ids.length && (await claimAnn()))
    annEntries = await annMangas(ids).catch((e: Error) => {
      console.error("Releases: ANN stopped:", e.message);
      return "down" as const;
    });
  for (const series of queue) {
    const now = new Date();
    try {
      const done = await fillSeries(series, now, annEntries);
      // (said once a day, not on each run till ANN's count resets)
      if (done.annUsedUp && usedUpSaid !== today()) {
        usedUpSaid = today();
        console.log("Releases: ANN's day used up, PRH alone till it resets");
      }
      if (done.annFailed) annEntries = "down";
    } catch (e) {
      if (e instanceof OutOfCalls) return;
      console.error(`Releases: ${series.name}:`, (e as Error).message);
      // looked at again in a day, not first in every run's queue
      await markReleaseChecked(
        trustedSeriesKey(series.name),
        series.name,
        againInADay(now),
      ).catch(() => {});
    }
  }
}

// on where the other background fills are (production, or PRICE_FILL=on)
export function startReleaseFill() {
  if (!fillSwitchOn()) return;
  startEvery("Releases", () => fillReleases(), {
    everyMs: EVERY_MS,
    firstAfterMs: 9 * 60_000,
  });
  console.log(
    `Releases: PRH ${config.PENGUIN_KEY ? "on" : "off (no PENGUIN_KEY)"}, ANN on, ${SERIES_PER_RUN} series every ${EVERY_MS / 60_000} minutes`,
  );
}
