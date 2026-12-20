// How old a saved price can be and still be shown. One rule for the whole
// site, both countries:
//   under 7 days     a price, as it is
//   7 to 30 days     still shown, with its age ("checked 12 days ago"); a
//                    total counting it stays to the cent (the client's
//                    lib/priceAge.ts TOTAL_EXACT_DAYS)
//   over 30 days     not shown on cards, totals, the shelf or anywhere else;
//                    it only goes into the "About" estimates (each volume's
//                    usual price, getRecordedMedians) until a fresh check
//                    replaces it
// The one exception: a volume's own page (and the preview search engines
// read of it, which has to match it) keeps its prices up to 90 days, with
// their age beside them. It's where people land from a search, and a dated
// price there still helps; search engines see exactly what visitors see
// Part of the price queries (priceQueries.ts lists the parts).
const DAY_MS = 24 * 60 * 60 * 1000;
export const FRESH_FOR_MS = 7 * DAY_MS;
export const SHOWN_FOR_MS = 30 * DAY_MS;
export const ON_ITS_OWN_PAGE_FOR_MS = 90 * DAY_MS;
// An eBay box set is one seller's one listing: sold, its link is dead, so it
// shows only this long after eBay last had it. A series' page looks again
// once it's older (boxSetScan.ts)
export const EBAY_SET_SHOWN_FOR_MS = 3 * DAY_MS;
// The same of a volume's eBay copy: its price still shows for 30 days, but
// past this its link goes to a search for the book, not to the one listing
// (prices/copies.ts)
export const EBAY_LISTING_SURE_FOR_MS = 3 * DAY_MS;

// whether a price checked then can still be shown (`forMs`: on its own page,
// ON_ITS_OWN_PAGE_FOR_MS)
export const stillShown = (
  at: Date | string,
  now = Date.now(),
  forMs = SHOWN_FOR_MS,
) => now - new Date(at).getTime() <= forMs;

// the same, on the volume's own page
export const shownOnItsPage = (at: Date | string, now = Date.now()) =>
  stillShown(at, now, ON_ITS_OWN_PAGE_FOR_MS);

// Older than that, up to a year: a volume's last prices, shown on its page
// only while a live check is running for it (dimmed, with their month), so
// nobody waits on an empty page; replaced by the check's answer, or gone if
// it can't run (getOlderOffers, volumeService.ts)
export const LAST_SEEN_FOR_MS = 365 * DAY_MS;
export const olderButKept = (at: Date | string, now = Date.now()) =>
  !shownOnItsPage(at, now) && stillShown(at, now, LAST_SEEN_FOR_MS);
