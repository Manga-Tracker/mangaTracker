// How long a saved price counts as fresh: older, it's shown with its age,
// and a total counting it says "About". One rule for the whole site: the
// server's models/priceAge.ts FRESH_FOR_MS. On its own, with nothing to
// import, so the server's tests can load what uses it
export const PRICE_FRESH_DAYS = 7;

// How long a price can count toward a total said to the cent ("$214.37
// new", not "About $210"): as long as a price is shown at all (the
// server's models/priceAge.ts SHOWN_FOR_MS, 30 days), longer than it's
// fresh on its own, as a total adds many up and one a few weeks old barely
// moves it. Both totals, collecting a series and finishing it, go by this
// (lib/finishCost.ts)
export const TOTAL_EXACT_DAYS = 30;

// whether a price checked then can (one with no date can: an older API's)
const EXACT_FOR_MS = TOTAL_EXACT_DAYS * 24 * 60 * 60 * 1000;
export const isFresh = (checkedAt: string | null | undefined, now: number) =>
  !checkedAt || now - new Date(checkedAt).getTime() <= EXACT_FOR_MS;
