// Live prices straight from one store, through SerpApi's store searches. Each
// row links to the exact listing, so unlike a Google Shopping row, a click on
// it carries our affiliate tracking. Every search here costs one SerpApi search.
// https://serpapi.com/ebay-search-api
// https://serpapi.com/amazon-search-api
import { amazonTag, ebayAffiliateUrl } from "../stores/affiliates.js";
import {
  JAPANESE_EDITION,
  fitsFoundByIsbn,
  isOmnibusTwin,
  isTitledAs,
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
  // every format Amazon files under this listing, each its own book
  purchase_options?: AmazonOption[];
};
type AmazonOption = {
  type?: string;
  extracted_primary_price?: number;
  // the page of its other sellers, which names the book by its own code
  more_buying_choices_link?: string;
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

const isKindle = (option: AmazonOption) => /kindle/i.test(option.type ?? "");
const isPrint = (option: AmazonOption) =>
  /^(paperback|hardcover|mass market paperback|library binding)$/i.test(
    option.type ?? "",
  );
const optionAsin = ({ more_buying_choices_link: link }: AmazonOption) =>
  link?.match(/\/(?:offer-listing|dp)\/([0-9A-Z]{10})(?![0-9A-Z])/)?.[1];

// The row's own price is the Kindle's: a book with no copy on sale shows its
// Kindle price in the same place
const pricedAsKindle = ({
  extracted_price,
  purchase_options,
}: AmazonResult) => {
  const at = (purchase_options ?? []).filter(
    (o) => o.extracted_primary_price === extracted_price,
  );
  return at.length > 0 && at.every(isKindle);
};

// every printed copy with a price, in any row
const printOptions = (results: AmazonResult[]) =>
  results.flatMap((item) =>
    (item.purchase_options ?? [])
      .filter((o) => isPrint(o) && o.extracted_primary_price)
      .map((option) => ({
        item,
        option,
        asin: optionAsin(option),
        price: option.extracted_primary_price!,
      })),
  );
type PrintOption = ReturnType<typeof printOptions>[number];

// Amazon files some books as one format of another book's listing, and a
// search by ISBN answers with that listing, under the other book's name and
// price: Vagabond Definitive 2 is the VIZBIG paperback's "Hardcover". Mostly
// the format's own code says whose it is. Where Amazon gives no code, only a
// deluxe book's hardcover beside its omnibus paperback counts
const twinHardcover = (options: PrintOption[], title: string) => {
  const found = options.filter(
    ({ item, option }) =>
      /^hardcover$/i.test(option.type!) &&
      !option.more_buying_choices_link &&
      isOmnibusTwin(item.title ?? "", title) &&
      options.some(
        (other) =>
          other.item === item &&
          /paperback$/i.test(other.option.type!) &&
          (other.asin === item.asin || other.price === item.extracted_price),
      ),
  );
  // (the same listing can come twice, as an ad and as a result)
  const prices = new Set(found.map(({ price }) => price));
  return prices.size === 1 ? found[0]!.price : null;
};

export function amazonOffers(
  results: AmazonResult[],
  isbn13: string,
  title: string,
  held?: Held | null,
  whole?: Whole | null,
): Offer[] {
  const offers: Offer[] = [];
  const isbn10 = isbn10Of(isbn13);
  const add = (asin: string, format: "print" | "ebook", price: number) => {
    const priceCents = toCents(price);
    if (!plausiblePrice(priceCents)) return;
    offers.push({
      store: "Amazon",
      format,
      condition: "new",
      priceCents,
      currency: "USD",
      inStock: true,
      url: amazonUrl(asin),
    });
  };
  const options = printOptions(results);
  for (const item of results) {
    const { asin, extracted_price: price } = item;
    if (!asin) continue;
    const name = item.title ?? "";
    const own = asin === isbn10 || (isbn10 === null && isTitledAs(name, title));
    if (!own && !listingMatches(name, title, held, whole)) continue;
    const kindle = pricedAsKindle(item);
    if (price) {
      const ebook =
        kindle || /kindle|-ebook\b/i.test(`${name} ${item.link_clean ?? ""}`);
      add(asin, ebook ? "ebook" : "print", price);
    }
    // the Kindle's price, or none, shown where the printed copy's would be
    if (own && (kindle || !price)) {
      const printed = options.filter(
        (o) => o.item === item && (o.asin ?? asin) === asin,
      );
      if (printed.length === 1) add(asin, "print", printed[0]!.price);
    }
  }
  if (isbn10) {
    for (const o of options)
      if (o.asin === isbn10) add(isbn10, "print", o.price);
    // (its own listing answers for itself, on sale or not)
    if (!results.some((item) => item.asin === isbn10)) {
      const price = twinHardcover(options, title);
      if (price !== null) add(isbn10, "print", price);
    }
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
