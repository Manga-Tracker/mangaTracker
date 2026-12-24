// Links out to stores. Two jobs:
//  1. storeLinks(): stores without a price API we can use. We link to their
//     search for this ISBN so people can check the price there themselves.
//  2. affiliateOfferUrl(): rewrites an offer's link so it carries our
//     affiliate tracking when the store is one we're an affiliate of.
// Stores with an affiliate setting in server/.env (see affiliates.ts) get
// affiliate links.
import {
  amazonTag,
  amazonCaTag,
  bamAffiliateUrl,
  betterWorldBooksLink,
  bookshopId,
  bwbAffiliateUrl,
  CJ_CLICK_HOSTS,
  cjWebsiteId,
  ebayAffiliateUrl,
  ebayCampaignId,
  impactKeysSet,
  walmartAffiliate,
  notShownYet,
} from "./affiliates.js";
import { isDearResale, isRetailer } from "./retailers.js";
import { deliveredCents } from "../shipping.js";
import type { Offer } from "../types.js";

export type StoreLink = { store: string; url: string; affiliate: boolean };

const amazonUrl = (isbn13: string) => {
  const params = new URLSearchParams({ k: isbn13 });
  const tag = amazonTag();
  if (tag) params.set("tag", tag);
  return `https://www.amazon.com/s?${params}`;
};

// with an affiliate ID, Bookshop's own link format goes straight to the
// book's page; without one, a plain search
const bookshopUrl = (isbn13: string) => {
  const id = bookshopId();
  return id
    ? `https://bookshop.org/a/${encodeURIComponent(id)}/${isbn13}`
    : `https://bookshop.org/search?keywords=${isbn13}`;
};

const ebayUrl = (isbn13: string, source = "store-link") =>
  ebayAffiliateUrl(
    `https://www.ebay.com/sch/i.html?${new URLSearchParams({ _nkw: isbn13 })}`,
    source,
  );

// Google's own pages (search, shopping, its ad redirects, on doubleclick
// too), as patterns the database can use too (models/priceTables.ts
// shownSamples). Google Play and Google Books are stores of their own
export const GOOGLE_PAGE =
  "^https?://([a-z0-9-]+\\.)*(google(adservices)?\\.[a-z.]+|doubleclick\\.net)([/?:#]|$)";
export const GOOGLE_STORE =
  "^https?://((play|books)\\.google\\.|(www\\.)?google\\.[a-z.]+/books/edition/)";
const googlePage = new RegExp(GOOGLE_PAGE, "i");
const googleStore = new RegExp(GOOGLE_STORE, "i");
export const isGoogleLink = (url: string | null) =>
  Boolean(url && googlePage.test(url) && !googleStore.test(url));

// Google Shopping store names for the affiliate stores themselves. Exact
// names only: "Kinokuniya Bookshop" isn't Bookshop.org, and "eBay - seller"
// is eBay itself
// stores Google Shopping names its own way, as the store links name them, so
// one store is one row ("Barnes and Noble" and "Barnes & Noble" alike)
const STORE_NAMES: Record<string, string> = {
  "books a million": "Books-A-Million",
  "barnes and noble": "Barnes & Noble",
  "barnes & noble": "Barnes & Noble",
};
export const storeName = (store: string) =>
  STORE_NAMES[
    store
      .replace(/’/g, "'")
      .toLowerCase()
      .replace(/[^a-z0-9&]+/g, " ")
      .trim()
  ] ?? store;

export const EBAY = /^ebay( - .+)?$/i;
export const AMAZON = /^amazon(\.com)?$/i;
const BOOKSHOP = /^bookshop(\.org)?( us)?$/i;
export const BOOKS_A_MILLION = /^books[- ]?a[- ]?million(\.com)?$/i;
export const BETTER_WORLD_BOOKS = /^better ?world ?books(\.com)?$/i;

// (Amazon's and eBay's own listings take our tags: ourTags)
const OUR_SEARCH_PAYS = [BOOKS_A_MILLION, BETTER_WORLD_BOOKS, BOOKSHOP];

const bamSearchUrl = (isbn13: string) =>
  bamAffiliateUrl(`https://www.booksamillion.com/search?query=${isbn13}`);

// with a row straight from eBay or Amazon, the same store's Google
// Shopping rows only repeat it with a worse link, so they go
export function preferDirectRows<T extends Pick<Offer, "store" | "url">>(
  offers: T[],
): T[] {
  const direct = [EBAY, AMAZON, BOOKS_A_MILLION].filter((store) =>
    offers.some((o) => store.test(o.store) && o.url && !isGoogleLink(o.url)),
  );
  return offers.filter(
    (o) => !isGoogleLink(o.url) || !direct.some((store) => store.test(o.store)),
  );
}

