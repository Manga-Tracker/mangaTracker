// Which "new" copies we believe. Anyone can list on Google Shopping, and a
// few sellers post a new copy at a price no real store could match (a
// cosmetics shop "sold" Dandadan Vol. 8 new for $4). Those listings are
// dropped: they'd otherwise take the "Lowest price" stamp, the headline
// price and the price history.
//
// Big stores are always believed. Everyone else (plenty of real comic
// shops and indie bookstores among them) is believed unless the price is
// far below a yardstick: what the big stores charge in the same check;
// failing that, this volume's usual new price so far; failing both, a floor
// no new English volume goes under.
//
// Overpriced ones go too: a fashion site "sold" One Piece Vol. 1 new for $42, and
// that became the headline on a $10 book. An unknown seller's new copy goes if it's
// far above the big stores, or failing that, the other copies in the same check. With
// nothing to compare it to, only a price over a normal volume's range goes.
import type { Offer } from "../types.js";
import { deliveredCents } from "../shipping.js";

// a store name reduced to lowercase words: "Books-A-Million" -> "books a million"
const key = (store: string) =>
  store
    .toLowerCase()
    .replace(/\.(com|org|net|co\.uk|ca)\b/g, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9&]+/g, " ")
    .trim();

const RETAILERS = new Set([
  "amazon",
  "barnes & noble",
  "barnes and noble",
  "barnesandnoble",
  "walmart",
  "target",
  "books a million",
  "bookshop",
  "crunchyroll",
  "crunchyroll store",
  "right stuf",
  "right stuf anime",
  "kinokuniya",
  "kinokuniya usa",
  "books kinokuniya",
  "powells",
  "powells books",
  "indigo",
  "hudson booksellers",
  "gamestop",
  "costco",
  "sams club",
  "midtown comics",
  "things from another world",
  "forbidden planet",
  "blackwells",
  "wordery",
  "viz",
  "viz media",
  "simon & schuster",
  "simon and schuster",
  "penguin random house",
  "kodansha",
]);

// any single volume, deluxe editions included, sits inside this. It catches
// bad listings even when there are too few to compare with each other
// (in Canadian dollars, the same range scaled: see CAD_SCALE)
export const plausiblePrice = (cents: number, scale = 1) =>
  cents >= 200 * scale && cents <= 7500 * scale;

// Canadian prices run higher than US ones (the dollar, shipping, smaller
// stores), so every rule here written in dollars is 1.4 times as much for a
// Canadian price: CA$105 is the top of the plausible range, not CA$75. The
// rules written as shares (60% of the big stores, 2.2 times) need nothing
export const CAD_SCALE = 1.4;
// the scale for prices in a currency: offers carry theirs
export const priceScale = (offers: Pick<Offer, "currency">[]) =>
  offers.some((o) => o.currency === "CAD") ? CAD_SCALE : 1;

// resale sites where listings are mostly used copies from individual sellers
const RESALE =
  /\b(ebay|poshmark|mercari|etsy|tiktok|abebooks|thriftbooks|depop|facebook|offerup|alibris|biblio|whatnot|world of books|wob|half price books|better world books)\b/i;
export const isResaleSite = (store: string) => RESALE.test(store);

// sellers whose listings aren't an English printed volume at all
const NOT_A_BOOK = /\baudiobooks?\b|\bcdjapan\b/i;
export const isNotABook = (store: string) => NOT_A_BOOK.test(store);

// third-party sellers on a big store: "Walmart - Some Seller"
const SELLER_SUFFIX = /\s[-–—|]\s/;

export const isRetailer = (store: string) =>
  !SELLER_SUFFIX.test(store) && RETAILERS.has(key(store));

// an unknown seller's new copy below this share of the yardstick isn't
// believed
const MIN_SHARE = 0.6;
// eBay's prices are the book's own, without the shipping its sellers often
// make their money on, so a new copy there can go far lower (owner's call,
// 2026-11-25)
const EBAY_MIN_SHARE = 0.25;
const minShareOf = (store: string) =>
  /^ebay(\.ca)?$/i.test(store) ? EBAY_MIN_SHARE : MIN_SHARE;
