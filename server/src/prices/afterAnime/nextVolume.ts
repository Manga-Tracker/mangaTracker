// The volume a season's next chapter is in, when MangaUpdates doesn't say:
// from where each volume starts, as the release check saved it (MangaDex or
// Wikipedia; releaseCache.ts storedVolumeStarts, never a lookup). Vinland
// Saga's season 2 ends at chapter 100, the last of vol. 14; chapter 101
// opens vol. 15. Without it the page buys the volume the season ends in,
// the safe pick, while New and Buy next (which do know) say the next one.
//
// Only an answer that agrees with MangaUpdates is taken: the season's last
// chapter is in the volume it says the season ends in, and the next chapter
// is in that volume or the one after. Anything else means the two number the
// chapters differently (or the list is another series': Wikipedia's page is
// found by name), and the safe pick stays
import { volumeOfChapter } from "../../util/releases/volumeStarts.js";
import type { VolumeStart } from "../../util/releases/volumeStarts.js";
import type { ShownStop } from "./animeFixes.js";
import type { AnimeStop } from "./animeLines.js";

export function withNextVolumes<S extends ShownStop>(
  stops: S[],
  starts: VolumeStart[],
): S[] {
  if (!starts.length) return stops;
  return stops.map((stop) => {
    if (
      stop.nextVolume != null ||
      stop.nextChapter == null ||
      stop.endVolume == null
    )
      return stop;
    const holds = volumeOfChapter(stop.nextChapter, starts);
    const endsIn =
      stop.endChapter == null
        ? stop.endVolume
        : volumeOfChapter(stop.endChapter, starts);
    const agrees =
      endsIn === stop.endVolume &&
      (holds === stop.endVolume || holds === stop.endVolume + 1);
    return agrees ? { ...stop, nextVolume: holds } : stop;
  });
}

// the chapters in the volume to buy ("chapters 53 to 61"), for the box's
// last line. Only when the saved starts are sure of both ends (this volume's
// first chapter and the next volume's) and agree with the season: the
// chapter to start at, or the one the anime ends on, must be inside it.
// Otherwise null, and the box says nothing: a range is never guessed
export type BuyChapters = { from: number; to: number };

export function buyChaptersOf(
  stop: ShownStop,
  starts: VolumeStart[],
): BuyChapters | null {
  const volume = stop.nextVolume ?? stop.endVolume;
  if (volume == null) return null;
  const here = starts.find((s) => s.volume === volume);
  const next = starts.find((s) => s.volume === volume + 1);
  if (!here || !next) return null;
  const from = Math.ceil(here.firstChapter);
  const to = Math.ceil(next.firstChapter) - 1;
  if (to < from) return null;
  const mustHold = stop.nextVolume != null ? stop.nextChapter : stop.endChapter;
  if (mustHold == null || mustHold < from || mustHold > to) return null;
  return { from, to };
}

// The volumes an after-the-anime page asks a reader to buy first: vol. 1,
// and for each season the volume to read next. That's the one its start
// line names, or else the volume the season ends in or the one after (the
// page picks between those two from data this doesn't read), so both
export function afterAnimeNumbers(stops: AnimeStop[]) {
  const numbers = new Set([1]);
  for (const stop of stops) {
    if (stop.nextVolume != null) numbers.add(stop.nextVolume);
    else if (stop.endVolume != null) {
      numbers.add(stop.endVolume);
      numbers.add(stop.endVolume + 1);
    }
  }
  return numbers;
}
