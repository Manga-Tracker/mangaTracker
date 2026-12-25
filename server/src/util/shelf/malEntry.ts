// One manga from a MyAnimeList export, as a shelf entry. AniList is asked about
// it by its MyAnimeList id, which is exact, for the English title, cover and genre.
import { shelfKey, titleKey } from "./titleKey.js";
import { ownedVolumes } from "./ownedList.js";
import type { BookInput } from "../../models/bookQueries.js";

const MAX_TITLE = 150;
const MAX_NOTES = 450;
// a backup's come back whole (two entries merged can have more)
const MAX_OWN_NOTES = 4000;
const notesOf = (entry: MalEntry) =>
  entry.comments?.trim().slice(0, entry.restore ? MAX_OWN_NOTES : MAX_NOTES) ||
  null;

export type MalEntry = {
  malId?: number;
  title: string;
  finished: boolean;
  chapters: number;
  readVolumes: number;
  // what MyAnimeList calls retail volumes: the ones they own
  ownedVolumes: number;
  score: number; // out of 10
  comments?: string;
  // from a plan to read or to-read list: goes on their To read list
  planned?: boolean;
  // AniList's cover, from a book app import matched by name
  cover?: string;
  // the import already knows it's a light novel (AniList, Kitsu, book apps)
  lightNovel?: boolean;
  // exactly which volumes they own, when a book app's export says
  ownedList?: number[];
  // a book app's file: ownedVolumes is its own answer, worked out in the
  // browser (a book read counts unless the file says it isn't owned), so a
  // 0 there is none, not "use the volumes read"
  ownedFromFile?: boolean;
  // other names it goes by: on the shelf under any of them, it's there
  otherNames?: string[];
  // from Manga Tracker's own export: a series already on the shelf also
  // takes what it lacks (backupFill)
  restore?: boolean;
  // from a backup: the edition they collect it in ("deluxe")
  edition?: string;
  // the books behind the owned volumes (models/bookQueries.ts)
  books?: BookInput[];
  // from a backup: this series keeps its place by the volume
  byVolume?: boolean;
  // a backup's own genre, kept over AniList's (it may be hand-set)
  genre?: string;
  // when they last changed it where it came from, as ISO text: the shelf's
  // "Last updated" order comes along with the import
  updatedAt?: string;
  // a book list that says nothing about reading (no read or status column):
  // a complete set they own all of comes in finished (ownsWholeSeries)
  readingUnknown?: boolean;
};

// what a backup gives a series already on the shelf: only what the shelf
// lacks or is behind on, so an old backup never undoes newer reading. The
// further chapter, finished if the backup says so, a rating and notes where
// there are none
export function backupFill(
  entry: MalEntry,
  had: {
    bookmark: number | null;
    readVolume?: number | null;
    status: boolean;
    planned: boolean;
    rating: number | null;
    description: string | null;
  },
) {
  const rating = Math.round(entry.score / 2) || null;
  const notes = notesOf(entry);
  const fill = {
    // a chapter saved means it's started: off To read
    ...(entry.chapters > (had.bookmark ?? 0)
      ? { bookmark: entry.chapters, ...(had.planned ? { planned: false } : {}) }
      : {}),
    ...(entry.readVolumes > (had.readVolume ?? 0)
      ? { readVolume: entry.readVolumes }
      : {}),
    ...(entry.finished && !had.status ? { status: true, planned: false } : {}),
    ...(rating && !had.rating ? { rating } : {}),
    ...(notes && !had.description?.trim() ? { description: notes } : {}),
  };
  return Object.keys(fill).length ? fill : null;
}

export type MalListing = {
  name: string;
  altNames: string[];
  cover: string | null;
  genre: string | null;
  lightNovel: boolean;
  // a finished series' last chapter, from AniList; null while it's coming out
  latestChapter: number | null;
  // a finished series' volumes, from AniList; null while it's coming out
  totalVolumes: number | null;
};