// Google Shopping rows link to a Google page, and the click from there to
// the store carries none of our affiliate tracking. People are sent straight
// to the store instead, never through Google (owner's call, 2026-12-04): its
// own search for this ISBN, through our affiliate link where we have one. An
// ebook has its own ISBN, so the print one would open the wrong book: it
// gets no link. Real store links keep their own, with our tags
export function affiliateOfferUrl(
  offer: Pick<Offer, "store" | "url" | "format" | "condition">,
  isbn13: string,
): string | null {
  const { store, url } = offer;
  // a store we earn from but can't tag a listing of: its search, through
  // our link, rather than the listing untagged. A link already ours (from
  // the store's own feed) is kept, and so is the listing when the search
  // wouldn't pay either
  if (
    offer.format === "print" &&
    !isAffiliateUrl(url) &&
    OUR_SEARCH_PAYS.some((p) => p.test(storeName(store).trim()))
  ) {
    const search = storeSearchUrl(store, isbn13);
    if (isAffiliateUrl(search) || !url || isGoogleLink(url)) return search;
  }
  // its own link to the store; no link at all is like Google's page
  if (url && !isGoogleLink(url)) return ourTags(url);
  if (offer.format !== "print") return null;
  return storeSearchUrl(store, isbn13);
}

// A store's own search for this ISBN, for a Google Shopping row: people go
// straight to the store, never through Google's page (owner's call,
// 2026-12-04). Only stores whose search finds a book by its ISBN; for any
// other store there's no link, and Google Shopping rows from it aren't kept
// (providers/serpapi.ts)
export const STORE_SEARCHES: [RegExp, (isbn13: string) => string][] = [
  // a seller on Amazon too ("Amazon.com - Seller"): its ISBN page lists them
  [/^amazon(\.com)?( - .+)?$/i, amazonUrl],
  [EBAY, (isbn13) => ebayUrl(isbn13, "shopping")],
  [BOOKS_A_MILLION, bamSearchUrl],
  [BETTER_WORLD_BOOKS, (isbn13) => bwbSearchUrl(isbn13)],
  [BOOKSHOP, bookshopUrl],
  [
    /^barnes (&|and) noble(\.com)?$/i,
    (isbn13) => `https://www.barnesandnoble.com/s/${isbn13}`,
  ],
  [
    /^walmart(\.com)?$/i,
    (isbn13) => `https://www.walmart.com/search?q=${isbn13}`,
  ],
  [
    /^target(\.com)?$/i,
    (isbn13) => `https://www.target.com/s?searchTerm=${isbn13}`,
  ],
  [
    /^thriftbooks(\.com)?$/i,
    (isbn13) => `https://www.thriftbooks.com/browse/?b.search=${isbn13}`,
  ],
  [
    /^abebooks(\.com)?$/i,
    (isbn13) => `https://www.abebooks.com/servlet/SearchResults?isbn=${isbn13}`,
  ],
  [
    /^alibris(\.com)?$/i,
    (isbn13) => `https://www.alibris.com/booksearch?keyword=${isbn13}`,
  ],
  [
    /^powell[’']?s( books)?(\.com)?$/i,
    (isbn13) => `https://www.powells.com/searchresults?keyword=${isbn13}`,
  ],
];
export const storeSearchUrl = (store: string, isbn13: string) => {
  const name = storeName(store).trim();
  const found = STORE_SEARCHES.find(([pattern]) => pattern.test(name));
  return found ? found[1](isbn13) : null;
};
// a store we know and can send people straight to: Amazon, Bookshop.org and
// our other affiliates, and the big bookstores
// (Walmart only once it's shown: stores/affiliates.ts notShownYet)
export const isKnownShop = (store: string) =>
  !notShownYet(store) && storeSearchUrl(store, "9780000000000") !== null;
// a Google Shopping row people can be sent straight to the store from: its
// own link to the store, or a print copy at a store whose own search we
// link to (the US stores here; Canada's in canada/canadaLinks.ts). A row
// with no link at all can't be sent anywhere
export const linksToStore = (
  offer: Pick<Offer, "store" | "url" | "format">,
  isKnown: (store: string) => boolean = isKnownShop,
) =>
  (offer.url !== null && !isGoogleLink(offer.url)) ||
  (offer.format === "print" && isKnown(offer.store));

// the store's own link when Google Shopping gives one (it often gives only
// its own page)
export const directStoreLink = (link: string | undefined) => {
  if (!link) return null;
  try {
    // a web page only: never a javascript: or data: link in an href
    if (!/^https?:$/.test(new URL(link).protocol)) return null;
  } catch {
    return null;
  }
  return isGoogleLink(link) ? null : link;
};

// Print copies from stores people know (Amazon, Bookshop.org, our other
// affiliates, the big bookstores; Canada's own) come first: with any of
// them among the copies kept, other shops' print copies of the same kind
// aren't shown, new against new, used and resold against used, so a known
// store's used copy never pushes out the only new one. Only when none has
// it (a rare or older volume) are they, linked straight to their own
// listing (owner's call, 2026-12-04). Ebooks are left as they are
// a copy just found that a reader could buy now: in stock, and what they'd
// pay known (an eBay copy with its shipping unknown isn't)
export const buyableNow = (o: Offer) => o.inStock && deliveredCents(o) !== null;

export const knownShopsFirst = <
  T extends Pick<
    Offer,
    "store" | "format" | "condition" | "priceCents" | "currency"
  >,
>(
  offers: T[],
  isKnown: (store: string) => boolean = isKnownShop,
  // which known copies count: one a reader can't buy (out of stock, too old
  // to show) never pushes another shop out
  counts: (offer: T) => boolean = () => true,
) => {
  const kind = (o: T) => (o.condition === "new" ? "new" : "used");
  // a big bookstore we have no search for (Kinokuniya, Crunchyroll Store)
  // counts too: its own listing is as real as theirs
  const trusted = (store: string) => isKnown(store) || isRetailer(store);
  const known = new Set(
    offers
      .filter(
        (o) =>
          o.format === "print" &&
          trusted(o.store) &&
          counts(o) &&
          // (a reseller's dear copy hides nobody's cheaper one)
          !isDearResale(o),
      )
      .map(kind),
  );
  return offers.filter(
    (o) => o.format !== "print" || trusted(o.store) || !known.has(kind(o)),
  );
};

// Better World Books' own search for an ISBN, through our Impact link when
// there is one
const bwbSearchUrl = (isbn13: string) =>
  bwbAffiliateUrl(
    `https://www.betterworldbooks.com/search/results?${new URLSearchParams({ q: isbn13 })}`,
  );

// the site itself or one of its subdomains, never a lookalike like notebay.com
const isSite = (host: string, site: string) =>
  host === site || host.endsWith(`.${site}`);

const parse = (url: string) => {
  try {
    return new URL(url);
  } catch {
    return null;
  }
};

// a store link with someone else's affiliate tag on it, from a search result
// or saved before our tag changed, gets ours instead, or none if we have none
export function ourTags(url: string | null): string | null {
  const link = url && parse(url);
  if (!link) return url;
  const host = link.hostname;
  // (a listing with no tag at all gets ours too)
  if (
    isSite(host, "amazon.com") &&
    (link.searchParams.has("tag") || amazonTag())
  ) {
    const tag = amazonTag();
    if (link.searchParams.get("tag") === tag) return url;
    if (tag) link.searchParams.set("tag", tag);
    else link.searchParams.delete("tag");
    return link.toString();
  }
  // a listing saved before the campaign ID was set (or without one) gets it
  // when shown, so no click goes untracked while it waits for a new check
  if (
    isSite(host, "ebay.com") &&
    !link.searchParams.has("campid") &&
    ebayCampaignId() &&
    link.pathname.startsWith("/itm/")
  )
    return ebayAffiliateUrl(url, "listing");
  if (isSite(host, "ebay.com") && link.searchParams.has("campid")) {
    if (link.searchParams.get("campid") === ebayCampaignId()) return url;
    if (ebayCampaignId()) return ebayAffiliateUrl(url);
    for (const p of [
      "campid",
      "mkcid",
      "mkrid",
      "siteid",
      "customid",
      "toolid",
      "mkevt",
    ])
      link.searchParams.delete(p);
    return link.toString();
  }
  return url;
}

// whether a link earns us anything, so the page can mark it rel="sponsored":
// our own tag on the store's own site
export function isAffiliateUrl(url: string | null): boolean {
  const link = url && parse(url);
  if (!link) return false;
  const host = link.hostname;
  if (isSite(host, "ebay.com"))
    return (
      Boolean(ebayCampaignId()) &&
      link.searchParams.get("campid") === ebayCampaignId()
    );
  if (isSite(host, "amazon.com"))
    return Boolean(amazonTag()) && link.searchParams.get("tag") === amazonTag();
  if (isSite(host, "amazon.ca"))
    return (
      Boolean(amazonCaTag()) && link.searchParams.get("tag") === amazonCaTag()
    );
  if (isSite(host, "ebay.ca"))
    return (
      Boolean(ebayCampaignId()) &&
      link.searchParams.get("campid") === ebayCampaignId()
    );
  if (isSite(host, "bookshop.org")) return link.pathname.startsWith("/a/");
  if (isSite(host, "walmart.com")) return walmartAffiliate();
  // an Impact link for Better World Books that pays our account: our own
  // tracking link, or one from Impact's feed (providers/betterWorldBooks.ts),
  // which carries the same account with another ad's number
  if (isOurImpactLink(link)) return true;
  // a CJ click link carries the website ID it pays
  if (CJ_CLICK_HOSTS.some((site) => isSite(host, site))) {
    const pid = cjWebsiteId();
    return Boolean(pid) && link.pathname.includes(pid!);
  }
  return false;
}

// "/c/<account>/<ad>/<campaign>": whose link it is comes first
const impactAccountOf = (link: URL) => /^\/c\/(\d+)\//.exec(link.pathname)?.[1];

function isOurImpactLink(link: URL) {
  const ours = betterWorldBooksLink();
  if (ours) {
    const mine = parse(ours);
    return Boolean(
      mine &&
      link.hostname === mine.hostname &&
      impactAccountOf(link) !== undefined &&
      impactAccountOf(link) === impactAccountOf(mine),
    );
  }
  // no link setting to compare with: a link the feed gave us, fetched with
  // our own account's keys, is ours
  return (
    impactKeysSet() &&
    isSite(link.hostname, "betterworldbooks.pxf.io") &&
    impactAccountOf(link) !== undefined
  );
}

// searches for a series' box sets at the stores that sell them, with our
// affiliate tags where we have them: collectors buy whole runs in sets
export const boxSetLinks = (series: string): StoreLink[] => {
  const query = `${series} manga box set`;
  const amazon = new URLSearchParams({ k: query });
  if (amazonTag()) amazon.set("tag", amazonTag()!);
  return [
    {
      store: "Amazon",
      url: `https://www.amazon.com/s?${amazon}`,
      affiliate: Boolean(amazonTag()),
    },
    {
      store: "eBay",
      url: ebayAffiliateUrl(
        `https://www.ebay.com/sch/i.html?${new URLSearchParams({ _nkw: query })}`,
        "box-sets",
      ),
      affiliate: Boolean(ebayCampaignId()),
    },
    {
      store: "Books-A-Million",
      url: bamAffiliateUrl(
        `https://www.booksamillion.com/search?${new URLSearchParams({ query })}`,
      ),
      affiliate: Boolean(cjWebsiteId()),
    },
    {
      store: "Barnes & Noble",
      // their /s/ address only takes an ISBN now (words answer 404)
      url: `https://www.barnesandnoble.com/search?${new URLSearchParams({ q: query })}`,
      affiliate: false,
    },
  ];
};

export const storeLinks = (isbn13: string): StoreLink[] =>
  everyStoreLink(isbn13).filter((link) => !notShownYet(link.store));
const everyStoreLink = (isbn13: string): StoreLink[] => [
  { store: "Amazon", url: amazonUrl(isbn13), affiliate: Boolean(amazonTag()) },
  {
    store: "Barnes & Noble",
    url: `https://www.barnesandnoble.com/s/${isbn13}`,
    affiliate: false,
  },
  {
    store: "Bookshop.org",
    url: bookshopUrl(isbn13),
    affiliate: Boolean(bookshopId()),
  },
  {
    store: "Walmart",
    url: `https://www.walmart.com/search?q=${isbn13}`,
    affiliate: walmartAffiliate(),
  },
  { store: "eBay", url: ebayUrl(isbn13), affiliate: Boolean(ebayCampaignId()) },
  {
    store: "Books-A-Million",
    url: bamSearchUrl(isbn13),
    affiliate: Boolean(cjWebsiteId()),
  },
  // new and used copies: often the cheapest way to an older volume
  {
    store: "Better World Books",
    url: bwbSearchUrl(isbn13),
    affiliate: Boolean(betterWorldBooksLink()),
  },
];
