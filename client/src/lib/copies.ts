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
  // an eBay listing that may have sold since it was looked at: its link is a
  // search for the book, until a check finds it again
  old?: true;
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
        `/api/prices/copies?${new URLSearchParams({
          isbns: isbns.slice(i, i + AT_ONCE).join(","),
          ...(kind === "used" && { used: "1" }),
        })}`,
      ),
    );
  return Object.assign({}, ...(await Promise.all(asks)));
}

// the same after the free stores have been asked about the ones that need it
// (an old eBay listing, no price), which takes some seconds. Null when none
// was: the page keeps what it has. The first AT_ONCE of a longer run
export async function checkCopies(
  isbns: string[],
  kind: CopyKind,
  signal?: AbortSignal,
) {
  const asked = isbns.slice(0, AT_ONCE);
  const human = await humanQuery("&", signal);
  if (signal?.aborted) return null;
  const { copies } = await getJson<{ copies: Record<string, Copy> | null }>(
    `/api/prices/copies/check?${new URLSearchParams({
      isbns: asked.join(","),
      ...(kind === "used" && { used: "1" }),
    })}${human}`,
    signal,
  );
  return copies && { asked, copies };
}
