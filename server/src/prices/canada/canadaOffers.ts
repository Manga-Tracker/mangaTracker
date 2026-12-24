// Reading SerpApi's Canadian results into offers, in Canadian dollars. Only uses
// the shared title-matching rules; nothing here changes how US prices work.
import {
  JAPANESE_EDITION,
  fitsFoundByIsbn,
  listingMatches,
  type Held,
  type Whole,
} from "../stores/match.js";
import {
  CAD_SCALE,
  dropUnlikelyNew,
  isNotABook,
  isResaleSite,
  plausiblePrice,
} from "../stores/retailers.js";
import type { Offer } from "../types.js";
import { notThisBook } from "../stores/match.js";
import { notShownYet } from "../stores/affiliates.js";
import { directStoreLink } from "../stores/storeLinks.js";
import { linksStraight } from "./canadaLinks.js";
import {
  DIGITAL,
  SAYS_EBOOK,
  USED,
  cheapestOfEach,
  toCents,
} from "../offerHelpers.js";
import { isEbayStore, shippingFromText } from "../shipping.js";

export type CaShoppingResult = {
  title?: string;
  source?: string;
  snippet?: string;
  extensions?: string[];
  extracted_price?: number;
  product_link?: string;
  // the store's own listing, when Google gives it
  link?: string;
  // "Free delivery", "C$3.99 delivery": kept for an eBay seller's listing
  delivery?: string;
};

export type CaEbayResult = {
  title?: string;
  link?: string;
  product_id?: string;
  condition?: string;
  price?: { extracted?: number; from?: unknown };
  // "+C $5.00 shipping", "Free shipping" (prices/shipping.ts)
  shipping?: string;
};

// Google Shopping, Canada: Amazon.ca, Indigo, World of Books and the rest
export function shoppingOffers(
  results: CaShoppingResult[],
  title: string,
  held?: Held | null,
  whole?: Whole | null,
): Offer[] {
  const offers: Offer[] = [];
  for (const item of results) {
    if (!item.source || !(item.extracted_price && item.extracted_price > 0))
      continue;
    const name = item.title ?? "";
    if (!listingMatches(name, title, held, whole)) continue;
    const text = [name, item.snippet, ...(item.extensions ?? [])].join(" ");
    if (JAPANESE_EDITION.test(`${text} ${item.source}`)) continue;
    if (!fitsFoundByIsbn(name, title, held)) continue;
    if (isNotABook(item.source) || notThisBook(item, title)) continue;
    // a store not shown yet (Walmart.ca, until its affiliate link): left out
    // before Canada's big stores go first, so it can't push the others out
    if (notShownYet(item.source)) continue;
    const priceCents = toCents(item.extracted_price);
    if (!plausiblePrice(priceCents, CAD_SCALE)) continue;
    const offer: Offer = {
      store: item.source.replace(/^Amazon CA$/i, "Amazon.ca").slice(0, 60),
      format:
        DIGITAL.test(item.source) || SAYS_EBOOK.test(name) ? "ebook" : "print",
      condition: isResaleSite(item.source)
        ? "marketplace"
        : USED.test(text)
          ? "used"
          : "new",
      priceCents,
      currency: "CAD",
      inStock: true,
      url: directStoreLink(item.link) ?? directStoreLink(item.product_link),
      ...(isEbayStore(item.source) && {
        shippingCents: shippingFromText(item.delivery),
      }),
    };
    // only a row people can be sent straight to the store from: never
    // Google's page (canadaLinks.ts canadaOfferLink)
    if (linksStraight(offer, "ca")) offers.push(offer);
  }
  // (Canada's big stores come first once the unbelievable copies are gone:
  // canadaPrices.ts)
  return cheapestOfEach(offers);
}

// eBay.ca by ISBN: anything that ships to Canada, at the book's own price,
// with its shipping beside it
export function ebayCaOffers(
  results: CaEbayResult[],
  title: string,
  held?: Held | null,
): Offer[] {
  const offers: Offer[] = [];
  for (const item of results) {
    const name = item.title ?? "";
    const price = item.price?.extracted;
    const url = item.product_id
      ? `https://www.ebay.ca/itm/${item.product_id}`
      : (item.link ?? null);
    if (!price || item.price?.from || !url) continue;
    if (!fitsFoundByIsbn(name, title, held)) continue;
    if (JAPANESE_EDITION.test(name) || /\bimport\b/i.test(name)) continue;
    const priceCents = toCents(price);
    if (!plausiblePrice(priceCents, CAD_SCALE)) continue;
    offers.push({
      store: "eBay.ca",
      format: "print",
      condition: /^brand new/i.test(item.condition ?? "") ? "new" : "used",
      priceCents,
      currency: "CAD",
      inStock: true,
      url,
      shippingCents: shippingFromText(item.shipping),
    });
  }
  return cheapestOfEach(offers);
}

// both sources together, without new copies we don't believe, cheapest first
export const believableOffers = (offers: Offer[], usualCents?: number | null) =>
  dropUnlikelyNew(offers, usualCents).sort(
    (a, b) => a.priceCents - b.priceCents,
  );
