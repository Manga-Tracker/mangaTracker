// eBay's shipping, as the server counts it (server prices/shipping.ts): a
// price is the book's own, and eBay's shipping comes beside it. What a
// reader pays is the two together. Other stores' shipping depends on the
// whole basket, so their price is taken as it is.
//
//   0      free shipping
//   cents  the shipping eBay gives for the listing
//   null   worked out at checkout, or never said: compared by its own price
//          on the volume page, left out of deals, alerts and totals
// (Pure: the app's src/core copies it)

type Priced = {
  store: string;
  priceCents: number;
  shippingCents?: number | null;
};

// eBay itself, eBay.ca, and a seller there ("eBay - pele-onfyah")
export const isEbayStore = (store: string) => /^ebay\b/i.test(store.trim());

// what a reader pays, or null when eBay's shipping isn't known
export function paidCents(offer: Priced): number | null {
  if (!isEbayStore(offer.store)) return offer.priceCents;
  if (offer.shippingCents == null) return null;
  return offer.priceCents + offer.shippingCents;
}

// its real cost is known: it can be a deal, an alert or a total
export const costKnown = (offer: Priced) => paidCents(offer) !== null;

// what a store row is compared by (stamps, the headline): what a reader
// pays, or for an eBay copy whose shipping isn't known, its own price, the
// one the row shows (the server sorts the list the same way)
export const paidOrOwn = (offer: Priced) =>
  paidCents(offer) ?? offer.priceCents;

// the line beside an eBay price: "Free shipping", "+ $4.50 shipping", or
// "+ shipping" when the amount isn't known. None at other stores
export function shippingNote(
  offer: Pick<Priced, "store" | "shippingCents">,
  formatPrice: (cents: number) => string,
): string | null {
  if (!isEbayStore(offer.store)) return null;
  // not known: eBay works it out at checkout
  if (offer.shippingCents == null) return "+ shipping";
  if (offer.shippingCents === 0) return "Free shipping";
  return `+ ${formatPrice(offer.shippingCents)} shipping`;
}

// after a paid total ("$11.50 at eBay"): " with shipping" when eBay's
// shipping is in it, so it isn't taken for the listing's own price
export const withShipping = (offer: { shippingCents?: number | null }) =>
  offer.shippingCents ? " with shipping" : "";
