// What a series' price page asks the server for, each as its own hook:
//   useSeriesLoad    the series and its volumes (with Try again, and a
//                    quiet refresh for a pull)
//   useShelfMatch    the same series on their shelf, when signed in
//   useBoxSetScan    box sets a fresh look at the free sources found
import { useEffect, useState } from "react";
import { getJson, HttpError } from "../../lib/api";
import { getSeries } from "../../lib/prices";
import { findOnShelf } from "../../lib/shelf";
import { humanQuery } from "../../lib/turnstile";
import type { BoxSet, Series, ShelfMatch } from "../../lib/types";
import { useAuth } from "../../store/auth";

// the series and its volumes. `key` names the request an answer belongs to:
// the series plus the attempt, so an answer for another series (or an
// earlier try) is never shown
// "no such thing" from the server (400: not even a valid name)
const isMissing = (e: unknown) =>
  e instanceof HttpError && (e.status === 404 || e.status === 400);

export function useSeriesLoad(name: string, fromAddressOnly = false) {
  const [state, setState] = useState<{
    key: string | null;
    data: Series | null;
    error: string;
    // the server said there's no such series (404), not merely that it
    // couldn't answer now: only this may tell search engines it's gone
    missing: boolean;
  }>({ key: null, data: null, error: "", missing: false });
  // bumping this asks the server again ("Try again")
  const [attempt, setAttempt] = useState(0);
  const key = `${name}|${attempt}`;

  useEffect(() => {
    // no series named yet (a page still finding out which): nothing to ask
    if (!name) return;
    const controller = new AbortController();
    getSeries(name, controller.signal, fromAddressOnly)
      .then((data) => setState({ key, data, error: "", missing: false }))
      .catch((e) => {
        if (e.name !== "AbortError") {
          setState({
            key,
            data: null,
            error: e.message,
            missing: isMissing(e),
          });
        }
      });
    return () => controller.abort();
    // key already includes name
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const answered = state.key === key;
  return {
    key,
    // still waiting for this series' answer
    loading: !answered,
    data: answered ? state.data : null,
    error: answered ? state.error : "",
    missing: answered && state.missing,
    retry: () => setAttempt((a) => a + 1),
    // asks again while the page stays as it is (a pull to refresh): the new
    // answer takes its place when it comes; a failure leaves it as it was
    refresh: async () => {
      if (!name) return;
      const data = await getSeries(name, undefined, fromAddressOnly).catch(
        () => null,
      );
      if (data)
        setState((was) =>
          was.key === key ? { key, data, error: "", missing: false } : was,
        );
    },
  };
}

// the series on their shelf, if it is: which volumes are theirs. Null when
// it isn't, they're signed out, or we couldn't tell (the page is then the
// same as for anyone else)
export function useShelfMatch(name: string): ShelfMatch {
  const isSignedIn = useAuth((s) => s.isSignedIn);
  const [shelf, setShelf] = useState<{ name: string; manga: ShelfMatch }>({
    name: "",
    manga: null,
  });
  // signing out (or out and in as someone else) forgets whose it was: the
  // page goes back to everyone's view, and asks again once signed in
  const [shelfFor, setShelfFor] = useState(isSignedIn);
  if (shelfFor !== isSignedIn) {
    setShelfFor(isSignedIn);
    setShelf({ name: "", manga: null });
  }
  useEffect(() => {
    if (!isSignedIn) return;
    const controller = new AbortController();
    findOnShelf(name, controller.signal)
      .then((manga) => setShelf({ name, manga }))
      .catch(() => {});
    return () => controller.abort();
  }, [isSignedIn, name]);
  return isSignedIn && shelf.name === name ? shelf.manga : null;
}

// box sets a fresh look at the free sources found (eBay, Books-A-Million):
// asked for once the page is up, and only looked for again when the saved
// answer is days old. Null until then, and when the look found nothing new
export function useBoxSetScan(
  name: string,
  // the request the page is showing (useSeriesLoad's key)
  key: string,
  loaded: boolean,
) {
  const [scanned, setScanned] = useState<{ key: string; sets: BoxSet[] }>({
    key: "",
    sets: [],
  });
  useEffect(() => {
    if (!loaded) return;
    const controller = new AbortController();
    humanQuery("&", controller.signal)
      .then((human) =>
        getJson<{ boxSets: BoxSet[] | null }>(
          `/api/prices/series-sets?${new URLSearchParams({ name })}${human}`,
          controller.signal,
        ),
      )
      .then(({ boxSets }) => {
        if (boxSets) setScanned({ key, sets: boxSets });
      })
      .catch(() => {});
    return () => controller.abort();
    // key already includes name
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, loaded]);
  return scanned.key === key ? scanned.sets : null;
}
