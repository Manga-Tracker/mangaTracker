// Where Canadian prices link to: Amazon.ca with our Associates tag, eBay.ca
// with eBay Canada's tracking, and each store's own search. Kept apart from
// the checks, so any page showing a Canadian price can link it the same way
// without pulling in the checking code.
import { notShownYet } from "../stores/affiliates.js";
import config from "../../config/config.js";
import {
  EBAY_CA,
  ebayAffiliateUrl,
  ebayCampaignId,
} from "../stores/affiliates.js";
import type { Offer } from "../types.js";
import type { Country } from "../../models/priceTables.js";
import {
  affiliateOfferUrl,
  isAffiliateUrl,
  STORE_SEARCHES,
  isGoogleLink,
  isKnownShop,
  linksToStore,
} from "../stores/storeLinks.js";

// eBay Partner Network for ebay.ca: the same campaign as the US links, with
// eBay Canada's own codes
const ebayCa = (url: string, source: string) =>
  ebayAffiliateUrl(url, source, EBAY_CA);

// an Amazon.ca listing's own link, with our tag; null for any other link
const amazonCaTag = (url: string | null) => {
  const tag = config.CANADA_AMAZON_AFFILIATE;
  let link: URL;
  try {
    link = new URL(url ?? "");
  } catch {
    return null;
  }
  if (!/^(www\.)?amazon\.ca$/i.test(link.hostname)) return null;
  if (tag) link.searchParams.set("tag", tag);
  return { url: link.toString(), affiliate: Boolean(tag) };
};

// Amazon.ca with our Associates tag when there is one
const amazonCa = (isbn13: string) => {
  const tag = config.CANADA_AMAZON_AFFILIATE;
  return `https://www.amazon.ca/s?k=${isbn13}${tag ? `&tag=${encodeURIComponent(tag)}` : ""}`;
};

export const canadaStoreLinks = (isbn13: string) =>
  everyCanadaLink(isbn13).filter((link) => !notShownYet(link.store));
const everyCanadaLink = (isbn13: string) => [
  {
    store: "Amazon.ca",
    url: amazonCa(isbn13),
    affiliate: Boolean(config.CANADA_AMAZON_AFFILIATE),
  },
  {
    store: "Indigo",
    url: `https://www.indigo.ca/search?q=${isbn13}`,
    affiliate: false,
  },
  {
    store: "eBay.ca",
    url: ebayCa(`https://www.ebay.ca/sch/i.html?_nkw=${isbn13}`, "ca-search"),
    affiliate: Boolean(ebayCampaignId()),
  },
  {
    store: "Walmart.ca",
    url: `https://www.walmart.ca/search?q=${isbn13}`,
    affiliate: false,
  },
];

// Canada's big stores, as Google Shopping (google.ca) names them, and
// their own search for an ISBN: the same searches as the store links above
export const CANADA_SEARCHES: [RegExp, (isbn13: string) => string][] = [
  [/^amazon(\.ca| ca| canada)?$/i, amazonCa],
  [
    /^(indigo( books (&|and) music)?|indigo\.ca|indigo chapters|chapters( indigo)?|coles)$/i,
    (isbn13) => `https://www.indigo.ca/search?q=${isbn13}`,
  ],
  [
    /^walmart(\.ca| canada)?$/i,
    (isbn13) => `https://www.walmart.ca/search?q=${isbn13}`,
  ],
  [
    /^ebay(\.ca)?( - .+)?$/i,
    (isbn13) =>
      ebayCa(`https://www.ebay.ca/sch/i.html?_nkw=${isbn13}`, "ca-search"),
  ],
];
const canadaStoreSearch = (store: string, isbn13: string) => {
  const found = CANADA_SEARCHES.find(([pattern]) => pattern.test(store.trim()));
  return found ? found[1](isbn13) : null;
};
// a Canadian store we know and can send people straight to
export const isKnownCanadaShop = (store: string) =>
  !notShownYet(store) && canadaStoreSearch(store, "9780000000000") !== null;

