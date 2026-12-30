// The price on an edition book's card (a series' Editions tab, and the rest
// of its edition on the book's own page), and that page's headline. As a
// volume's: its cheapest new copy, and its cheapest used one. But an edition
// is checked far less often than the singles, so one with nothing from the
// last 30 days keeps the last prices its own page still shows (up to 90 days:
// models/priceAge.ts) until a check replaces them. A price from today always
// goes before an older one, however cheap that was. Database only
import priceQueries from "../models/priceQueries.js";
import { ON_ITS_OWN_PAGE_FOR_MS } from "../models/priceAge.js";
import type { Country } from "../models/priceTables.js";
import { deliveredCents } from "./shipping.js";

export type CardPrice = { cents: number; store: string; checkedAt: Date };
export type EditionPrice = { new: CardPrice | null; used: CardPrice | null };

// any volume's, from the last 30 days
export const volumePrices = (isbns: string[], country: Country) =>
  pricesOf(isbns, country);

async function pricesOf(isbns: string[], country: Country, forMs?: number) {
  const [offers, copies] = await Promise.all([
    priceQueries.getKnownOffers(isbns, country, false, forMs),
    priceQueries.getCheapestCopies(isbns, undefined, country, null, forMs),
  ]);
  const prices = new Map<string, EditionPrice>();
  for (const isbn of isbns) {
    const offer = offers.get(isbn);
    const used = copies.get(isbn)?.used ?? null;
    if (offer || used)
      prices.set(isbn, {
        new: offer
          ? {
              cents: deliveredCents(offer)!,
              store: offer.store,
              checkedAt: new Date(offer.fetchedAt),
            }
          : null,
        used,
      });
  }
  return prices;
}

export async function editionPrices(
  asked: string[],
  country: Country,
): Promise<Map<string, EditionPrice>> {
  const isbns = [...new Set(asked.map((isbn) => isbn.trim()))];
  if (!isbns.length) return new Map();
  const recent = await pricesOf(isbns, country);
  const without = isbns.filter((isbn) => !recent.has(isbn));
  if (!without.length) return recent;
  const older = await pricesOf(without, country, ON_ITS_OWN_PAGE_FOR_MS);
  return new Map([...older, ...recent]);
}
