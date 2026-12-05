// What the US and Canadian price searches share for reading SerpApi results,
// kept in one place so a fix reaches both
import { deliveredCents } from "./shipping.js";
import type { Offer } from "./types.js";

export const USED = /\b(used|pre-?owned|refurbished|second-?hand)\b/i;

// digital storefronts: their "price" is an ebook
export const DIGITAL =
  /\b(bookwalker|kindle|kobo|comixology|google play|apple books|nook)\b/i;
// a listing title naming an ebook: a Kindle copy at Amazon is named as one in
// its title, not its store. "Kindle" alone isn't enough (a series' own name
// could say it)
export const SAYS_EBOOK =
  /\b(kindle edition|ebook|e-book|digital edition|nook book)\b/i;

export const toCents = (dollars: number) => Math.round(dollars * 100);

// the cheapest offer for each store + format + condition, by what a reader
// pays: an eBay listing with its shipping known beats one without, and among
// those the lowest price plus shipping wins
export const cheapestOfEach = (offers: Offer[]) => {
  const best = new Map<string, Offer>();
  for (const o of offers) {
    const key = `${o.store}|${o.format}|${o.condition}`;
    const current = best.get(key);
    if (!current || cheaper(o, current)) best.set(key, o);
  }
  return [...best.values()];
};

const cheaper = (a: Offer, b: Offer) => {
  const paidA = deliveredCents(a);
  const paidB = deliveredCents(b);
  if (paidA != null && paidB != null) return paidA < paidB;
  if (paidA != null || paidB != null) return paidA != null;
  return a.priceCents < b.priceCents;
};
