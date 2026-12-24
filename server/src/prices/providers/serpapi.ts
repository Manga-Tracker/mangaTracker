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
import {
  directStoreLink,
  knownShopsFirst,
  linksToStore,
} from "../stores/storeLinks.js";
import { notThisBook } from "../stores/match.js";
export { knownShopsFirst, notThisBook };
import { searchSerpApi, serpApiEnabled } from "./serpapiClient.js";
import { DIGITAL, SAYS_EBOOK, USED, cheapestOfEach } from "../offerHelpers.js";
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
        q: shoppingQuery(book.title, book.held, book.whole),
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
      if (!listingMatches(item.title ?? "", book.title, book.held, book.whole))
        continue;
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
        url: directStoreLink(item.link) ?? directStoreLink(item.product_link),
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
    // (known stores first once the volume's usual price has judged them:
    // volumeService.ts)
    return withinTypicalRange(dropUnlikelyNew(cheapestOfEach(offers)));
  },
};

export default serpapi;
