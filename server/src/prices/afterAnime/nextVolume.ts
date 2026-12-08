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

// a season whose next chapter's volume nothing has named: it ends in a
// known volume and the chapter after it is known
export const needsNextVolume = (stop: AnimeStop) =>
  stop.nextVolume == null && stop.endVolume != null && stop.nextChapter != null;

// the volume a chapter is in, only when the list also knows where the volume
// after it starts: sure of both ends. Past the last known start a chapter
// would otherwise count as in that volume for up to 15 chapters, a guess
function surelyIn(chapter: number, starts: VolumeStart[]): number | null {
  const volume = volumeOfChapter(chapter, starts);
  if (volume == null) return null;
  return starts.some((s) => s.volume === volume + 1) ? volume : null;
}

// Whether a list of volume starts can be believed for this series: every
// season it can check ends in the volume MangaUpdates (or a reader's fix)
// says, and a named next volume holds the next chapter, with at least one
// such check made. A Wikipedia page is found by name and can be another
// series' ("A Silent Voice" once matched Berserk's chapter list), or number
// the chapters otherwise: one point agreeing by chance isn't enough
export function startsAgree(stops: ShownStop[], starts: VolumeStart[]) {
  let checked = 0;
  for (const stop of stops) {
    if (stop.endVolume != null && stop.endChapter != null) {
      const endsIn = volumeOfChapter(stop.endChapter, starts);
      if (endsIn != null) {
        if (endsIn !== stop.endVolume) return false;
        checked++;
      }
    }
    if (stop.nextVolume != null && stop.nextChapter != null) {
      const holds = volumeOfChapter(stop.nextChapter, starts);
      if (holds != null) {
        if (holds !== stop.nextVolume) return false;
        checked++;
      }
    }
  }
  return checked > 0;
}

// of the lists there are (the release check's, Wikipedia's), each judged on
// its own, never mixed: the longest that agrees with the seasons; none when
// none does (a guide then keeps its safe answer)
export function agreeingStarts(
  stops: ShownStop[],
  lists: VolumeStart[][],
): VolumeStart[] {
  return lists
    .filter((list) => list.length > 0 && startsAgree(stops, list))
    .reduce<VolumeStart[]>(
      (best, list) => (list.length > best.length ? list : best),
      [],
    );
}

// `starts` must already agree with the seasons (agreeingStarts)
export function withNextVolumes<S extends ShownStop>(
  stops: S[],
  starts: VolumeStart[],
): S[] {
  if (!starts.length) return stops;
  return stops.map((stop) => {
    if (!needsNextVolume(stop)) return stop;
    const holds = surelyIn(stop.nextChapter!, starts);
    const endsIn =
      stop.endChapter == null
        ? stop.endVolume
        : volumeOfChapter(stop.endChapter, starts);
    const agrees =
      endsIn === stop.endVolume &&
      (holds === stop.endVolume || holds === stop.endVolume! + 1);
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
