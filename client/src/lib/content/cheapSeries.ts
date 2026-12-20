// The "Complete series under $60" page's address and words: the page itself
// (pages/Prices/CheapSeries.tsx) and the site's server for search engines
// (server.ts cheapSeriesTags) both read them here, so they never drift
export const CHEAP_SERIES_PATH = "/complete-series-under-60";
export const CHEAP_SERIES_TITLE = "Complete manga series under $60";
export const CHEAP_SERIES_DESCRIPTION =
  "Finished manga you can buy whole for $60 or less, every volume new, from the prices Manga Tracker checks across US stores.";
export const CHEAP_SERIES_INTRO =
  "Finished manga you can buy whole for $60 or less, every volume new. Some stores add shipping.";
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

// "7 volumes, checked Dec 4": under its total
export const cheapSeriesFacts = (s: CheapSeries) =>
  `${s.volumes} volumes, checked ${new Date(s.checkedAt).toLocaleDateString(
    "en-US",
    { timeZone: "America/Los_Angeles", month: "short", day: "numeric" },
  )}`;
