// The deals page's title and description: set by the page itself
// (pages/Prices/Deals.tsx usePageMeta) and by the site's server for crawlers
// and link previews (server.ts dealsTags), from this one place so the two
// never drift.
//
// The title carries today's date: the list is worked out again every few
// minutes (server prices/pagesService.ts getDealsPage), and searches for
// manga deals mostly find sale posts that ended long ago. The day is US
// Pacific time, so the browser and the site's server name the same one
export const dealsTitle = (now = new Date()) => {
  const day = now.toLocaleDateString("en-US", {
    timeZone: "America/Los_Angeles",
    month: "short",
    day: "numeric",
  });
  return `Manga deals today, ${day}: volumes under their usual price`;
};

export const DEALS_DESCRIPTION =
  "English manga volumes selling for less than they usually do right now, from the prices Manga Tracker checks across US stores. Biggest discounts first.";
