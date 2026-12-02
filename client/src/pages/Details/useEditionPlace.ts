// Where they are in the edition they collect, for the series page's release
// bar (releaseNews.ts pastEditionNews): the server works it out with the
// series (manga.editionPlace), from what they own and how far they've read.
// Ticking a volume or moving their place on the page changes both, and the
// place that came with the series would then be out of date: the bar could
// call a book news they now lack a volume before, or miss one they're now
// caught up to. So the place is kept with what it was worked out for, asked
// for again when that changes, and only given while it still fits. Never
// one that doesn't: no bar past the edition until the fresh one is here
import { useEffect, useState } from "react";
import { getJson } from "../../lib/api";
import { ownedOf } from "../../lib/ownedVolumes";
import type { Manga } from "../../lib/types";

type Place = Manga["editionPlace"];
type Held = { key: string; place: Place };

// how many times one state is asked for before giving up (a change that
// can't be sent, offline), and the wait before asking again
const MOST_ASKS = 3;
const ASK_AGAIN_AFTER_MS = 1500;

// what the place is worked out from: which series, what they own, how far
// they've read, and whether that counts (they track by the volume: the
// series' setting and Track by, server controllers/manga/shelf.ts
// readByVolume)
export const placeKeyOf = (
  m: Pick<
    Manga,
    "id" | "readVolume" | "ownedList" | "volumesOwned" | "byVolume"
  >,
  trackBy: unknown,
) =>
  `${m.id}|${ownedOf(m).join(",")}|${m.readVolume ?? ""}|${Boolean(m.byVolume)}|${String(trackBy ?? "")}`;

export function useEditionPlace(
  manga: Manga | null,
  // their Track by setting (Settings)
  trackBy: unknown,
): Place | undefined {
  const key = manga ? placeKeyOf(manga, trackBy) : null;
  const came = manga?.editionPlace;
  const [held, setHeld] = useState<Held | null>(() =>
    key != null && came !== undefined ? { key, place: came } : null,
  );
  // a place that comes with the series (it loaded, or loaded again) is for
  // the series as it came
  const [lastCame, setLastCame] = useState(came);
  if (came !== lastCame) {
    setLastCame(came);
    if (key != null && came !== undefined) setHeld({ key, place: came });
  }

  // what they own or have read has changed since: asked for again. An
  // answer for another state than this one is kept but never given, and
  // asked for again shortly: a tick still being saved when the server
  // answered (a slide sends its saves one at a time)
  const id = manga?.id;
  const stale = key != null && held?.key !== key;
  const [missed, setMissed] = useState<{ key: string; count: number }>();
  const misses = missed && missed.key === key ? missed.count : 0;
  useEffect(() => {
    if (!stale || id == null || key == null || misses >= MOST_ASKS) return;
    const controller = new AbortController();
    const ask = () =>
      getJson<{ manga?: Manga }>(`/api/manga/${id}`, controller.signal)
        .then((data) => {
          if (controller.signal.aborted || !data?.manga) return;
          const answered = placeKeyOf(data.manga, trackBy);
          setHeld({ key: answered, place: data.manga.editionPlace ?? null });
          if (answered !== key) setMissed({ key, count: misses + 1 });
        })
        .catch(() => {});
    const timer = setTimeout(ask, misses ? ASK_AGAIN_AFTER_MS : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [stale, key, id, trackBy, misses]);

  return held && held.key === key ? held.place : undefined;
}
