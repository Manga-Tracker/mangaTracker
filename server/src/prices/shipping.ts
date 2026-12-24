// eBay's shipping, and the price a reader really pays: the one rule every
// price that's compared goes by (deals, To buy alerts, the cheapest copy,
// "from $X"). A saved price stays the book's own; eBay's shipping is kept
// beside it (price_samples.shipping_cents). Other stores' shipping depends
// on the whole basket (Amazon's $35), so their price is taken as it is.
//
//   0      free shipping
//   cents  the shipping eBay gives for the listing
//   null   eBay works it out at checkout, or never said: the real cost is
//          unknown, so the listing is shown but never called the cheapest,
//          a deal or a drop

// eBay itself, eBay.ca, and a seller there as Google Shopping names one
// ("eBay - pele-onfyah")
export const isEbayStore = (store: string) => /^ebay\b/i.test(store.trim());

// what a reader pays, or null when eBay's shipping isn't known
export function deliveredCents(offer: {
  store: string;
  priceCents: number;
  shippingCents?: number | null;
}): number | null {
  if (!isEbayStore(offer.store)) return offer.priceCents;
  if (offer.shippingCents == null) return null;
  return offer.priceCents + offer.shippingCents;
}

// "Free shipping", "+$4.99 shipping", "+C $5.00 shipping", "$3.50 delivery",
// "Free delivery": SerpApi's eBay and Google Shopping results. Anything else
// (a range, "calculated", free only over an order size, nothing) is unknown
export function shippingFromText(text: string | null | undefined) {
  if (!text) return null;
  if (
    /\bfree (shipping|delivery)\b/i.test(text) &&
    !/\b(over|orders?)\b/i.test(text)
  )
    return 0;
  const cost =
    /^\s*\+?\s*(?:C\s*)?\$\s*(\d+(?:\.\d{1,2})?)\s+(?:shipping|delivery)\b/i.exec(
      text,
    );
  return cost ? Math.round(Number(cost[1]) * 100) : null;
}

// eBay's own API: the cheapest of a listing's shipping options that has a
// cost, in the listing's currency. A "calculated" one has a cost only when
// the search named a place to ship to (providers/ebay.ts MARKETS `near`);
// one without, or no options at all, is unknown
export type ShippingOption = {
  shippingCostType?: string;
  shippingCost?: { value?: string; currency?: string };
};
export function shippingFromOptions(
  options: ShippingOption[] | undefined,
  currency: string,
): number | null {
  const costs = (options ?? [])
    .filter(
      (o) =>
        // a number, in this currency (an empty value isn't free shipping)
        /^\d+(\.\d+)?$/.test(o?.shippingCost?.value?.trim() ?? "") &&
        o.shippingCost!.currency === currency,
    )
    .map((o) => ({
      calculated: o.shippingCostType === "CALCULATED",
      cents: Math.round(Number(o.shippingCost!.value) * 100),
    }))
    // free shipping is a fixed price: a calculated cost of nothing is one
    // eBay couldn't work out
    .filter((o) => !(o.calculated && o.cents === 0))
    .map((o) => o.cents);
  return costs.length ? Math.min(...costs) : null;
}
