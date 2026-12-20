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

// as many as the server takes at once: a longer run is asked for in parts
const AT_ONCE = 200;

export type CopyKind = "new" | "used";

export async function getCopies(
  isbns: string[],
  kind: CopyKind = "new",
): Promise<Record<string, Copy>> {
  const asks = [];
  for (let i = 0; i < isbns.length; i += AT_ONCE)
    asks.push(
      getJson<Record<string, Copy>>(
        withCountry(
          `/api/prices/copies?${new URLSearchParams({
            isbns: isbns.slice(i, i + AT_ONCE).join(","),
            ...(kind === "used" && { used: "1" }),
          })}`,
        ),
      ),
    );
  return Object.assign({}, ...(await Promise.all(asks)));
}
