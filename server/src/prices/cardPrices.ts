// The price on a book's card, single volume or edition book alike: on its
// series' page, in "From the same series", as its own page's headline, and
// behind "See stores". Its cheapest new copy and its cheapest used one from
// the last 30 days; with neither, the last ones its own page still shows (up
// to 90 days old: models/priceAge.ts) until a check replaces them. A recent
// price always goes before an older one, however cheap that was. Each comes
// with its day, so a total counting an old one says "about". Database only
//
// The phone apps out now don't know a price can be that old (they'd call a
// total counting it exact), so a request from one gets the last 30 days only
import { AsyncLocalStorage } from "node:async_hooks";
import type { NextFunction, Request, Response } from "express";
import priceQueries from "../models/priceQueries.js";
import { ON_ITS_OWN_PAGE_FOR_MS } from "../models/priceAge.js";
import type { Country } from "../models/priceTables.js";
import { deliveredCents } from "./shipping.js";

const forAnApp = new AsyncLocalStorage<boolean>();
export function recentPricesForApps(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  forAnApp.run(/^(ios|android)$/i.test(req.get("x-app") ?? ""), next);
}

async function copiesWithin(isbns: string[], country: Country, forMs?: number) {
  const [offers, cheapest] = await Promise.all([
    priceQueries.getKnownOffers(isbns, country, false, forMs),
    priceQueries.getCheapestCopies(isbns, undefined, country, null, forMs),
  ]);
  return new Map(
    isbns.flatMap((isbn) => {
      const offer = offers.get(isbn) ?? null;
      const used = cheapest.get(isbn)?.used ?? null;
      return offer || used ? [[isbn, { new: offer, used }] as const] : [];
    }),
  );
}
export type CardCopies = Awaited<ReturnType<typeof copiesWithin>>;

const once = (isbns: string[]) => [...new Set(isbns.map((i) => i.trim()))];

// the copies behind those prices, by ISBN; none for a book with no price
export async function cardCopies(
  asked: string[],
  country: Country,
): Promise<CardCopies> {
  const isbns = once(asked);
  if (!isbns.length) return new Map();
  const recent = await copiesWithin(isbns, country);
  const without = isbns.filter((isbn) => !recent.has(isbn));
  if (!without.length || forAnApp.getStore()) return recent;
  const older = await copiesWithin(without, country, ON_ITS_OWN_PAGE_FOR_MS);
  return new Map([...older, ...recent]);
}

// the ones with nothing from the last 30 days, in the order given
export async function withoutRecentPrice(asked: string[], country: Country) {
  const isbns = once(asked);
  if (!isbns.length) return [];
  const recent = await copiesWithin(isbns, country);
  return isbns.filter((isbn) => !recent.has(isbn));
}

export type CardPrice = { cents: number; store: string; checkedAt: Date };
export type CardPrices = { new: CardPrice | null; used: CardPrice | null };

export async function cardPrices(
  isbns: string[],
  country: Country,
): Promise<Map<string, CardPrices>> {
  const prices = new Map<string, CardPrices>();
  for (const [isbn, copy] of await cardCopies(isbns, country))
    prices.set(isbn, {
      new: copy.new && {
        cents: deliveredCents(copy.new)!,
        store: copy.new.store,
        checkedAt: new Date(copy.new.fetchedAt),
      },
      used: copy.used && {
        cents: copy.used.cents,
        store: copy.used.store,
        checkedAt: copy.used.checkedAt,
      },
    });
  return prices;
}
