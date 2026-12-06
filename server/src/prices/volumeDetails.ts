// What a volume's page says about the book itself ("About this volume"):
// its English release date, page count, the publisher's description, and
// its list price. A trusted source's word first (a collector's list:
// trustedBooks.ts), the catalog's (Google Books: models/volumeDetails.ts)
// for what it doesn't say. The list price is the trusted source's alone.
//
// Google's details mostly come free, kept from the series searches the site
// makes anyway. The rest are filled slowly, a few lookups a day
// (DAILY_LOOKUPS, counted in api_usage like the other allowances), the
// pages people opened first. A book asked about is never asked again
import config from "../config/config.js";
import { claimApiCall } from "../models/apiAllowance.js";
import { googleBackgroundLeft } from "./callLog.js";
import {
  knownDay,
  savedDaysOf,
  saveVolumeDetails,
  volumeDetailsOf,
  volumesWithoutDetails,
} from "../models/volumeDetails.js";
import { fillSwitchOn, startEvery } from "../collector/fillShared.js";
import { googleDetailsOf } from "./sources/googleBooksCatalog.js";
import { trustedAbout } from "./trustedBooks.js";
import { surelyOut } from "./preorder.js";
import priceQueries from "../models/priceQueries.js";
import { finalKey } from "./seriesCache.js";
import { editionsKey } from "./volumesKey.js";
import type { EditionLine } from "./editionLines.js";

export type VolumeAbout = {
  published: string | null;
  pages: number | null;
  description: string | null;
  listCents: number | null;
};

// A book's release day, from what's saved of it, the most exact source
// first: a collector's list (trustedBooks.ts), then Penguin Random House's
// own on-sale day (the distributor: Google has reprint days for some Dark
// Horse books), then Google's, then Open Library's month (volumeDays.ts).
// The one rule for it, withDaysFilled: the series' lists (withKnownDays),
// the edition lines (linesWithKnownDays) and a volume's own page
// (volumeAbout, which asks its list) all read it, so a volume's page and
// its list never say two different days
// (ANN's, from its encyclopedia's release list, sometimes a month alone and
// least checked, comes after Google's)
export type SourceDays = {
  trusted?: string | null;
  prh?: string | null;
  google?: string | null;
  ann?: string | null;
  openlibrary?: string | null;
};
const DAY_ORDER = ["trusted", "prh", "google", "ann", "openlibrary"] as const;
// the first source with a full day, else the first with a month (a year
// alone is none: a later source's day says more than a source ranked first)
function firstDay(days: SourceDays) {
  const usable = DAY_ORDER.flatMap((source) => {
    const day = knownDay(days[source]);
    return day ? [{ source, day }] : [];
  });
  return usable.find(({ day }) => day.length === 10) ?? usable[0] ?? null;
}
export const dayOf = (days: SourceDays) => firstDay(days)?.day ?? null;

// A book's saved day, and whether it's exact: a collector's list's or PRH's,
// which correct a day the list has (a list's days are Google's, some of
// them a reprint's)
export type KnownDay = { day: string; exact: boolean };
// (only a full day is exact: a trusted month never corrects a list's day)
export function knownDayOf(days: SourceDays): KnownDay | null {
  const first = firstDay(days);
  if (!first) return null;
  return {
    day: first.day,
    exact:
      (first.source === "trusted" || first.source === "prh") &&
      first.day.length === 10,
  };
}

type Dated = {
  isbn13: string;
  volume?: number | null;
  published?: string | null;
};