// A Canadian price's link, as shown: Amazon.ca's row goes to Amazon.ca
// itself, with the tag, rather than through Google; eBay.ca's rows get eBay
// Canada's tracking. Any other row from Google Shopping goes straight to the
// store: its own search for this ISBN, or no link (an ebook's ISBN isn't the
// print one; a shop we don't know), never Google's page. Every Canadian
// price shown anywhere goes through this
export function canadaOfferLink(
  offer: Pick<Offer, "store" | "url" | "format">,
  isbn13: string,
): { url: string | null; affiliate: boolean } {
  // (a print copy: an ebook's ISBN isn't the print one)
  if (offer.store === "Amazon.ca" && offer.format !== "ebook")
    return {
      url: amazonCa(isbn13),
      affiliate: Boolean(config.CANADA_AMAZON_AFFILIATE),
    };
  // an Amazon.ca listing (a Kindle book): with our tag
  const tagged = amazonCaTag(offer.url);
  if (tagged) return tagged;
  // eBay.ca's own rows and its sellers' ("eBay - seller")
  if (
    /^ebay\b/i.test(offer.store.trim()) &&
    offer.url &&
    !isGoogleLink(offer.url) &&
    (offer.store === "eBay.ca" ||
      /^https?:\/\/([a-z0-9-]+\.)*ebay\.ca\//i.test(offer.url))
  )
    return {
      url: ebayCa(offer.url, "ca-listing"),
      affiliate: Boolean(ebayCampaignId()),
    };
  if (offer.url && !isGoogleLink(offer.url))
    return { url: offer.url, affiliate: false };
  const url =
    offer.format === "print" ? canadaStoreSearch(offer.store, isbn13) : null;
  return { url, affiliate: isAffiliateUrl(url) };
}

// whether a Google Shopping row can be sent straight to its store, in its
// country (used when a check's rows are kept)
export const linksStraight = (
  offer: Pick<Offer, "store" | "url" | "format">,
  country: Country,
) => linksToStore(offer, country === "ca" ? isKnownCanadaShop : undefined);

// the stores known in a country, as patterns the database can use too
// (models/priceTables.ts shownSamples): those not shown yet left out
export const knownStorePatterns = (country: Country) =>
  (country === "ca" ? CANADA_SEARCHES : STORE_SEARCHES)
    .map(([pattern]) => pattern)
    .filter((pattern) => !pattern.test("Walmart") || !notShownYet("Walmart"));

// A saved price that's hidden everywhere (owner's call, 2026-12-04): one
// with only Google's page to send people to (or a Google Shopping row with
// no link at all), unless it's a print copy at a known store, which gets
// the store's own search. Rows from any other source with their own link,
// or none, are never touched. One rule: models/priceBooks.ts currentOf
// reads it, and models/priceTables.ts shownSamples is the same in SQL
export const isHiddenRow = (
  row: Pick<Offer, "store" | "url" | "format"> & { source?: string | null },
  country: Country,
) => {
  const googleOnly =
    isGoogleLink(row.url) || (row.source === "shopping" && !row.url);
  if (!googleOnly) return false;
  return !(row.format === "print" && knownIn(country)(row.store));
};

// the stores known in a country (stores/storeLinks.ts isKnownShop)
export const knownIn = (country: Country) =>
  country === "ca" ? isKnownCanadaShop : isKnownShop;

// the series page's "other stores" for box sets, in Canada
export const canadaBoxSetLinks = (series: string) => {
  const query = `${series} manga box set`;
  const tag = config.CANADA_AMAZON_AFFILIATE;
  const amazon = new URLSearchParams({ k: query });
  if (tag) amazon.set("tag", tag);
  return [
    {
      store: "Amazon.ca",
      url: `https://www.amazon.ca/s?${amazon}`,
      affiliate: Boolean(tag),
    },
    {
      store: "eBay.ca",
      url: ebayCa(
        `https://www.ebay.ca/sch/i.html?${new URLSearchParams({ _nkw: query })}`,
        "ca-box-sets",
      ),
      affiliate: Boolean(ebayCampaignId()),
    },
    {
      store: "Indigo",
      url: `https://www.indigo.ca/search?${new URLSearchParams({ q: query })}`,
      affiliate: false,
    },
  ];
};

// a saved price's link in either country: the US price pages' affiliate rules,
// or the Canadian ones above
export function linkFor(
  country: Country,
  offer: Pick<Offer, "store" | "url" | "format" | "condition">,
  isbn13: string,
): { url: string | null; affiliate: boolean } {
  if (country === "ca") return canadaOfferLink(offer, isbn13);
  const url = affiliateOfferUrl(offer, isbn13);
  return { url, affiliate: isAffiliateUrl(url) };
}
