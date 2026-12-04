// One book's Hardcover cover, asked for together with the others asked for
// at the same moment. A page of 24 series covers is 24 requests to our cover
// route; when Open Library is down, each wants its volume 1's cover from
// Hardcover. Gathered for a moment, they are one Hardcover call (it answers
// 50 ISBNs a call; 60 calls a minute is its limit), not 24.
//
// Answers are remembered a day, here only: Open Library's cover stays the
// one saved for an edition (covers.ts), this is just a stand-in while it
// can't be had.
import { hardcoverEditionCovers, type HardcoverCover } from "./hardcover.js";

// how long requests are gathered before Hardcover is asked
const GATHER_MS = 150;
const REMEMBER_MS = 24 * 60 * 60 * 1000;
const REMEMBER_MAX = 5_000;

// isbn -> its cover, or null for none (undefined: not known)
type Answer = HardcoverCover | null | undefined;

const remembered = new Map<
  string,
  { answer: HardcoverCover | null; at: number }
>();
let waiting = new Map<string, ((answer: Answer) => void)[]>();
let timer: ReturnType<typeof setTimeout> | null = null;

async function askWaiting() {
  const asked = waiting;
  waiting = new Map();
  timer = null;
  let covers = new Map<string, HardcoverCover | null>();
  try {
    covers = await hardcoverEditionCovers([...asked.keys()]);
  } catch {
    // Hardcover down: none of these is known now
  }
  const now = Date.now();
  for (const [isbn, resolvers] of asked) {
    const answer = covers.get(isbn);
    if (answer !== undefined) {
      if (remembered.size >= REMEMBER_MAX)
        remembered.delete(remembered.keys().next().value!);
      remembered.set(isbn, { answer, at: now });
    }
    for (const resolve of resolvers) resolve(answer);
  }
}

// the book's Hardcover cover: null when it has none, undefined when that
// isn't known (no key, today's calls used, Hardcover down)
export function hardcoverCoverSoon(isbn13: string): Promise<Answer> {
  const hit = remembered.get(isbn13);
  if (hit && Date.now() - hit.at < REMEMBER_MS)
    return Promise.resolve(hit.answer);
  return new Promise((resolve) => {
    waiting.set(isbn13, [...(waiting.get(isbn13) ?? []), resolve]);
    timer ??= setTimeout(() => void askWaiting(), GATHER_MS);
  });
}

// for the tests
export const forgetHardcoverBatch = () => {
  remembered.clear();
  waiting = new Map();
  if (timer) clearTimeout(timer);
  timer = null;
};
