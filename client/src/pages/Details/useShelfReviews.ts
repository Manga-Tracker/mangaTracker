// A series' reviews for its details page: which volume to ask about next,
// and what the reader has written. Loaded once the page is up, and again
// whenever `changes` does (what they own or have read) or after they write.
import { useCallback, useEffect, useRef, useState } from "react";
import { getShelfReviews, type ShelfReviews } from "../../lib/reviews";

const NONE: ShelfReviews = {
  latest: null,
  toRate: [],
  written: [],
  justFinished: null,
};

// how long after their last change the lists are asked for again
const SETTLE_MS = 800;

// the two lists, really there: an answer that isn't them is no answer
const isShelfReviews = (data: ShelfReviews | null): data is ShelfReviews =>
  Array.isArray(data?.toRate) && Array.isArray(data?.written);

export function useShelfReviews(mangaId: number, changes: string) {
  // the answer with the series it's for, so another series' is never shown
  const [loaded, setLoaded] = useState<{
    mangaId: number;
    data: ShelfReviews;
  } | null>(null);

  // each ask gets a number, and only the newest one's answer is kept: an
  // older one still on its way (asked as the page changed, before a save
  // landed) never lands over a fresher one
  const latest = useRef(0);

  // an extra: when it can't be loaded the page is whole without it
  const reload = useCallback(async () => {
    const mine = ++latest.current;
    const data = await getShelfReviews(mangaId).catch(() => null);
    if (mine === latest.current && isShelfReviews(data))
      setLoaded({ mangaId, data });
  }, [mangaId]);
  // asked at once as the page opens; after a change (a tick, each book a
  // slide crosses, a chapter) only once they've stopped for a moment, so a
  // run of taps is one ask, made once their saves have landed
  const shownFor = loaded?.mangaId;
  useEffect(() => {
    const controller = new AbortController();
    const ask = () => {
      const mine = ++latest.current;
      getShelfReviews(mangaId, controller.signal)
        .then((data) => {
          // only an answer of the right shape is kept
          if (mine === latest.current && isShelfReviews(data))
            setLoaded({ mangaId, data });
        })
        .catch(() => {});
    };
    const timer = setTimeout(ask, shownFor === mangaId ? SETTLE_MS : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // (not when the answer lands: that isn't a change to ask again for)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mangaId, changes]);

  const data = loaded?.mangaId === mangaId ? loaded.data : NONE;
  return { ...data, reload };
}
