// Every request to Open Library goes through here. It allows 1 a second, or
// 3 a second from an app that gives its name and a contact email, and going
// over can get the whole server blocked for a while.
// https://openlibrary.org/developers/api
//
// Requests start a little over that limit apart, and up to IN_FLIGHT are
// out at once: a broad search can take 10 seconds to answer, and one at a
// time a handful of those filled the line and the rest were turned away.
// Three out at once, each 10 seconds, is still under 1 a second.
//
// Who's waiting decides who goes next (lanes):
//   visitor     a person on a page, waiting for it        first
//   shelf       a shelf's release checks, many at once    second
//   background  the background jobs (collector/)          last
// A visitor's request still in line after 30 seconds has nobody waiting on
// it any more, so it's turned away. A shelf's or a job's waits longer: its
// answer is saved for next time, so it's worth getting
import { AsyncLocalStorage } from "node:async_hooks";
import config from "../../config/config.js";
import { inBackground } from "../callLog.js";

const contact = config.EMAIL_FOR_OPEN_LIB;
const HEADERS = {
  "User-Agent": `MangaTracker/1.0 (${contact ?? "+https://mangatracker.xyz"})`,
};

// from the start of one request to the start of the next, a little over the limit
const GAP_MS = contact ? 350 : 1050;
// requests out at once
const IN_FLIGHT = 3;

export type Lane = "visitor" | "shelf" | "background";
const LANES: Lane[] = ["visitor", "shelf", "background"];
// how long a request may wait in line before it's turned away
const MAX_WAIT_MS: Record<Lane, number> = {
  visitor: 30_000,
  shelf: 5 * 60_000,
  background: 5 * 60_000,
};

// a shelf's release checks run "as shelf" (controllers/manga/releases.ts)
const shelfWork = new AsyncLocalStorage<true>();
export const asShelfCheck = <T>(run: () => Promise<T>) =>
  shelfWork.run(true, run);
const laneNow = (): Lane =>
  inBackground() ? "background" : shelfWork.getStore() ? "shelf" : "visitor";

type Waiting = {
  url: string | URL;
  timeoutMs: number;
  // when it's turned away if still in line: its lane's wait from when it
  // was asked (or moved up, never sooner: moveUpWaiting)
  deadline: number;
  lane: Lane;
  answer: (res: Response) => void;
  fail: (e: Error) => void;
};

const lines: Record<Lane, Waiting[]> = {
  visitor: [],
  shelf: [],
  background: [],
};
let out = 0;
let lastStart = -Infinity;
let wakeUp: ReturnType<typeof setTimeout> | null = null;

const nextLine = () => LANES.map((lane) => lines[lane]).find((l) => l.length);

// turns away every request that has waited too long, in every lane: a job's
// behind a steady run of visitors' would otherwise never be looked at, and
// pile up
function dropExpired(now: number) {
  for (const lane of LANES) {
    const kept = lines[lane].filter((one) => {
      const expired = now > one.deadline;
      if (expired) one.fail(new Error("Open Library requests are backed up"));
      return !expired;
    });
    lines[lane] = kept;
  }
}

// starts what can start now: the first lane with anyone in it first
function startWhatCan() {
  dropExpired(Date.now());
  while (out < IN_FLIGHT) {
    const line = nextLine();
    if (!line) return;
    const first = line[0]!;
    const wait = lastStart + GAP_MS - Date.now();
    if (wait > 0) {
      wakeUp ??= setTimeout(() => {
        wakeUp = null;
        startWhatCan();
      }, wait);
      return;
    }
    line.shift();
    lastStart = Date.now();
    out++;
    send(first)
      .then(first.answer, first.fail)
      .finally(() => {
        out--;
        startWhatCan();
      });
  }
}

// the timeout starts when it's sent, not while it waits in line
async function send({ url, timeoutMs }: Waiting) {
  const res = await fetch(url, {
    headers: HEADERS,
    signal: AbortSignal.timeout(timeoutMs),
  });
  // read here, so it only counts as finished once it really has
  return new Response(await res.arrayBuffer(), {
    status: res.status,
    headers: res.headers,
  });
}

// A request someone else asked for and is still waiting in a slower lane,
// that a caller in a faster one now waits on too (one shared answer: the
// catalog's cache of a work's editions): it moves up to the caller's lane,
// so a person never waits behind a job's line for it. It's turned away no
// sooner than it would have been: the job is waiting on the same answer
export function moveUpWaiting(url: string | URL) {
  const lane = laneNow();
  const rank = LANES.indexOf(lane);
  for (const slower of LANES.slice(rank + 1)) {
    const at = lines[slower].findIndex(
      (one) => String(one.url) === String(url),
    );
    if (at < 0) continue;
    const [one] = lines[slower].splice(at, 1);
    // the person's wait from now, or what the job had left if that's longer:
    // moving up never makes it give up sooner
    const deadline = Math.max(one!.deadline, Date.now() + MAX_WAIT_MS[lane]);
    lines[lane].push({ ...one!, lane, deadline });
    startWhatCan();
    return;
  }
}

export function openLibraryFetch(url: string | URL, timeoutMs: number) {
  return new Promise<Response>((answer, fail) => {
    const lane = laneNow();
    lines[lane].push({
      url,
      timeoutMs,
      deadline: Date.now() + MAX_WAIT_MS[lane],
      lane,
      answer,
      fail,
    });
    startWhatCan();
  });
}
