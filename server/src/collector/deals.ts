// "Sales right now": the rules for a store's sale. The sales themselves are
// kept by the site's owner on /sales/manage (storeSales.ts, the store_sales
// table): each has an end date and hides itself once that day is over.
// Amazon, eBay and Books-A-Million links get our tag on the way out; a link
// that's already ours (a CJ or Bookshop.org affiliate link) goes as written.
import {
  bamAffiliateUrl,
  ebayAffiliateUrl,
} from "../prices/stores/affiliates.js";
import { ourTags } from "../prices/stores/storeLinks.js";
import config from "../config/config.js";

// the price pages a sale can be on, and where on them it sits: the top, under
// the prices, the margin beside the page (wide screens; the top on others),
// the bottom, or a note above a phone's bottom bar (the top on others)
export const SALE_PAGES = ["home", "series", "volume"] as const;
export const SALE_SPOTS = ["top", "under", "margin", "bottom", "note"] as const;
export type SalePage = (typeof SALE_PAGES)[number];
export type SaleSpot = (typeof SALE_SPOTS)[number];

export type Deal = {
  // the sale's row, so readers' closing one never closes a twin
  id?: number;
  store: string;
  text: string;
  code?: string;
  url: string;
  // the last day it runs, "YYYY-MM-DD" (through the end of that day, US
  // time); null: until the owner turns it off
  ends: string | null;
  pages: SalePage[];
  spot: SaleSpot;
  // the owner put it first in All Deals' sales box
  featured: boolean;
};

// whether a sale is still running: through the whole of its last day,
// wherever in the US someone is (until 8am UTC the next day). One with no
// last day always is; a bad date never runs
export function isRunning(ends: string | null, now = new Date()): boolean {
  if (ends === null) return true;
  const [y, m, day] = ends.split("-").map(Number);
  if (!y || !m || !day) return false;
  return now.getTime() < Date.UTC(y, m - 1, day + 1, 8);
}
// the sales still running
export const liveDeals = <T extends Pick<Deal, "ends">>(
  deals: T[],
  now = new Date(),
): T[] => deals.filter((d) => isRunning(d.ends, now));

// a store's link with our tag, where we have one: Amazon's associate tag,
// eBay's campaign, Books-A-Million through CJ. Anything else goes as written
export function dealLink(url: string): string {
  let link: URL;
  try {
    link = new URL(url);
  } catch {
    return url;
  }
  const host = link.hostname.replace(/^www\./, "");
  if (host === "amazon.com" || host.endsWith(".amazon.com")) {
    const tag = config.AMAZON_ASSOCIATE_TAG;
    if (tag) link.searchParams.set("tag", tag);
    return link.toString();
  }
  if (host === "ebay.com" || host.endsWith(".ebay.com"))
    return ebayAffiliateUrl(link.toString(), "deal");
  if (host === "booksamillion.com") return bamAffiliateUrl(link.toString());
  return ourTags(url) ?? url;
}
