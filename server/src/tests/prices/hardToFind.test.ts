// "Hard to find new" (prices/hardToFind.ts): said only when it's certain.
// Every time is worked out from now, so the test never ages
import { isHardToFindNew } from "../../prices/hardToFind.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const now = Date.now();
const daysAgo = (days: number) => new Date(now - days * DAY_MS);
const dayOf = (at: Date) => at.toISOString().slice(0, 10);
const oldBook = dayOf(daysAgo(20 * 365));

test("old, looked at by two stores, none had it new for a month: flagged", () => {
  expect(
    isHardToFindNew(oldBook, { lastNewAt: daysAgo(90), storesLooked: 2 }, now),
  ).toBe(true);
  // never seen new at all
  expect(
    isHardToFindNew(oldBook, { lastNewAt: null, storesLooked: 3 }, now),
  ).toBe(true);
});

test("a new copy in the last month: not flagged", () => {
  expect(
    isHardToFindNew(oldBook, { lastNewAt: daysAgo(10), storesLooked: 3 }, now),
  ).toBe(false);
});

test("too few stores looking: no stamp on a guess", () => {
  expect(
    isHardToFindNew(oldBook, { lastNewAt: null, storesLooked: 1 }, now),
  ).toBe(false);
  expect(isHardToFindNew(oldBook, undefined, now)).toBe(false);
});

test("a young or undated volume is never flagged", () => {
  const young = dayOf(daysAgo(100));
  expect(
    isHardToFindNew(young, { lastNewAt: null, storesLooked: 3 }, now),
  ).toBe(false);
  expect(isHardToFindNew(null, { lastNewAt: null, storesLooked: 3 }, now)).toBe(
    false,
  );
});