// a book list with nothing about reading, holding every volume of a series
// that has ended: a complete set. It comes in as Reading all the same (owning
// every volume isn't having read them: a collector's backlog), and the
// import's last page asks once whether to mark these finished. A file that
// says what they've read is taken at its word, so never one of these
export function ownsWholeSeries(entry: MalEntry, listing: MalListing | null) {
  const total = listing?.totalVolumes;
  if (!entry.readingUnknown || entry.planned || !total) return false;
  const owned = new Set(
    entry.ownedList?.length
      ? entry.ownedList
      : Array.from({ length: entry.ownedVolumes }, (_, i) => i + 1),
  );
  return Array.from({ length: total }, (_, i) => i + 1).every((v) =>
    owned.has(v),
  );
}

// a book app's file that says they've read to the last volume of a series
// that has ended: finished. Only an ended series has a total (AniList gives
// none while it's coming out), so one still running is never finished here;
// and a series whose English volumes stop short of that total stays Reading.
// Not a backup (it says finished itself) or a MyAnimeList list (its own status)
export function readWholeSeries(entry: MalEntry, listing: MalListing | null) {
  const total = listing?.totalVolumes;
  if (!entry.ownedFromFile || entry.restore || entry.planned || !total)
    return false;
  return entry.readVolumes >= total;
}

export function toMangaInput(entry: MalEntry, listing: MalListing | null) {
  const name =
    listing?.name && listing.name.length <= MAX_TITLE
      ? listing.name
      : entry.title;
  return {
    name,
    genre: (entry.restore && entry.genre?.trim()) || listing?.genre || null,
    image: listing?.cover ?? entry.cover ?? null,
    description: notesOf(entry),
    status:
      (entry.finished || readWholeSeries(entry, listing)) && !entry.planned,
    planned: Boolean(entry.planned),
    lightNovel: entryIsLightNovel(entry, listing),
    // (a backup says where they'd got to in one put back on To read)
    bookmark: entry.planned
      ? (entry.restore && entry.chapters) || null
      : entry.chapters,
    // a light novel is read by the volume unless the backup says otherwise
    byVolume: entry.byVolume ?? entryIsLightNovel(entry, listing),
    readVolume:
      entry.planned && !entry.restore ? null : entry.readVolumes || null,
    ...(entry.restore && entry.edition ? { edition: entry.edition } : {}),
    // most people never fill in retail, so volumes read is the best guess
    // left. Not for a backup (its read volume is only that) or a book app's
    // file (ownedFromFile): those say what's owned themselves
    ...ownedVolumes(
      entry.ownedVolumes ||
        (entry.restore || entry.ownedFromFile ? 0 : entry.readVolumes) ||
        null,
      entry.ownedList,
    ),
    rating: Math.round(entry.score / 2) || null,
    latestChapter: listing?.latestChapter ?? null,
    ...(changedOn(entry.updatedAt)
      ? { updatedAt: changedOn(entry.updatedAt) }
      : {}),
  };
}

// an import's "last changed" as a date, or undefined for one that isn't a
// day in the past: the series then gets the time of the import. (The page
// checks it too, imports/importDate.ts; this is the server's own check)
export function changedOn(text: string | undefined, now = Date.now()) {
  if (!text) return undefined;
  const time = Date.parse(text);
  const aDayAhead = now + 24 * 60 * 60 * 1000;
  if (!Number.isFinite(time) || time < Date.UTC(1995, 0, 1) || time > aDayAhead)
    return undefined;
  return new Date(time);
}

// what the import says, or else what AniList says
export const entryIsLightNovel = (
  entry: MalEntry,
  listing: MalListing | null,
) => entry.lightNovel ?? listing?.lightNovel ?? false;

// every name it could already be on the shelf under
export const namesOf = (entry: MalEntry, listing: MalListing | null) =>
  [
    entry.title,
    ...(entry.otherNames ?? []),
    listing?.name,
    ...(listing?.altNames ?? []),
  ]
    .filter((name): name is string => Boolean(name))
    .map(titleKey)
    .filter(Boolean);

export { shelfKey };
