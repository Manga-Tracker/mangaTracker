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
import { notOutYet } from "./preorder.js";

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
// The one rule for it: the volume's page (volumeAbout) and the series' lists
// (withKnownDays) both read it, so a volume never has a day on its page and
// none in its list
export type SourceDays = {
  trusted?: string | null;
  prh?: string | null;
  google?: string | null;
  openlibrary?: string | null;
};
export const dayOf = (days: SourceDays) =>
  days.trusted ?? days.prh ?? days.google ?? days.openlibrary ?? null;

type Dated = {
  isbn13: string;
  volume?: number | null;
  published?: string | null;
};

// The volumes, each the catalog left without a day given its saved one.
// Only a day already past: whether a volume is out is the series list's
// call (preorder.ts). And never a day later than a later volume's: that's a
// reprint's (Berserk vol. 29 reprinted in 2023), not when it came out. A
// day the list already has is never replaced
export function withDaysFilled<T extends Dated>(
  volumes: T[],
  days: Map<string, string>,
  now = new Date(),
): T[] {
  const filled = new Set<number>();
  const result = volumes.map((v, i) => {
    if (v.published) return v;
    const day = knownDay(days.get(v.isbn13.trim()));
    if (!day || notOutYet(day, now)) return v;
    filled.add(i);
    return { ...v, published: day };
  });
  // from the last volume back: the earliest day of any volume after this one
  const order = result
    .map((v, i) => ({ v, i }))
    .filter(({ v }) => v.volume != null)
    .sort((a, b) => b.v.volume! - a.v.volume!);
  let earliestAfter: string | null = null;
  for (const { v, i } of order) {
    if (filled.has(i) && earliestAfter && v.published! > earliestAfter) {
      result[i] = volumes[i]!;
      continue;
    }
    if (v.published && (!earliestAfter || v.published < earliestAfter))
      earliestAfter = v.published;
  }
  return result;
}

// the saved days of many books at once, by ISBN (dayOf's order)
export async function knownDaysOf(isbns: string[]) {
  const saved = await savedDaysOf(isbns);
  const days = new Map<string, string>();
  const all = new Set(
    [saved.trusted, saved.prh, saved.google, saved.openlibrary].flatMap((m) => [
      ...m.keys(),
    ]),
  );
  for (const isbn of all) {
    const day = dayOf({
      trusted: saved.trusted.get(isbn),
      prh: saved.prh.get(isbn),
      google: saved.google.get(isbn),
      openlibrary: saved.openlibrary.get(isbn),
    });
    if (day) days.set(isbn, day);
  }
  return days;
}

// a series' volumes with their saved days filled in (withDaysFilled); as
// they were when the database can't be read
export async function withKnownDays<T extends Dated>(volumes: T[]) {
  const days = await knownDaysOf(volumes.map((v) => v.isbn13)).catch(
    () => new Map<string, string>(),
  );
  return withDaysFilled(volumes, days);
}

// one book's "About this volume", or null when nothing is known
export async function volumeAbout(isbn13: string): Promise<VolumeAbout | null> {
  const [trusted, catalog, days] = await Promise.all([
    trustedAbout(isbn13).catch(() => null),
    volumeDetailsOf(isbn13).catch(() => null),
    // its day from every source, in dayOf's order
    knownDaysOf([isbn13]).catch(() => new Map<string, string>()),
  ]);
  const published = days.get(isbn13.trim()) ?? null;
  const about = {
    // "Out in English" only once it is: a preorder has its own line
    published: published && !notOutYet(published) ? published : null,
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
