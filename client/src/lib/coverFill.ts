// Covers for series that came in without one (most often an import): the
// shelf looks each up on AniList in the background, a few seconds apart so it
// stays well inside AniList's pace, and keeps one only when AniList's title is
// the same series' title. Anything AniList answered for without a cover to
// keep is left alone for a week before it's asked about again. Remembered in
// this browser. A lookup that failed (offline, AniList busy) isn't an answer:
// that series is asked about again next visit, and the rest go on, unless
// two fail in a row (offline, or AniList busy): then the rest wait too
import { apiFetch } from "./api";
import { searchCovers } from "./anilist";
import { readLocal, writeLocal } from "./prefs";
import type { Manga } from "./types";
import { needingCovers, sameTitle } from "./coverMatch";

const TRIED_KEY = "coverFillTried";
// well under AniList's 30 or so a minute, which the add form shares
const GAP_MS = 2500;

const readTried = (): Record<string, number> => {
  try {
    return JSON.parse(readLocal(TRIED_KEY) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
};

// a failure worth asking again about soon: no connection (no status), signed
// out (401: the cover is saved once they're back in), AniList or the server
// busy (429) or down (5xx). Any other refusal is an answer
const tryAgainLater = (status: number | undefined) =>
  status === undefined || status === 401 || status === 429 || status >= 500;

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });

// One series asked about: "answered" when AniList answered (a cover found
// and saved, none to keep, or a lasting refusal), "later" when it couldn't
// be asked or saved for now
async function lookUp(
  m: Manga,
  signal: AbortSignal,
  onFound: (id: number, cover: string) => void,
): Promise<"answered" | "later"> {
  try {
    const hits = await searchCovers(m.name, signal);
    const hit = hits.find(
      (h) =>
        h.cover &&
        h.lightNovel === Boolean(m.lightNovel) &&
        sameTitle(h.title, m.name),
    );
    if (!hit) return "answered";
    const res = await apiFetch(`/api/manga/${m.id}/image`, {
      method: "PATCH",
      body: { image: hit.cover },
      signal,
    });
    if (res.ok) onFound(m.id, hit.cover);
    else if (tryAgainLater(res.status)) return "later";
    return "answered";
  } catch (err) {
    return tryAgainLater((err as { status?: number }).status)
      ? "later"
      : "answered";
  }
}

// two failures in a row: offline, or AniList busy. The rest wait
const MOST_FAILED_IN_A_ROW = 2;

// looks them up one by one, saving each cover it's sure of; onFound puts it
// on the shelf straight away
export async function fillCovers(
  manga: Manga[],
  signal: AbortSignal,
  onFound: (id: number, cover: string) => void,
) {
  const queue = needingCovers(manga, readTried(), Date.now());
  let failedInARow = 0;
  for (const m of queue) {
    if (signal.aborted) return;
    const result = await lookUp(m, signal, onFound);
    if (signal.aborted) return;
    if (result === "later") {
      // not marked: asked about again next visit
      failedInARow++;
      if (failedInARow >= MOST_FAILED_IN_A_ROW) return;
    } else {
      failedInARow = 0;
      // not asked again for a while
      writeLocal(
        TRIED_KEY,
        JSON.stringify({ ...readTried(), [m.id]: Date.now() }),
      );
    }
    await wait(GAP_MS, signal);
  }
}
