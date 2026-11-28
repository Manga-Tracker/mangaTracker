// What "Hard to find new" says, the same on the website and in the app: the
// stamp, and what it means (a hover on the website, a sheet in the app).
// Only what's certain: never "out of print", which we can't know
// (the server's prices/hardToFind.ts decides when it's said)
export const HARD_STAMP = "Hard to find new";

const MONTH = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

// "No store we check has had it new since Mar 2026", or, never seen new,
// "No store we check has had it new"
export const hardToFindLine = (lastNewAt: string | null | undefined) =>
  lastNewAt
    ? `No store we check has had it new since ${MONTH.format(new Date(lastNewAt))}.`
    : "No store we check has had it new.";

// the line after it, on the volume's own page (its store links are below):
// where to look instead, as far as we know whether a used copy is on sale
export const hardUsedLine = (usedOnSale = true) =>
  usedOnSale
    ? "Used copies are the way to get it now."
    : "Used copies turn up now and then: the store links below find them.";
