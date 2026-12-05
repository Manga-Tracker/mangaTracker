// SerpApi's Google Shopping search: one call returns listings from many US
// stores (Amazon, Barnes & Noble, Walmart, Target, ...). Needs SERPAPI_API_KEY
// from serpapi.com, and more keys can be added (see serpapiKeys.ts). Each search
// counts against that key's monthly plan, so a key stops at SERPAPI_MONTHLY_LIMIT
// (default 250, the free plan) for the calendar month and the next takes over.
// https://serpapi.com/google-shopping-api
import { notShownYet } from "../stores/affiliates.js";
import {
  JAPANESE_EDITION,
  listingMatches,
  shoppingQuery,
} from "../stores/match.js";
import {
  dropUnlikelyNew,
  isResaleSite,
  isNotABook,
  plausiblePrice,
} from "../stores/retailers.js";
import type { Offer, Provider } from "../types.js";
import { isKnownShop, linksToStore } from "../stores/storeLinks.js";
import { notThisBook } from "../stores/match.js";
export { notThisBook };
import { searchSerpApi, serpApiEnabled } from "./serpapiClient.js";
import { DIGITAL, USED, cheapestOfEach } from "../offerHelpers.js";
import { isEbayStore, shippingFromText } from "../shipping.js";

// a single paperback volume sits in a narrow band; listings far outside it
// are case packs, collector lots or mislabeled sets. Bulk listings can
// outnumber real ones, so anchor on the cheaper end (25th percentile)
// rather than the median
const withinTypicalRange = (allOffers: Offer[]) => {
  const offers = allOffers.filter((o) => plausiblePrice(o.priceCents));
  const prices = offers
    .filter((o) => o.condition === "new" && o.format === "print")
    .map((o) => o.priceCents)
    .sort((a, b) => a - b);
  if (prices.length < 3) return offers;
  const anchor = prices[Math.floor((prices.length - 1) / 4)]!;
  return offers.filter(
    (o) => o.priceCents >= anchor * 0.4 && o.priceCents <= anchor * 2.2,
  );
};

// Print copies from stores people know (Amazon, Bookshop.org, our other
// affiliates, the big bookstores) come first: with any of them among the
// copies kept, other shops' print copies aren't shown. Only when none has it
// (a rare or older volume) are they, linked straight to their own listing
// (owner's call, 2026-12-04). Ebooks are left as they are. Run last, so a
// known store's copy that was dropped as unbelievable can't push the others
// out and leave nothing
export const knownShopsFirst = (offers: Offer[]) => {
  // new copies against new, used and resold against used: a known store's
  // used copy never pushes out the only new one
  const kind = (o: Offer) => (o.condition === "new" ? "new" : "used");
  const known = new Set(
    offers
      .filter((o) => o.format === "print" && isKnownShop(o.store))
      .map(kind),
  );
  return offers.filter(
    (o) => o.format !== "print" || isKnownShop(o.store) || !known.has(kind(o)),
  );
};

// the store's own link when Google Shopping gives one (it often gives only
// its own page): rows from a store we can't search are kept only with one
// a listing title naming an ebook (a series' own name can't: "kindle"
// alone, or "nook", could be one)
const SAYS_EBOOK = /\b(kindle edition|ebook|e-book|digital edition)\b/i;

const directLink = (link: string | undefined) => {
  if (!link) return null;
  try {
    return /^(www\.|shopping\.)?google\.[a-z.]+$/.test(new URL(link).hostname)
      ? null
      : link;
  } catch {
    return null;
  }
};

type ShoppingResult = {
  title?: string;
  source?: string;
  snippet?: string;
  extensions?: string[];
  extracted_price?: number;
  product_link?: string;
  // the store's own listing, when Google gives it
  link?: string;
  // "Free delivery", "$3.99 delivery": kept for an eBay seller's listing
  delivery?: string;
};

type SearchResults = { error?: string; shopping_results?: ShoppingResult[] };

const serpapi: Provider = {
  id: "serpapi",
  store: "Google Shopping",
  enabled: serpApiEnabled,

  async fetchOffers(_isbn13, signal, book) {
    if (!book.title) return [];

    const data = await searchSerpApi<SearchResults>(
      {
        engine: "google_shopping",
        q: shoppingQuery(book.title),
        gl: "us",
        hl: "en",
      },
      signal,
    );

    // the cheapest matching listing from each store, new and used separately
    const offers: Offer[] = [];
    for (const item of data.shopping_results ?? []) {
      if (!item.source || !(item.extracted_price && item.extracted_price > 0)) {
        continue;
      }
      if (!listingMatches(item.title ?? "", book.title)) continue;
      if (notThisBook(item, book.title)) continue;
      const text = [item.title, item.snippet, ...(item.extensions ?? [])].join(
        " ",
      );
      if (JAPANESE_EDITION.test(`${text} ${item.source}`)) continue;
      if (isNotABook(item.source) || notShownYet(item.source)) continue;
      const condition = isResaleSite(item.source)
        ? "marketplace"
        : USED.test(text)
          ? "used"
          : "new";
      // a Kindle copy at Amazon is named as one in its title, not its store
      const format =
        DIGITAL.test(item.source) || SAYS_EBOOK.test(item.title ?? "")
          ? "ebook"
          : "print";
      const priceCents = Math.round(item.extracted_price * 100);
      const offer: Offer = {
        store: item.source.slice(0, 60),
        format,
        condition,
        priceCents,
        currency: "USD",
        inStock: true,
        url: directLink(item.link) ?? item.product_link ?? null,
        ...(isEbayStore(item.source) && {
          shippingCents: shippingFromText(item.delivery),
        }),
      };
      // Google's own page for it, from a store we can't send people
      // straight to: not shown (stores/storeLinks.ts affiliateOfferUrl)
      if (linksToStore(offer)) offers.push(offer);
    }
    // unbelievable "new" copies go before the typical range is worked out,
    // so they can't drag it down
    return knownShopsFirst(
      withinTypicalRange(dropUnlikelyNew(cheapestOfEach(offers))),
    );
  },
};

export default serpapi;