// The volumes with their saved days:
//   a day the list lacks (or a year alone): the saved one, once it's surely out (a month only
//     once it's over: preorder.ts surelyOut). Whether a volume is still to
//     come is the list's call
//   a day the list has: kept, unless the saved one is exact and both are
//     out (Google's 2023 reprint day for Berserk 29 gives way to PRH's)
//   never a day later than a later volume's: that's a reprint's, not when
//     it came out. Then the list's own (or none) stays
export function withDaysFilled<T extends Dated>(
  volumes: T[],
  days: Map<string, KnownDay>,
  now = new Date(),
): T[] {
  const changed = new Set<number>();
  const result = volumes.map((v, i) => {
    const known = days.get(v.isbn13.trim());
    if (!known || !surelyOut(known.day, now) || known.day === v.published)
      return v;
    const corrects = known.exact && surelyOut(v.published, now);
    // (a year alone, as some edition books have, is no day: any source's
    // day or month says more)
    if (knownDay(v.published) && !corrects) return v;
    changed.add(i);
    return { ...v, published: known.day };
  });
  // from the last volume back: the earliest day of any volume after this one
  const order = result
    .map((v, i) => ({ v, i }))
    .filter(({ v }) => v.volume != null)
    .sort((a, b) => b.v.volume! - a.v.volume!);
  // (a later book's full days only set the bar: a year alone, "2019", says
  // nothing against "2019-06-01". A month or year here counts from its
  // first day: "2024-05" is past a later book's "2020-07-07")
  const fullDay = (day?: string | null): day is string => day?.length === 10;
  const firstDay = (day: string) => `${day}-01-01`.slice(0, 10);
  let earliestAfter: string | null = null;
  for (const { v, i } of order) {
    if (
      changed.has(i) &&
      earliestAfter &&
      v.published &&
      firstDay(v.published) > earliestAfter
    ) {
      result[i] = volumes[i]!;
      continue;
    }
    const day = result[i]!.published;
    if (fullDay(day) && (!earliestAfter || day < earliestAfter))
      earliestAfter = day;
  }
  return result;
}

// the saved days of many books at once, by ISBN (knownDayOf)
export async function knownDaysOf(isbns: string[]) {
  const saved = await savedDaysOf(isbns);
  const days = new Map<string, KnownDay>();
  const all = new Set(
    [
      saved.trusted,
      saved.prh,
      saved.google,
      saved.ann,
      saved.openlibrary,
    ].flatMap((m) => [...m.keys()]),
  );
  for (const isbn of all) {
    const known = knownDayOf({
      trusted: saved.trusted.get(isbn),
      prh: saved.prh.get(isbn),
      google: saved.google.get(isbn),
      ann: saved.ann.get(isbn),
      openlibrary: saved.openlibrary.get(isbn),
    });
    if (known) days.set(isbn, known);
  }
  return days;
}

const noDays = () => new Map<string, KnownDay>();

// a series' volumes with their saved days (withDaysFilled); as they were
// when the database can't be read
export async function withKnownDays<T extends Dated>(volumes: T[]) {
  const days = await knownDaysOf(volumes.map((v) => v.isbn13)).catch(noDays);
  return withDaysFilled(volumes, days);
}

// An edition line's books as a list of volumes: numbered as the edition
// numbers them, so a book's neighbours are the line's
const asVolumes = (line: EditionLine) =>
  line.books.map((book) => ({
    isbn13: book.isbn13 ?? "",
    volume: book.number,
    published: book.published ?? null,
  }));

// Omnibus and deluxe lines with their books' saved days, by the same rule
// as a series' volumes. For the pages that show them (the series page's
// editions, /editions, a series' crawler text). Never for alerts: those
// read the lines as saved (collector/shelfSeries.ts), as they read the
// singles' lists
export const lineIsbns = (lines: EditionLine[]) =>
  // (a saved failed build, [{ failed: true }], has no books)
  lines.flatMap((line) =>
    (line.books ?? []).flatMap((book) => book.isbn13 ?? []),
  );
export async function linesWithKnownDays<L extends EditionLine>(lines: L[]) {
  const isbns = lineIsbns(lines);
  if (!isbns.length) return lines;
  return linesWithDays(lines, await knownDaysOf(isbns).catch(noDays));
}
// the same, given the days (many series' lines at once: /editions)
export function linesWithDays<L extends EditionLine>(
  lines: L[],
  days: Map<string, KnownDay>,
) {
  return lines.map((line) => {
    if (!line.books) return line;
    const dated = withDaysFilled(asVolumes(line), days);
    return {
      ...line,
      books: line.books.map((book, i) =>
        dated[i]!.published === (book.published ?? null)
          ? book
          : { ...book, published: dated[i]!.published },
      ),
    };
  });
}

