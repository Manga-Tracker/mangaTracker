// A volume's prices, in two steps. The stored prices come first, straight
// away: they need no Turnstile, so the page (and what search engines see)
// never waits on it. Then a live check, only when the server says it would
// look again; until that answers, the stored prices stay on the page. The
// person check (Turnstile) starts with the stored prices, so the live check
// goes out as soon as they're in; when none is needed it's called off.
// With prices hidden there's neither, until they ask to see this one's
import { useEffect, useState } from "react";
import { getVolume } from "../../lib/prices";
import { humanQuery } from "../../lib/turnstile";
import type { VolumePrices } from "../../lib/types";

// how long the older prices show at least, while today's are checked
const OLDER_AT_LEAST_MS = 1200;

export function useVolumeLoad(
  isbn: string,
  country: string,
  pricesHidden = false,
) {
  // which ISBN the data is for, so an answer for another volume never shows
  const [state, setState] = useState<{
    isbn: string | null;
    data: VolumePrices | null;
    error: string;
  }>({ isbn: null, data: null, error: "" });
  // bumping this asks the server again ("Try again")
  const [attempt, setAttempt] = useState(0);
  // the volume being checked live right now, after its stored prices showed
  const [refreshing, setRefreshing] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    // Canadian prices are their own; these US ones are only for show, and
    // never checked live
    const asking = new AbortController();
    controller.signal.addEventListener("abort", () => asking.abort());
    const human =
      country === "ca" || pricesHidden
        ? null
        : humanQuery("?", asking.signal, true);
    getVolume(isbn, controller.signal, true)
      .then((data) => {
        setState({ isbn, data, error: "" });
        // nothing due: the person check is called off (its widget goes)
        if (!human || !data.refreshable) {
          asking.abort();
          return;
        }
        setRefreshing(isbn);
        // the last prices from months ago, shown while today's come in
        // (OlderPrices), stay a moment at least: a check that answers at
        // once would only flash them
        const shownFrom = Date.now();
        const atLeast = data.olderOffers?.length ? OLDER_AT_LEAST_MS : 0;
        return getVolume(isbn, controller.signal, false, human)
          .then(async (fresh) => {
            const left = atLeast - (Date.now() - shownFrom);
            if (left > 0) await new Promise((done) => setTimeout(done, left));
            if (!controller.signal.aborted)
              setState({ isbn, data: fresh, error: "" });
          })
          .catch(() => {
            // a failed or refused live check leaves the stored prices
          })
          .finally(() => {
            if (!controller.signal.aborted) setRefreshing(null);
          });
      })
      .catch((e) => {
        // no stored prices, so no live check: the person check is called off
        asking.abort();
        if ((e as Error).name !== "AbortError") {
          setState({ isbn, data: null, error: (e as Error).message });
        }
      });
    return () => {
      controller.abort();
      setRefreshing(null);
    };
  }, [isbn, attempt, country, pricesHidden]);

  const answered = state.isbn === isbn;
  return {
    // still waiting for this volume's first answer
    loading: !answered,
    data: answered ? state.data : null,
    error: answered ? state.error : "",
    // a live check is running for this volume
    refreshing: refreshing === isbn,
    retry: () => {
      setState({ isbn: null, data: null, error: "" });
      setAttempt((n) => n + 1);
    },
  };
}
