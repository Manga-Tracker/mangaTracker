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
  // answer for another state than this one (a change waiting to be sent,
  // offline) is kept but never given
  const id = manga?.id;
  const stale = key != null && held?.key !== key;
  useEffect(() => {
    if (!stale || id == null) return;
    const controller = new AbortController();
    getJson<{ manga?: Manga }>(`/api/manga/${id}`, controller.signal)
      .then((data) => {
        if (controller.signal.aborted || !data?.manga) return;
        setHeld({
          key: placeKeyOf(data.manga, trackBy),
          place: data.manga.editionPlace ?? null,
        });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [stale, key, id, trackBy]);

  return held && held.key === key ? held.place : undefined;
}
