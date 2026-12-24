// Live prices straight from one store, through SerpApi's store searches. Each
// row links to the exact listing, so unlike a Google Shopping row, a click on
// it carries our affiliate tracking. Every search here costs one SerpApi search.
// https://serpapi.com/ebay-search-api
// https://serpapi.com/amazon-search-api
import { amazonTag, ebayAffiliateUrl } from "../stores/affiliates.js";
import {
  JAPANESE_EDITION,
  fitsFoundByIsbn,
  listingMatches,
  type Held,
  type Whole,
} from "../stores/match.js";
import { plausiblePrice } from "../stores/retailers.js";
import type { Offer, Provider } from "../types.js";
import ebayApi from "./ebay.js";
import keepa from "./keepa.js";
import { searchSerpApi, serpApiEnabled } from "./serpapiClient.js";
import { cheapestOfEach, toCents } from "../offerHelpers.js";
import { shippingFromText } from "../shipping.js";

// ---------- eBay ----------

type EbayResult = {
  title?: string;
  link?: string;
  product_id?: string;
  condition?: string;
  location?: string;
  // a range ({ from, to }) means several variants, so no one price to show
  price?: { extracted?: number; from?: unknown };
  // "+$4.99 shipping", "Free shipping" (prices/shipping.ts)
  shipping?: string;
};

// the listing without eBay's tracking, ready for our own
const ebayItemUrl = ({ product_id, link }: EbayResult) => {
  if (product_id) return `https://www.ebay.com/itm/${product_id}`;
  if (!link) return null;
  // one odd link drops that listing, not every eBay price the search paid for
  try {
    const url = new URL(link);
    return `${url.origin}${url.pathname}`;
  } catch {
    return null;
  }
};

// The search is by ISBN, so a differently worded title is still this book. Only
// what the title says is something else gets dropped: sets, other volumes,
// Japanese editions, imports and anything not already in the US
export function ebayOffers(
  results: EbayResult[],
  title: string,
  held?: Held | null,
): Offer[] {
  const offers: Offer[] = [];
  for (const item of results) {
    const name = item.title ?? "";
    const price = item.price?.extracted;
    const url = ebayItemUrl(item);
    if (!price || item.price?.from || !url) continue;
    if (!/united states/i.test(item.location ?? "")) continue;
    if (!fitsFoundByIsbn(name, title, held)) continue;
    if (JAPANESE_EDITION.test(name) || /\bimport\b/i.test(name)) continue;

    const priceCents = toCents(price);
    if (!plausiblePrice(priceCents)) continue;
    offers.push({
      store: "eBay",
      format: "print",
      condition: /^brand new/i.test(item.condition ?? "") ? "new" : "used",
      priceCents,
      currency: "USD",
      inStock: true,
      url: ebayAffiliateUrl(url, "listing"),
      shippingCents: shippingFromText(item.shipping),
    });
  }
  return cheapestOfEach(offers);
}

export const ebaySearch: Provider = {
  id: "serpapi-ebay",
  store: "eBay",
  // eBay's own API, once it's set up, says the same thing for free
  enabled: () => serpApiEnabled() && !ebayApi.enabled(),

  async fetchOffers(isbn13, signal, book) {
    const data = await searchSerpApi<{
      error?: string;
      organic_results?: EbayResult[];
    }>(
      {
        engine: "ebay",
        _nkw: isbn13,
        _sop: "15", // cheapest first (eBay sorts by price plus shipping)
        buying_format: "BIN", // no auctions: their price isn't the final one
      },
      signal,
    );
    return ebayOffers(data.organic_results ?? [], book.title, book.held);
  },
};

// ---------- Amazon ----------

type AmazonResult = {
  asin?: string;
  title?: string;
  link_clean?: string;
  extracted_price?: number;
};

// the ISBN-10 Amazon files a printed book under, for 978 ISBNs
export function isbn10Of(isbn13: string) {
  if (!isbn13.startsWith("978")) return null;
  const body = isbn13.slice(3, 12);
  const sum = [...body].reduce((n, d, i) => n + Number(d) * (10 - i), 0);
  const check = (11 - (sum % 11)) % 11;
  return `${body}${check === 10 ? "X" : check}`;
}

const amazonUrl = (asin: string) => {
  const tag = amazonTag();
  return `https://www.amazon.com/dp/${asin}${tag ? `?tag=${encodeURIComponent(tag)}` : ""}`;
};

export function amazonOffers(
  results: AmazonResult[],
  isbn13: string,
  title: string,
  held?: Held | null,
  whole?: Whole | null,
): Offer[] {
  const offers: Offer[] = [];
  for (const item of results) {
    const { asin, extracted_price: price } = item;
    if (!asin || !price) continue;
    const name = item.title ?? "";
    const exact = asin === isbn10Of(isbn13);
    if (!exact && !listingMatches(name, title, held, whole)) continue;
    const priceCents = toCents(price);
    if (!plausiblePrice(priceCents)) continue;
    offers.push({
      store: "Amazon",
      format: /kindle|-ebook\b/i.test(`${name} ${item.link_clean ?? ""}`)
        ? "ebook"
        : "print",
      condition: "new",
      priceCents,
      currency: "USD",
      inStock: true,
      url: amazonUrl(asin),
    });
  }
  return cheapestOfEach(offers);
}

export const amazonSearch: Provider = {
  id: "serpapi-amazon",
  store: "Amazon",
  enabled: () => serpApiEnabled() && !keepa.enabled(),

  async fetchOffers(isbn13, signal, book) {
    const data = await searchSerpApi<{
      error?: string;
      organic_results?: AmazonResult[];
    }>({ engine: "amazon", k: isbn13 }, signal);
    return amazonOffers(
      data.organic_results ?? [],
      isbn13,
      book.title,
      book.held,
      book.whole,
    );
  },
};
