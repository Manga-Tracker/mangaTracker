// Release days for the books on the series lists that no catalog dated: a
// slow background fill from two more sources, kept in volume_days
// (models/volumeDays.ts). Which source wins is volumeDetails.ts dayOf.
//
//   prh          Penguin Random House's own on-sale day (sources/penguin.ts):
//                exact, for the books it sells (Kodansha, Dark Horse...)
//   openlibrary  Open Library's record (sources/catalog.ts): only for a book
//                no better source dates, and only its month. Checked
//                2026-12-06 against 78 known days: the same day 58 times,
//                but 18 two or three weeks off; the month is right
//
// Each source is asked about a book once; one that had nothing is asked
// again after ASK_AGAIN_DAYS (catalogs add books). A day a run's asking
// can't get (a source down, the day's share used) stops that source's run.
import { claimApiCall } from "../models/apiAllowance.js";
import {
  booksForOpenLibrary,
  booksForPenguin,
  saveVolumeDay,
} from "../models/volumeDays.js";
import { fillSwitchOn, startEvery } from "../collector/fillShared.js";
import { BATCH, penguinAskable, penguinBooksOf } from "./sources/penguin.js";

// ISBN blocks of manga publishers PRH doesn't distribute: VIZ Media
// (978-1-4215, 978-1-9747, 978-1-56931, through Simon & Schuster) and Yen
// Press (978-1-9753, 978-0-316, through Hachette). Their books are never
// asked of PRH
const NOT_PENGUINS = ["9781421", "9781974", "97815693", "9781975", "9780316"];
export const notPenguins = (isbn13: string) =>
  NOT_PENGUINS.some((block) => isbn13.startsWith(block));
import { openLibraryDateOf } from "./sources/catalog.js";

// a day's asking, of each: PRH allows 5,000,000; Open Library is shared and
// free, and its queue gives visitors' pages first go (sources/openLibrary.ts)
export const PENGUIN_DAILY = 2000;
export const OPEN_LIBRARY_DAILY = 300;
// each run, every five minutes: the day's share spread out (PRH's books
// asked BATCH at a time: three calls)
const PENGUIN_PER_RUN = 60;
const OPEN_LIBRARY_PER_RUN = 2;
const EVERY_MS = 5 * 60 * 1000;
const ASK_AGAIN_DAYS = 90;
// a day still to come is asked again weekly: publishers move them
const COMING_AGAIN_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

// a month's names as dates write them, short and long
const MONTHS: Record<string, number> = {};
[
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
].forEach((name, i) => {
  MONTHS[name] = i + 1;
  MONTHS[name.slice(0, 3)] = i + 1;
});
MONTHS.sept = 9;

// The month of a date as Open Library writes it ("Jul 23, 2024", "July
// 2024", "23 Sept. 2024", "2024-07-23"): "2024-07". null for a year alone
// ("2025") or anything else
export function monthOf(written: string | null | undefined) {
  const text = (written ?? "").trim().toLowerCase();
  const iso = /^(\d{4})-(\d{2})(-\d{2})?$/.exec(text);
  const month = iso
    ? Number(iso[2])
    : (text.match(/[a-z]+/g) ?? []).map((w) => MONTHS[w]).find(Boolean);
  const year = iso ? iso[1] : /\b(\d{4})\b/.exec(text)?.[1];
  if (!year || !month || month > 12) return null;
  return `${year}-${String(month).padStart(2, "0")}`;
}

const today = () => new Date().toISOString().slice(0, 10);

// a few books PRH hasn't been asked about; returns how many were asked
export async function fillFromPenguin(
  howMany = PENGUIN_PER_RUN,
  now = Date.now(),
) {
  if (!penguinAskable()) return 0;
  const books = await booksForPenguin(
    howMany,
    new Date(now - ASK_AGAIN_DAYS * DAY_MS),
    new Date(now - COMING_AGAIN_DAYS * DAY_MS),
    new Date(now).toISOString().slice(0, 10),
  );
  // books of publishers PRH doesn't sell: noted as asked, no call spent
  // (so Open Library dates them next)
  const theirs = books.filter(notPenguins);
  for (const isbn13 of theirs) await saveVolumeDay(isbn13, "prh", null);
  const ours = books.filter((isbn13) => !notPenguins(isbn13));
  let asked = theirs.length;
  for (let i = 0; i < ours.length; i += BATCH) {
    const batch = ours.slice(i, i + BATCH);
    if (!(await claimApiCall(`prh-days:${today()}`, PENGUIN_DAILY))) break;
    const found = await penguinBooksOf(batch).catch((e: Error) => e);
    // (its message names the status, never the address with the key)
    if (found instanceof Error) {
      console.error("Volume days: PRH stopped:", found.message);
      break;
    }
    const days = new Map(found.map((book) => [book.isbn13, book.onsale]));
    // (one not in the answer: PRH doesn't have it)
    for (const isbn13 of batch)
      await saveVolumeDay(isbn13, "prh", days.get(isbn13) ?? null);
    asked += batch.length;
  }
  return asked;
}

// a few books no better source dates, asked of Open Library
export async function fillFromOpenLibrary(
  howMany = OPEN_LIBRARY_PER_RUN,
  now = Date.now(),
) {
  const books = await booksForOpenLibrary(
    howMany,
    new Date(now - ASK_AGAIN_DAYS * DAY_MS),
    penguinAskable(),
  );
  let asked = 0;
  for (const isbn13 of books) {
    if (!(await claimApiCall(`ol-days:${today()}`, OPEN_LIBRARY_DAILY))) break;
    const written = await openLibraryDateOf(isbn13).catch((e: Error) => e);
    if (written instanceof Error) {
      console.error("Volume days: Open Library stopped:", written.message);
      break;
    }
    await saveVolumeDay(isbn13, "openlibrary", monthOf(written));
    asked++;
  }
  return asked;
}

// on where the other background fills are (production, or PRICE_FILL=on)
export function startDayFill() {
  if (!fillSwitchOn()) return;
  startEvery(
    "Volume days",
    async () => {
      await fillFromPenguin();
      await fillFromOpenLibrary();
    },
    { everyMs: EVERY_MS, firstAfterMs: 7 * 60_000 },
  );
  console.log(
    `Volume days: PRH ${penguinAskable() ? `up to ${PENGUIN_DAILY}` : "off (no PENGUIN_KEY)"}, Open Library up to ${OPEN_LIBRARY_DAILY} a day`,
  );
}