// The list a book is in, as saved: its series' volumes, or the edition
// line holding it. For its page's day, so the page says what the list says
async function savedListOf(
  seriesName: string,
  isbn13: string,
): Promise<Dated[] | null> {
  const [singles, editions] = await Promise.all([
    priceQueries.getSeriesVolumes(finalKey(seriesName)).catch(() => null),
    priceQueries.getSeriesVolumes(editionsKey(seriesName)).catch(() => null),
  ]);
  const holds = (list: Dated[]) => list.some((v) => v.isbn13.trim() === isbn13);
  if (singles && holds(singles.volumes)) return singles.volumes;
  const lines = (editions?.volumes ?? []) as unknown as EditionLine[];
  const line = Array.isArray(lines)
    ? lines.find((l) => l.books?.some((b) => b.isbn13?.trim() === isbn13))
    : null;
  return line ? asVolumes(line) : null;
}

// One book's "About this volume", or null when nothing is known. Its day
// as its series' saved list (or edition line) shows it, given every
// source's (withDaysFilled); a book in neither, its saved day alone
export async function volumeAbout(
  isbn13: string,
  seriesName?: string | null,
): Promise<VolumeAbout | null> {
  const isbn = isbn13.trim();
  const list = (seriesName && (await savedListOf(seriesName, isbn))) || [
    { isbn13: isbn },
  ];
  const [trusted, catalog, days] = await Promise.all([
    trustedAbout(isbn).catch(() => null),
    volumeDetailsOf(isbn).catch(() => null),
    knownDaysOf(list.map((v) => v.isbn13)).catch(noDays),
  ]);
  const published =
    withDaysFilled(list, days).find((v) => v.isbn13.trim() === isbn)
      ?.published ?? null;
  const about = {
    // "Out in English" only once it surely is: a preorder has its own line
    published: surelyOut(published) ? published : null,
    pages: trusted?.pages ?? catalog?.pages ?? null,
    description: trusted?.description ?? catalog?.description ?? null,
    listCents: trusted?.listCents ?? null,
  };
  return Object.values(about).some((v) => v != null) ? about : null;
}

// ---------- the slow fill ----------

// lookups a day, of Google's 1,000 free ones: series lists, covers and
// ebook prices keep the rest
export const DAILY_LOOKUPS = 100;
// a few at a time, every quarter hour, so a day's run is spread out
const PER_RUN = 5;
const EVERY_MS = 15 * 60 * 1000;
const budgetLabel = () =>
  `gbooks-details:${new Date().toISOString().slice(0, 10)}`;

// Asks Google about a few books with no details yet. Stops at the day's
// allowance, or when Google can't be asked (a book it couldn't answer for
// is tried again another day); returns how many were asked
export async function fillDetails(howMany = PER_RUN) {
  if (!config.GOOGLE_BOOKS_API_KEY) return 0;
  // the background's share of Google used up: none of this fill's own taken
  if (!(await googleBackgroundLeft())) return 0;
  let asked = 0;
  for (const isbn13 of await volumesWithoutDetails(howMany)) {
    if (!(await claimApiCall(budgetLabel(), DAILY_LOOKUPS))) break;
    const details = await googleDetailsOf(isbn13).catch(() => null);
    if (!details) break;
    await saveVolumeDetails([details]);
    asked++;
  }
  return asked;
}

// on where the other background fills are (production, or PRICE_FILL=on)
export function startDetailsFill() {
  if (!fillSwitchOn() || !config.GOOGLE_BOOKS_API_KEY) return;
  startEvery("Volume details", () => fillDetails(), {
    everyMs: EVERY_MS,
    firstAfterMs: 5 * 60_000,
  });
  console.log(`Volume details: up to ${DAILY_LOOKUPS} Google lookups a day`);
}
