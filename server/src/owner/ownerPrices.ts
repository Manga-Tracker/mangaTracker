// The owner's word on prices (owner area, Prices), laid over what the price
// checks find, in the one place every page reads prices from
// (models/priceBooks.ts currentRows), so every page agrees:
//   a price the owner adds (owner_prices): shown like any store's, until
//     its end, from source "owner"
//   a store's price the owner hid for a volume (owner_price_hides)
//   a volume kept off the deals page and rows (owner_deal_hides)
// The checks never write these tables, so a check can't undo an edit.
// Kept in memory (prices are read many times a second), from the database
// at start, after each edit, and each minute: another copy of the server
// sees an edit within the minute
import { prisma } from "../config/prisma.js";
import { storeName } from "../prices/stores/storeLinks.js";
import type { Country } from "../models/priceTables.js";

type Row = {
  isbn13: string;
  source: string;
  store: string;
  format: string;
  condition: string;
  priceCents: number;
  currency: string;
  inStock: boolean;
  url: string | null;
  fetchedAt: Date;
  shippingCents?: number | null;
};

type Kept = {
  prices: Map<string, { row: Row; until: Date }[]>;
  hidden: Set<string>;
  deals: Set<string>;
};
let kept: Kept = { prices: new Map(), hidden: new Set(), deals: new Set() };

const where = (isbn13: string, country: string) =>
  `${country}:${isbn13.trim()}`;
// a store as pages name it, in one form for comparing
export const sameStore = (store: string) =>
  storeName(store).toLowerCase().trim();
const hiddenKey = (isbn13: string, country: string, store: string) =>
  `${where(isbn13, country)}:${sameStore(store)}`;

export async function loadOwnerPrices(now = new Date()) {
  const [prices, hides, deals] = await Promise.all([
    prisma.ownerPrice.findMany({ where: { until: { gt: now } } }),
    prisma.ownerPriceHide.findMany(),
    prisma.ownerDealHide.findMany({ select: { isbn13: true } }),
  ]);
  const byVolume = new Map<string, { row: Row; until: Date }[]>();
  for (const p of prices) {
    const key = where(p.isbn13, p.country);
    byVolume.set(key, [
      ...(byVolume.get(key) ?? []),
      {
        until: p.until,
        row: {
          isbn13: p.isbn13,
          source: "owner",
          store: p.store,
          format: "print",
          condition: p.condition,
          priceCents: p.priceCents,
          currency: p.country === "ca" ? "CAD" : "USD",
          inStock: true,
          url: p.url,
          // dated as it's read (withOwnerPrices)
          fetchedAt: p.createdAt,
          shippingCents: null,
        },
      },
    ]);
  }
  kept = {
    prices: byVolume,
    hidden: new Set(hides.map((h) => hiddenKey(h.isbn13, h.country, h.store))),
    deals: new Set(deals.map((d) => d.isbn13.trim())),
  };
}

let timer: NodeJS.Timeout | null = null;
export function startOwnerPrices() {
  if (timer) return;
  timer = setInterval(() => {
    loadOwnerPrices().catch((e: Error) =>
      console.error("owner prices:", e.message),
    );
  }, 60_000);
  timer.unref();
}

// the checks' rows for these volumes with the owner's word over them: the
// hidden stores gone, the owner's prices added (the ones still running)
export function withOwnerPrices<T extends Row>(
  rows: T[],
  isbns: string[],
  country: Country,
  now = new Date(),
): T[] {
  const shown = kept.hidden.size
    ? rows.filter(
        (r) => !kept.hidden.has(hiddenKey(r.isbn13, country, r.store)),
      )
    : rows;
  if (!kept.prices.size) return shown;
  // (one that ended since the last read isn't shown). Dated now while it
  // runs: never aged off the cards like an old check, and the newest copy
  // of its store, so it stands over that store's checked price until it
  // ends (priceBooks currentOf keeps the newest)
  const added = isbns.flatMap((isbn) =>
    (kept.prices.get(where(isbn, country)) ?? [])
      .filter((p) => p.until > now)
      .map((p) => ({ ...p.row, fetchedAt: now })),
  );
  return [...shown, ...(added as T[])];
}

// a volume the owner kept off the deals
export const dealHidden = (isbn13: string) => kept.deals.has(isbn13.trim());
