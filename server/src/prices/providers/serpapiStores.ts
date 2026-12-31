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

// the ISBN-13 of an ISBN-10. null: not one (a Kindle's "B0..." code)
export function isbn13Of(isbn10: string) {
  if (!/^\d{9}[\dX]$/.test(isbn10)) return null;
  const body = `978${isbn10.slice(0, 9)}`;
  const sum = [...body].reduce((n, d, i) => n + Number(d) * (i % 2 ? 3 : 1), 0);
  const isbn13 = `${body}${(10 - (sum % 10)) % 10}`;
  return isbn10Of(isbn13) === isbn10 ? isbn13 : null;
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

// What the row's own price buys. A book with no printed copy on sale shows
// its Kindle price in the same place, or an audiobook's. null: it doesn't say
const formatPriced = ({ extracted_price, purchase_options }: AmazonResult) => {
  const at = (purchase_options ?? []).filter(
    (o) => o.extracted_primary_price === extracted_price,
  );
  if (!at.length) return null;
  if (at.some(isPrint)) return "print";
  return at.some(isKindle) ? "ebook" : "other";
};

// Only what we read, and only where it's what it should be: one odd row
// mustn't lose every Amazon price the search paid for
const readable = (results: AmazonResult[]): AmazonResult[] =>
  results
    .filter((item) => item && typeof item === "object")
    .map((item) => ({
      ...item,
      title: typeof item.title === "string" ? item.title : "",
      purchase_options: (Array.isArray(item.purchase_options)
        ? item.purchase_options
        : []
      )
        .filter((o) => o && typeof o === "object")
        .map((o) => ({
          ...o,
          type: typeof o.type === "string" ? o.type : "",
          extracted_primary_price:
            typeof o.extracted_primary_price === "number"
              ? o.extracted_primary_price
              : undefined,
          more_buying_choices_link:
            typeof o.more_buying_choices_link === "string"
              ? o.more_buying_choices_link
              : undefined,
        })),
    }));

// The printed copy of a row that is this book's own, when the row's price is
// something else's: the one with the row's code. With no code given, only a
// row with one printed format, and not a hardcover, which can be another
// edition's (Vagabond's VIZBIG 3, sold out, still lists Definitive 3)
const printedCopy = (item: AmazonResult) => {
  const printed = (item.purchase_options ?? []).filter(isPrint);
  const own = printed.find((o) => optionAsin(o) === item.asin);
  if (own) return own.extracted_primary_price;
  const [only] = printed;
  return printed.length === 1 &&
    !only!.more_buying_choices_link &&
    /paperback$/i.test(only!.type!)
    ? only!.extracted_primary_price
    : undefined;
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

const amazonOffer = (
  asin: string,
  format: "print" | "ebook",
  price: number,
): Offer | null => {
  const priceCents = toCents(price);
  if (!plausiblePrice(priceCents)) return null;
  return {
    store: "Amazon",
    format,
    condition: "new",
    priceCents,
    currency: "USD",
    inStock: true,
    url: amazonUrl(asin),
  };
};

// The printed copies in the answer that are other books, by their own ISBN:
// the VIZBIG paperback's row has the Definitive hardcover's price beside it.
// Only where Amazon gives the copy's own code, never by its title
export function otherAmazonBooks(results: AmazonResult[], isbn13: string) {
  const rows = readable(results);
  const options = printOptions(rows);
  const copies = [
    ...options.map(({ asin, price }) => ({ asin, price })),
    // the row's own book, when what it shows is a printed copy's price and
    // no other code claims that price
    ...rows
      .filter(
        (item) =>
          formatPriced(item) === "print" &&
          options.every(
            (o) =>
              o.item !== item ||
              o.price !== item.extracted_price ||
              !o.asin ||
              o.asin === item.asin,
          ),
      )
      .map((item) => ({ asin: item.asin, price: item.extracted_price })),
  ];
  const others = new Map<string, Offer[]>();
  for (const { asin, price } of copies) {
    const other = asin && isbn13Of(asin);
    if (!other || other === isbn13 || !price) continue;
    const offer = amazonOffer(asin, "print", price);
    if (offer)
      others.set(other, cheapestOfEach([...(others.get(other) ?? []), offer]));
  }
  return others;
}

// Whether the search knows the book at all: its own code somewhere in the
// answer, or a listing of the same volume (often its Kindle edition, when no
// printed copy is on sale). When it does and gives no price, there's none
export function amazonKnows(
  results: AmazonResult[],
  isbn13: string,
  title: string,
  held?: Held | null,
  whole?: Whole | null,
) {
  const isbn10 = isbn10Of(isbn13);
  return readable(results).some(
    (item) =>
      item.asin === isbn10 ||
      item.purchase_options!.some((o) => optionAsin(o) === isbn10) ||
      listingMatches(item.title ?? "", title, held, whole),
  );
}

type AmazonBuy = {
  // "Used: Very Good"; nothing for a new copy
  caption?: string;
  extracted_price?: number;
  stock?: string;
};
export type AmazonProduct = {
  error?: string;
  product_results?: { asin?: string };
  // the one offer it has, or a new and a used one
  purchase_options?: { buy_new?: AmazonBuy; single_offer?: AmazonBuy };
};

// A book's own Amazon page: its new printed copy, if there's one to buy. The
// price at the top can be a used copy's (Vagabond 34: $72.87, "Used: Very
// Good"), so it's read from the offer that says which it is
export function amazonPageOffers(page: AmazonProduct, isbn10: string): Offer[] {
  if (page.product_results?.asin !== isbn10) return [];
  const buy =
    page.purchase_options?.buy_new ?? page.purchase_options?.single_offer;
  const price = buy?.extracted_price;
  if (!buy || typeof price !== "number") return [];
  if (/used|collectible|renewed|refurbished/i.test(String(buy.caption ?? "")))
    return [];
  if (/unavailable|out of stock/i.test(String(buy.stock ?? ""))) return [];
  const offer = amazonOffer(isbn10, "print", price);
  return offer ? [offer] : [];
}

export function amazonOffers(
  results: AmazonResult[],
  isbn13: string,
  title: string,
  held?: Held | null,
  whole?: Whole | null,
): Offer[] {
  const isbn10 = isbn10Of(isbn13);
  // found by the book's own code, and by its title
  const sure: Offer[] = [];
  const titled: Offer[] = [];
  const add = (
    offers: Offer[],
    asin: string,
    format: "print" | "ebook",
    price: number,
  ) => {
    const offer = amazonOffer(asin, format, price);
    if (offer) offers.push(offer);
  };
  const rows = readable(results);
  for (const item of rows) {
    const { asin, extracted_price: price } = item;
    if (!asin) continue;
    const name = item.title ?? "";
    const exact = asin === isbn10;
    const says = formatPriced(item);
    // (a row known by its whole title has to say what its price buys)
    const byTitle =
      isbn10 === null && isTitledAs(name, title) && (says !== null || !price);
    if (!exact && !byTitle && !listingMatches(name, title, held, whole))
      continue;
    const offers = exact ? sure : titled;
    if (price && says !== "other") {
      const ebook =
        says === "ebook" ||
        /kindle|-ebook\b/i.test(`${name} ${item.link_clean ?? ""}`);
      add(offers, asin, ebook ? "ebook" : "print", price);
    }
    // the Kindle's price, or none, shown where the printed copy's would be
    if ((exact || byTitle) && says !== "print") {
      const printed = printedCopy(item);
      if (printed) add(offers, asin, "print", printed);
    }
  }
  if (isbn10) {
    const options = printOptions(rows);
    const coded = options.filter((o) => o.asin === isbn10);
    for (const o of coded) add(sure, isbn10, "print", o.price);
    // (its own listing answers for itself, on sale or not)
    if (!coded.length && !rows.some((item) => item.asin === isbn10)) {
      const price = twinHardcover(options, title);
      if (price !== null) add(sure, isbn10, "print", price);
    }
  }
  // the book's own printed copy known, another found by title is a guess
  const known = sure.some((o) => o.format === "print");
  const offers = [
    ...sure,
    ...titled.filter((o) => !known || o.format !== "print"),
  ];
  return cheapestOfEach(offers);
}

export const amazonSearch: Provider = {
  id: "serpapi-amazon",
  store: "Amazon",
  enabled: () => serpApiEnabled() && !keepa.enabled(),

  async fetchOffers(isbn13, signal, book, noteOther) {
    const data = await searchSerpApi<{
      error?: string;
      organic_results?: AmazonResult[];
    }>({ engine: "amazon", k: isbn13 }, signal);
    const results = data.organic_results ?? [];
    for (const [other, copies] of otherAmazonBooks(results, isbn13))
      noteOther?.(other, copies);
    const asked = [isbn13, book.title, book.held, book.whole] as const;
    const offers = amazonOffers(results, ...asked);
    // Amazon's search doesn't find some books it sells, by either ISBN
    // (Jagaaan 1 and 2): then, and only then, a second search opens the
    // book's own page. Never for one it knows and has no copy of
    const isbn10 = isbn10Of(isbn13);
    if (offers.length || !isbn10 || amazonKnows(results, ...asked))
      return offers;
    const page = await searchSerpApi<AmazonProduct>(
      { engine: "amazon_product", asin: isbn10 },
      signal,
    ).catch((e: unknown) => {
      // the first search is paid for by now: a plain error, so both wait a
      // day (volumeService.ts noteFailure), not an hour for a slow answer or
      // the very next visit when searches ran out. The last price stays
      throw new Error("Amazon's page for the book didn't answer", { cause: e });
    });
    return amazonPageOffers(page, isbn10);
  },
};
