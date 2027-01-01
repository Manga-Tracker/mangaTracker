// How far a new reader gets towards their first series, told to the server
// for the owner's stats (server stats/firstSteps.ts): the step, never what
// they typed or scanned. Only signed in, only while the shelf is empty; the
// server keeps each once, and only in their first week
import { useEffect } from "react";
import { useAuth } from "../store/auth";
import { useShelf } from "../store/shelf";
import { apiFetch } from "./api";
import { isDemo } from "./demo";

export type FirstStep =
  | "shelf"
  | "add"
  | "searched"
  | "nothing"
  | "picked"
  | "scanner"
  | "nocamera"
  | "scanned"
  | "import";

// said already on this visit, by whoever is signed in
const said = new Set<FirstStep>();
// signed out: the next one to sign in here starts again
useAuth.subscribe((s) => {
  if (s.isSignedIn === false) said.clear();
});

export function noteFirstStep(step: FirstStep) {
  if (isDemo() || !useAuth.getState().isSignedIn) return;
  // a shelf still loading may be empty: the server knows
  if (useShelf.getState().manga?.length || said.has(step)) return;
  said.add(step);
  // one that doesn't arrive matters to nobody
  apiFetch("/api/stats/step", { method: "POST", body: { step } }).catch(
    () => {},
  );
}

// the same, once `reached` is true
export function useFirstStep(step: FirstStep, reached = true) {
  const signedIn = useAuth((s) => s.isSignedIn);
  useEffect(() => {
    if (signedIn && reached) noteFirstStep(step);
  }, [signedIn, reached, step]);
}

// A title looked up: whether it was, and whether nothing was found. "Nothing"
// waits a moment, as half a title often has no match until the rest is typed
const SETTLED_MS = 2000;
export function useSearchSteps(
  // they typed it, and it's been answered
  answered: boolean,
  found: number,
  query: string,
) {
  useFirstStep("searched", answered);
  useEffect(() => {
    if (!answered || found) return;
    const timer = setTimeout(() => noteFirstStep("nothing"), SETTLED_MS);
    return () => clearTimeout(timer);
  }, [answered, found, query]);
}
