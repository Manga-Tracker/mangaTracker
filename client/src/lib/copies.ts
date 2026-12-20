// The copy behind each volume's known price: where it is and the way to it
// (server GET /api/prices/copies). Saved prices only, never a lookup
import { getJson } from "./api";
import { withCountry } from "./country";

export type Copy = {
  // what a reader pays, eBay's shipping counted (lib/shipping.ts)
  cents: number;
  shippingCents?: number;
  store: string;
  inStock: boolean;
  url: string | null;
  affiliate: boolean;
};

// as many as the server takes at once
const AT_ONCE = 200;

export const getCopies = (isbns: string[], signal?: AbortSignal) =>
  getJson<Record<string, Copy>>(
    withCountry(
      `/api/prices/copies?${new URLSearchParams({
        isbns: isbns.slice(0, AT_ONCE).join(","),
      })}`,
    ),
    signal,
  );
