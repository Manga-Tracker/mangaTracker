// The copy behind each volume's known price: where it is and the way to it
// (server GET /api/prices/copies). Saved prices only; checkCopies has the free
// stores asked about the few that need it
import { getJson } from "./api";
import { humanQuery } from "./turnstile";

export type Copy = {
  // what a reader pays, eBay's shipping counted (lib/shipping.ts)
  cents: number;
  shippingCents?: number;
  store: string;
  inStock: boolean;
  // worth another look: an eBay listing that may have sold (its link is a
  // search for the book until then), or a price over a week old
  old?: true;
  url: string | null;
  affiliate: boolean;
};

// a volume's prices as its card shows them, each with the day it was checked
// (server prices/cardPrices.ts onCard)
export type CardPrice = {
  knownPriceCents: number | null;
  knownCheckedAt: string | null;
  usedCents: number | null;
  usedCheckedAt: string | null;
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
        `/api/prices/copies?${new URLSearchParams({
          isbns: isbns.slice(i, i + AT_ONCE).join(","),
          ...(kind === "used" && { used: "1" }),
        })}`,
      ),
    );
  return Object.assign({}, ...(await Promise.all(asks)));
}

// the same after the free stores have been asked about the ones that need it
// (an old price, or none), which takes some seconds. `copies` null when none
// was due: the page keeps what it has. `prices`: every one of those volumes'
// after it, looked at or not. Throws when they couldn't be asked.
// The first AT_ONCE of a longer run
export async function checkCopies(
  isbns: string[],
  kind: CopyKind,
  signal?: AbortSignal,
) {
  const asked = isbns.slice(0, AT_ONCE);
  const human = await humanQuery("&", signal);
  const { looked, copies, prices } = await getJson<{
    looked: boolean;
    copies: Record<string, Copy> | null;
    prices?: Record<string, CardPrice>;
  }>(
    `/api/prices/copies/check?${new URLSearchParams({
      isbns: asked.join(","),
      ...(kind === "used" && { used: "1" }),
    })}${human}`,
    signal,
  );
  if (!looked) throw new Error("The stores couldn't be asked");
  return { asked, copies, prices };
}
