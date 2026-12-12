// What the home page's deals row needs of the signed-in reader's shelf
// (lib/dealsShown.ts): the volumes they own, to leave out, and the deals on
// their series, to show first. undefined while it's being asked, so
// an owned cover never shows and then vanishes; null when nobody is signed
// in, or it couldn't be read (then nothing is left out)
import { useEffect, useState } from "react";
import { getDealsOnShelf } from "../../lib/prices";
import type { DealCard } from "../../lib/types";
import { probablySignedIn, useAuth } from "../../store/auth";

type ShelfDeals = { owned: Set<string>; first: DealCard[] };

export function useShelfDeals(): ShelfDeals | null | undefined {
  const isSignedIn = useAuth((s) => s.isSignedIn);
  // the answer for whoever is signed in now: signing out forgets it, so
  // signing in as someone else never shows the last reader's
  const [answer, setAnswer] = useState<{ deals: ShelfDeals | null } | null>(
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
      .then((deals) => setAnswer({ deals }))
      .catch((e: Error) => {
        if (e.name !== "AbortError") setAnswer({ deals: null });
      });
    return () => controller.abort();
  }, [isSignedIn]);

  if (isSignedIn === false) return null;
  // not known yet: wait only for someone who was signed in last time
  if (isSignedIn === null) return probablySignedIn() ? undefined : null;
  return answer ? answer.deals : undefined;
}
