// Which tables a country's prices live in. US prices are in price_samples
// and price_source_checks; Canadian ones in their own pair, ca_price_samples
// and ca_price_source_checks, kept apart so nothing about US prices can be
// touched by them. Both pairs have the same columns, so every price read
// works on either: it takes the country and asks for its tables here.
// Part of the price queries (priceQueries.ts lists the parts).
import { Prisma } from "../../generated/prisma/client.js";
import { GOOGLE_PAGE, GOOGLE_STORE } from "../prices/stores/storeLinks.js";
import { RESALE_SHOWN_FOR_MS } from "./priceAge.js";
import { knownStorePatterns } from "../prices/canada/canadaLinks.js";

export type Country = "us" | "ca";

// table names can't be query parameters, so they're written in from this
// fixed pair only, never from anything a request sent
const TABLES = {
  us: {
    samples: Prisma.raw(`"price_samples"`),
    checks: Prisma.raw(`"price_source_checks"`),
  },
  ca: {
    samples: Prisma.raw(`"ca_price_samples"`),
    checks: Prisma.raw(`"ca_price_source_checks"`),
  },
} as const;

export const tablesOf = (country: Country) => TABLES[country];

// what a request asked for: Canada only when it says so
export const countryOf = (asked: unknown): Country =>
  asked === "ca" ? "ca" : "us";

// eBay prices saved before this had shipping added; from it on they're the
// book's own. A volume's usual price leaves the older ones out, or every new
// eBay price would look a few dollars under it (a deal, an alert) for no
// reason. Their history stays, and is still shown
export const EBAY_OWN_PRICES_SINCE = new Date("2026-11-25T22:50:00Z");
// what a reader pays for a saved price (prices/shipping.ts deliveredCents):
// the price, plus eBay's shipping; null for an eBay price whose shipping
// isn't known, so MIN and AVG pass over it. `table`: the samples' alias in
// a join ("ps"), or nothing
export const deliveredSql = (table = "") => {
  const col = (name: string) => Prisma.raw(table ? `${table}.${name}` : name);
  return Prisma.sql`(CASE WHEN ${col("store")} ~* '^ebay([^a-z]|$)'
    THEN ${col("price_cents")} + ${col("shipping_cents")}
    ELSE ${col("price_cents")} END)`;
};

// the saved prices that are shown: prices/canada/canadaLinks.ts isHiddenRow,
// in SQL, for the reads that count prices without going through currentOf
// (usual prices, "Hard to find new", the deals' averages)
export const shownSamples = (country: Country, table = "") => {
  const col = (name: string) => Prisma.raw(table ? `${table}.${name}` : name);
  const known = knownStorePatterns(country).map((p) => p.source);
  // every value COALESCEd: a NULL would make the whole test NULL, and the
  // row vanish. A cheap LIKE first, so the regexes run on Google rows only;
  // an empty link is no link (isHiddenRow's !url)
  const url = Prisma.sql`COALESCE(${col("url")}, '')`;
  return Prisma.sql`NOT (
    (((${url} ILIKE '%google%' OR ${url} ILIKE '%doubleclick%')
       AND ${url} ~* ${GOOGLE_PAGE}
       AND ${url} !~* ${GOOGLE_STORE})
      OR (COALESCE(${col("source")}, '') = 'shopping' AND ${url} = ''))
    AND NOT (COALESCE(${col("format")}, '') = 'print'
      AND btrim(COALESCE(${col("store")}, '')) ~* ANY(${known}::text[]))
  )`;
};

// a store the site knows by name (canadaLinks.ts), or asks itself: never a
// shop only Google Shopping turned up, nor a marketplace (an out-of-print
// volume's only Amazon price is a reseller's: Vagabond 4 at $69.59)
export const knownShopSql = (country: Country) => Prisma.sql`(
  COALESCE(store, '') !~* '(amazon|walmart)' AND (
  source IN ('books-a-million', 'better-world-books')
  OR btrim(COALESCE(store, '')) ~* ANY(${knownStorePatterns(country).map((p) => p.source)}::text[])))`;

// a resale site's single copy seen too long ago to still be there
// (priceAge.ts RESALE_SHOWN_FOR_MS): not shown as on sale. What a book went
// for (its history, its usual price) keeps it
export const goneSql = (now = Date.now()) => Prisma.sql`(
  COALESCE(ps.source, '') = 'shopping' AND ps.condition = 'marketplace'
  AND ps.fetched_at < ${new Date(now - RESALE_SHOWN_FOR_MS)})`;

export const withoutEbayShipping = Prisma.sql`
  NOT (store IN ('eBay', 'eBay.ca') AND fetched_at < ${EBAY_OWN_PRICES_SINCE})`;