// the yardstick with no big store and no history: English volumes list at
// $9.99 and up, and real discounts stop well above this
const MIN_UNKNOWN_CENTS = 600;

// how far above the yardstick an unknown seller's new copy can go. Deluxe editions
// survive this, since every other copy of one costs about the same
const MAX_TIMES = 2.2;
// the other copies needed before they can stand in for a big store's price
const MIN_TO_COMPARE = 2;
// with no big store to go by, a new copy over this has to be vouched for by the others
const MAX_NORMAL_CENTS = 3500;

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

const isNewPrint = (o: Offer) => o.condition === "new" && o.format === "print";

// A reseller's copy above any new copy's ceiling: eBay's, listed new, found
// by the book's own ISBN (providers/ebay.ts). It's a price for a book no
// one sells new any more, and nothing more: it never stands for "a copy is
// found" (Google Shopping is still asked, volumeService.ts) and never
// pushes another shop's copy out (storeLinks.ts knownShopsFirst)
export const isDearResale = (
  o: Pick<Offer, "condition" | "format" | "priceCents" | "currency">,
  scale = priceScale([o]),
) =>
  o.condition === "marketplace" &&
  o.format === "print" &&
  o.priceCents > 7500 * scale;

// for one check's offers: whether a given offer is a new copy we don't believe, for
// being too cheap or too dear. `usualCents` is the volume's median new price from
// earlier checks. It's only used against low prices: a $42 listing's own history
// would otherwise vouch for it
export function unlikelyNewTest(offers: Offer[], usualCents?: number | null) {
  // the dollar amounts below, in the offers' own currency
  const scale = priceScale(offers);
  const bigStore = offers
    .filter((o) => isNewPrint(o) && isRetailer(o.store))
    .map((o) => o.priceCents);
  // the price a new copy is judged against, and the lowest it may go
  const yardstick = bigStore.length ? Math.min(...bigStore) : usualCents;
  const floor = (o: Offer) =>
    yardstick ? yardstick * minShareOf(o.store) : MIN_UNKNOWN_CENTS * scale;
  // a reseller's copy above any new copy's ceiling (eBay's, found by the
  // book's ISBN: providers/ebay.ts)
  const dearResale = (o: Offer) => isDearResale(o, scale);
  const tooDear = (o: Offer) => {
    if (bigStore.length)
      return o.priceCents > Math.min(...bigStore) * MAX_TIMES;
    // a normal volume's price is fine, however cheap the used copies are
    if (o.priceCents <= MAX_NORMAL_CENTS * scale) return false;
    // (a reseller's dear copy vouches for nobody's price)
    const others = offers
      .filter(
        (other) =>
          other !== o && other.format === "print" && !dearResale(other),
      )
      .map((other) => other.priceCents);
    return (
      others.length < MIN_TO_COMPARE ||
      o.priceCents > median(others) * MAX_TIMES
    );
  };
  const unlikelyNew = (o: Offer) =>
    isNewPrint(o) &&
    !isRetailer(o.store) &&
    (o.priceCents < floor(o) || tooDear(o));
  // that dear copy is news only for a book no one sells new any more:
  // beside a new copy at a normal price, one we believe, it's only noise
  const soldNew = offers.some(
    (o) =>
      isNewPrint(o) &&
      o.inStock &&
      plausiblePrice(o.priceCents, scale) &&
      !unlikelyNew(o),
  );
  return (o: Offer) => (dearResale(o) && soldNew) || unlikelyNew(o);
}

// the lowest new print copy in one check that we believe
export function lowestBelievableNew<T extends Offer>(
  offers: T[],
  usualCents?: number | null,
) {
  // what a reader pays: eBay's shipping counted, and an eBay copy whose
  // shipping isn't known left out (prices/shipping.ts)
  const prices = dropUnlikelyNew(offers, usualCents)
    .filter(isNewPrint)
    .map(deliveredCents)
    .filter((cents) => cents !== null);
  return prices.length ? Math.min(...prices) : null;
}

// one check's offers without the new copies we don't believe
export function dropUnlikelyNew<T extends Offer>(
  offers: T[],
  usualCents?: number | null,
): T[] {
  const unlikely = unlikelyNewTest(offers, usualCents);
  return offers.filter((o) => !unlikely(o));
}
