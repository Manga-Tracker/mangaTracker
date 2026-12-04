// The deals on volumes the signed-in reader owns, for the home page's deals
// row to leave out (lib/dealsShown.ts). undefined while it's being asked, so
// an owned cover never shows and then vanishes; null when nobody is signed
// in, or it couldn't be read (then nothing is left out)
import { useEffect, useState } from "react";
import { getDealsOnShelf } from "../../lib/prices";
import { probablySignedIn, useAuth } from "../../store/auth";

export function useOwnedDeals(): Set<string> | null | undefined {
  const isSignedIn = useAuth((s) => s.isSignedIn);
  // the answer for whoever is signed in now: signing out forgets it, so
  // signing in as someone else never shows the last reader's
  const [answer, setAnswer] = useState<{ owned: Set<string> | null } | null>(
    null,
  );
  const [answerFor, setAnswerFor] = useState(isSignedIn);
  if (answerFor !== isSignedIn) {
    setAnswerFor(isSignedIn);
    setAnswer(null);
  }

  useEffect(() => {
    if (!isSignedIn) return;
    const controller = new AbortController();
    getDealsOnShelf(controller.signal)
      .then((r) => setAnswer({ owned: r.owned }))
      .catch((e: Error) => {
        if (e.name !== "AbortError") setAnswer({ owned: null });
      });
    return () => controller.abort();
  }, [isSignedIn]);

  if (isSignedIn === false) return null;
  // not known yet: wait only for someone who was signed in last time
  if (isSignedIn === null) return probablySignedIn() ? undefined : null;
  return answer ? answer.owned : undefined;
}
