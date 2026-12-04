// A picture host that has stopped answering is passed over for a while, so
// a page of 24 covers doesn't wait on it 24 times. Open Library's cover
// server sometimes hangs for hours; while it does, a series cover goes
// straight to its next picture (the series cover route, pricesController.ts).
//
// After FAILS_TO_SKIP failures in a row (a timeout, no connection, a 5xx),
// the host is skipped for SKIP_FOR_MS; then it's tried again, and one answer
// puts it back. A 404 is an answer, not a failure: that picture just isn't
// there.

const FAILS_TO_SKIP = 3;
const SKIP_FOR_MS = 10 * 60 * 1000;

type Health = { failsInARow: number; skipUntil: number };
const hosts = new Map<string, Health>();

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

// whether this picture's host is being passed over right now
export function isSkipped(url: string, now = Date.now()) {
  return (hosts.get(hostOf(url))?.skipUntil ?? 0) > now;
}

// the host answered (a picture, or a 404)
export function answered(url: string) {
  hosts.delete(hostOf(url));
}

// the host didn't answer: skipped once it has failed enough times in a row
export function failed(url: string, now = Date.now()) {
  const host = hostOf(url);
  const health = hosts.get(host) ?? { failsInARow: 0, skipUntil: 0 };
  health.failsInARow++;
  if (health.failsInARow >= FAILS_TO_SKIP) {
    health.skipUntil = now + SKIP_FOR_MS;
    health.failsInARow = 0;
  }
  hosts.set(host, health);
}

// for the tests
export const forgetHosts = () => hosts.clear();
