// Small shelf calls used outside the shelf pages (the volume page's
// "On my shelf" button).
import { apiFetch, getJson } from "./api";
import type { ReleaseData, ReleaseStatus, ShelfMatch } from "./types";
import type { ReleaseOutcome, SeenKind } from "./releaseMath";
import { todayOf } from "./editionNews";
import type { OwnedChange } from "./ownedVolumes";
import { orOffline } from "./offline";
import { SHELF_TAB_KEY } from "./shelfTabKey";

// release dates and what's new in English for one manga on the shelf
// the shelf says which lane it waits in (lib/releaseOrder.ts); the details
// page leaves it out, so it's asked in "now" and never skipped
export const getReleases = (
  id: number,
  signal?: AbortSignal,
  lane?: "now" | "later",
) =>
  getJson<{
    releaseData: ReleaseData | null;
    releaseStatus: ReleaseStatus | null;
    // false if a source didn't answer, so it's worth asking again
    complete: boolean;
    // what it came to (left out by a server from before outcomes)
    outcome?: ReleaseOutcome;
  }>(`/api/manga/${id}/releases${lane ? `?lane=${lane}` : ""}`, signal);

// the shelf's saved answers the server still stands by, all at once: the New
// tab opens with these and asks one at a time only about the rest
export const getSavedReleases = (signal?: AbortSignal) =>
  getJson<{
    answers: Record<
      string,
      {
        releaseStatus: ReleaseStatus | null;
        complete: boolean;
        outcome: ReleaseOutcome;
        checkedAt: string;
      }
    >;
    // their release settings, as a fingerprint: changed on another device,
    // what this browser kept no longer holds
    settings?: string;
  }>("/api/manga/releases/saved", signal);

// the server gives up on a slow title before this; if even it stops answering,
// the shelf moves on to the next title rather than waiting forever
export const RELEASE_CHECK_TIMEOUT_MS = 50_000;

export const SORT_OPTIONS = [
  // the order the server sends: the series they changed last, first
  { value: "", label: "Last updated" },
  { value: "rating-dsc", label: "Highest rated" },
  { value: "ch-dsc", label: "Most chapters read" },
  // a collector's biggest runs first
  { value: "vol-dsc", label: "Most volumes owned" },
  // runs with holes in them first, the most missing on top
  { value: "gaps-dsc", label: "Most gaps first" },
  { value: "added-dsc", label: "Recently added" },
  { value: "name-asc", label: "Title, A to Z" },
] as const;
// a sort the shelf knows (and the only ones the server saves, PREF_VALUES)
export type ShelfSort = (typeof SORT_OPTIONS)[number]["value"];

export async function saveSeen(
  id: number,
  kind: SeenKind,
  number: number | null,
  hiddenVolumes?: number[],
  // an edition's books hidden one at a time ("vizbig:5")
  hiddenBooks?: string[],
) {
  const res = await apiFetch(`/api/manga/${id}/seen`, {
    method: "PATCH",
    body: {
      kind,
      number,
      ...(hiddenVolumes ? { hiddenVolumes } : {}),
      ...(hiddenBooks ? { hiddenBooks } : {}),
    },
  });
  if (!res.ok) throw new Error(orOffline("Couldn't save that"));
}

// set once a whole shelf has had its releases checked
export const CHECKED_BEFORE_KEY = "releasesCheckedBefore";
// how many were new at the last full check, for the New tab before it's opened
export const LAST_NEW_COUNT_KEY = "releasesLastNewCount";

// makes the shelf open on its New tab; call just before going to /shelf
export const openReleasesOnShelf = () => {
  try {
    sessionStorage.setItem(SHELF_TAB_KEY, "new");
  } catch {
    // storage can be blocked; the shelf just opens on its usual tab
  }
};

// the manga on the signed-in shelf that is this series, or null
// `also`: another name the series goes by (its catalog's, beside AniList's)
export const findOnShelf = (
  series: string,
  signal?: AbortSignal,
  also?: string,
) =>
  getJson<ShelfMatch>(
    `/api/manga/match?${new URLSearchParams(also && also !== series ? { series, also } : { series })}`,
    signal,
  );

export type Owned = { volumesOwned: number | null; ownedList: number[] };

// (lib/ownedVolumes.ts); returns what was saved
// volumes ordered and on their way (an edition's book: all of its), or not
// after all. The list as saved
export async function setOrdered(
  id: number,
  volumes: number[],
  ordered: boolean,
) {
  const res = await apiFetch(`/api/manga/${id}/ordered`, {
    method: "PUT",
    body: { volumes, ordered },
  });
  if (!res.ok) throw new Error("Couldn't save that");
  return ((await res.json()) as { orderedList: number[] }).orderedList;
}

// Volumes put on or taken off a series, and what they own after it. Only
// the change is sent (lib/ownedVolumes.ts ownedChange), never the whole
// list: this page may not know what another device has added since.
// `named`: the book holding them is saved beside this, by its own name
export async function changeOwned(
  id: number,
  { add, take }: OwnedChange,
  { named = false } = {},
) {
  const res = await apiFetch(`/api/manga/${id}/owned`, {
    method: "PATCH",
    // with their own day: a book ticked is recorded by the day the shelf is
    // drawn by (server util/shelf/tickedBooks.ts readersDay)
    body: { add, take, named, today: todayOf() },
  });
  if (!res.ok) throw new Error("Couldn't update the shelf");
  return (await res.json()) as Owned;
}
