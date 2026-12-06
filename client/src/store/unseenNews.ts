// How many series New has news for that this device hasn't opened New to
// see yet (lib/newsSeen.ts): the red number on the phones' bottom bar and on
// the shelf bar's New tab, so the two always agree. Opening New clears it; a
// later book brings that series back. New's own list still shows them all
import { useMemo } from "react";
import { editionReleases } from "../lib/editionNews";
import { useNewsSeen } from "../lib/newsSeen";
import { readLocal, useNextFor } from "../lib/prefs";
import { shownNewCount } from "../lib/releaseMath";
import { LAST_NEW_COUNT_KEY } from "../lib/shelf";
import { useShelf } from "./shelf";

export function useUnseenNews() {
  const manga = useShelf((s) => s.manga);
  const answers = useShelf((s) => s.releases);
  const outcomes = useShelf((s) => s.outcomes);
  // "fill gaps first" (Settings) decides which book an edition card names,
  // and so whether it's hidden: the same as the New tab reads it
  const nextFor = useNextFor();
  // (a series collected as an edition is read in its books)
  const newsReleases = useMemo(
    () => editionReleases(manga ?? [], answers, nextFor),
    [manga, answers, nextFor],
  );
  const seen = useNewsSeen((s) => s.seen);
  const lastUnseen = useNewsSeen((s) => s.lastUnseen);
  // null when every check failed (offline): nothing to say
  const unseen = useMemo(() => {
    // before this device has kept one, what the last full check found
    const saved = readLocal(LAST_NEW_COUNT_KEY);
    return shownNewCount(
      manga ?? [],
      newsReleases,
      outcomes,
      lastUnseen ?? (saved ? Number(saved) : null),
      seen,
    );
  }, [manga, newsReleases, outcomes, lastUnseen, seen]);
  return { unseen, newsReleases };
}
