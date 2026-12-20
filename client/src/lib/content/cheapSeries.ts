// The "Complete manga series under $60" pages' addresses and words, one page
// for each budget. The page itself (pages/Prices/CheapSeries.tsx) and the
// site's server for search engines (server.ts cheapSeriesTags) both read them
// here, so they never drift.
//
// Each budget is a ceiling: $120 has everything under $60 in it too. A new
// one also goes in routes.tsx, pagePaths.ts and the API's CHEAP_SERIES_BUDGETS
// (server/src/prices/cheapSeries.ts), in dollars, lowest first
export const BUDGETS = [60, 120, 200] as const;
export type Budget = (typeof BUDGETS)[number];

const PATH_START = "/complete-series-under-";
export const cheapSeriesPath = (budget: Budget) => `${PATH_START}${budget}`;
// the budget an address is for; null when it isn't one of these pages
export const budgetOf = (path: string): Budget | null =>
  BUDGETS.find(
    (b) => path.toLowerCase().replace(/\/+$/, "") === cheapSeriesPath(b),
  ) ?? null;

// the way in, from other pages
export const CHEAP_SERIES_PATH = cheapSeriesPath(BUDGETS[0]);
export const CHEAP_SERIES_LINK = "Complete manga series for your budget";

export const cheapSeriesTitle = (budget: Budget) =>
  `Complete manga series under $${budget}`;
export const cheapSeriesDescription = (budget: Budget) =>
  `Finished manga you can buy whole for $${budget} or less before shipping, every volume new, from the prices Manga Tracker checks across US stores.`;
export const CHEAP_SERIES_INTRO =
  "Finished manga, every volume new, bought one by one. A box set can cost less, and some stores add shipping.";
export const noCheapSeries = (budget: Budget) =>
  `No series under $${budget} right now.`;
export const CHEAP_SERIES_NOTE =
  "Totals use the cheapest new copy of each volume in stock when last checked, and prices change. eBay's shipping is included, other stores' isn't. Amazon's prices aren't counted.";

export type CheapSeries = {
  name: string;
  coverUrl: string | null;
  volumes: number;
  totalCents: number;
  // some of it is from a store whose shipping isn't in the total
  shippingExtra: boolean;
  // the day its oldest price was checked
  checkedAt: string;
};

// the API sends every series up to the highest budget, best known first
export const withinBudget = (series: CheapSeries[], budget: Budget) =>
  series.filter((s) => s.totalCents <= budget * 100);

// the next budget up with more in it, and how many more: where to look when
// this one's list ends (or is empty)
export function nextBudget(series: CheapSeries[], budget: Budget) {
  const here = withinBudget(series, budget).length;
  for (const next of BUDGETS) {
    const more = withinBudget(series, next).length - here;
    if (next > budget && more > 0) return { budget: next, more };
  }
  return null;
}

// "7 volumes, checked Dec 4": under its total
export const cheapSeriesFacts = (s: CheapSeries) =>
  `${s.volumes} volumes, checked ${new Date(s.checkedAt).toLocaleDateString(
    "en-US",
    { timeZone: "America/Los_Angeles", month: "short", day: "numeric" },
  )}`;
