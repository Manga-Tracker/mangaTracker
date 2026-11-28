// "Hard to find new": a volume no store we check has had new for a while,
// though they keep looking. Said only of what's certain: never "out of
// print", which we can't know, and never of a volume nobody has looked at
// lately (no looks, no stamp). The series and volume pages read it here; the
// pages say it with a stamp, and what it means on a tap (the app) or a hover
// (the website). Pure, so it can be tested on its own
const DAY_MS = 24 * 60 * 60 * 1000;

// how long no store must have had it new
export const NO_NEW_FOR_DAYS = 30;
// how many of the stores we check must have looked in that time
export const STORES_LOOKED = 2;
// a volume younger than this is between printings or still arriving in
// shops, not hard to find
export const OLD_ENOUGH_DAYS = 365;

export type NewSightings = {
  // the last time any store had it new, in print and in stock; null if never
  lastNewAt: Date | null;
  // how many stores looked at it in the last NO_NEW_FOR_DAYS days
  storesLooked: number;
};

export function isHardToFindNew(
  // its first day in English ("2004-11-16"); unknown, never flagged
  published: string | null | undefined,
  seen: NewSightings | undefined,
  now = Date.now(),
) {
  if (!published || !seen) return false;
  const out = new Date(published.slice(0, 10)).getTime();
  if (Number.isNaN(out) || now - out < OLD_ENOUGH_DAYS * DAY_MS) return false;
  if (seen.storesLooked < STORES_LOOKED) return false;
  return (
    seen.lastNewAt == null ||
    now - seen.lastNewAt.getTime() > NO_NEW_FOR_DAYS * DAY_MS
  );
}
