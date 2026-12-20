// A series' "See stores": the copy behind each volume's price, with the way
// to it, and a free look at the ones that need it.
//
// copiesOf    saved prices only: the same picks as the prices on the page
//             (getKnownOffers, getCheapestCopies), so they always agree
// checkCopies asks the free stores about a few of them, once someone has
//             opened the list: eBay copies that may have sold, volumes with
//             no price, then any store's price over a week old. Never a paid
//             search
import { EBAY_LISTING_SURE_FOR_MS, FRESH_FOR_MS } from "../models/priceAge.js";
import priceQueries, { type Country } from "../models/priceQueries.js";
import { linkFor } from "./canada/canadaLinks.js";
import { ebayCallsToSpare } from "./providers/ebay.js";
import { deliveredCents, isEbayStore } from "./shipping.js";
import type { Provider } from "./types.js";
import { shopName } from "./volumeNames.js";
import {
  checkAlone,
  dueProviders,
  fetchProviders,
  FREE_STORES,
  getOrCreateBook,
} from "./volumeService.js";

export type CopyKind = "new" | "used";
export type Copy = {
  // what a reader pays, eBay's shipping counted
  cents: number;
  shippingCents?: number;
  store: string;
  inStock: boolean;
  // worth another look: one seller's eBay listing that may have sold since
  // (its link is a search for the book until then), or any store's price
  // over a week old
  old?: true;
  url: string | null;
  affiliate: boolean;
};

export async function copiesOf(
  isbns: string[],
  kind: CopyKind,
  country: Country = "us",
  now = Date.now(),
): Promise<Record<string, Copy>> {
  const answer: Record<string, Copy> = {};
  const add = (
    isbn: string,
    copy: {
      cents: number;
      shippingCents?: number;
      store: string;
      inStock: boolean;
      url: string | null;
      at: Date | string;
    },
  ) => {
    const { at, url, store, ...rest } = copy;
    const age = now - new Date(at).getTime();
    const maybeSold = isEbayStore(store) && age > EBAY_LISTING_SURE_FOR_MS;
    const old = maybeSold || age > FRESH_FOR_MS;
    answer[isbn] = {
      ...rest,
      store: shopName(store),
      ...(old && { old }),
      // (with no link of its own, a store's is its search for the ISBN)
      ...linkFor(
        country,
        {
          store,
          url: maybeSold ? null : url,
          format: "print",
          condition: kind,
        },
        isbn,
      ),
    };
  };
  if (kind === "used") {
    const cheapest = await priceQueries.getCheapestCopies(
      isbns,
      undefined,
      country,
    );
    for (const [isbn, { used }] of cheapest)
      if (used)
        add(isbn, {
          cents: used.cents,
          ...(used.shippingCents !== undefined && {
            shippingCents: used.shippingCents,
          }),
          store: used.store,
          inStock: true,
          url: used.url,
          at: used.checkedAt,
        });
    return answer;
  }
  for (const [isbn, offer] of await priceQueries.getKnownOffers(isbns, country))
    add(isbn, {
      cents: deliveredCents(offer)!,
      ...(isEbayStore(offer.store) && {
        shippingCents: offer.shippingCents ?? 0,
      }),
      store: offer.store,
      inStock: offer.inStock,
      url: offer.url,
      at: offer.fetchedAt,
    });
  return answer;
}

// about 2 eBay calls a volume: one opening costs at most 24 of the day's
export const MOST_CHECKED = 12;
// the ones considered for it (each is a few database reads)
const CONSIDERED = 36;
const AT_ONCE = 4;
// no new ones are started after this: someone is waiting on the answer
const START_WITHIN_MS = 15_000;

// How many were looked at; null when it can't look now (eBay's day nearly
// spent). `dueFor`: what's due for a volume, which a test
// says itself
export async function checkCopies(
  isbns: string[],
  kind: CopyKind,
  dueFor: (isbn13: string) => Promise<Provider[]> = (isbn13) =>
    dueProviders(isbn13, true),
): Promise<number | null> {
  if (!(await ebayCallsToSpare())) return null;
  const copies = await copiesOf(isbns, kind);
  const once = [...new Set(isbns)];
  const waiting = [
    ...once.filter((i) => copies[i]?.old && isEbayStore(copies[i].store)),
    ...once.filter((i) => !copies[i]),
    ...once.filter((i) => copies[i]?.old && !isEbayStore(copies[i].store)),
  ].slice(0, CONSIDERED);
  const due = (
    await Promise.all(
      waiting.map(async (isbn) => ({
        isbn,
        // the free stores and nothing else, whatever else is said to be due
        stores: (await dueFor(isbn)).filter((p) => FREE_STORES.has(p.id)),
      })),
    )
  )
    .filter(({ stores }) => stores.length)
    .slice(0, MOST_CHECKED);

  const stopAt = Date.now() + START_WITHIN_MS;
  let checked = 0;
  const one = async () => {
    for (;;) {
      const next = Date.now() < stopAt ? due.shift() : undefined;
      if (!next) return;
      const { isbn, stores } = next;
      const ran = await checkAlone(isbn, async () => {
        const book = await getOrCreateBook(isbn);
        // (marked as a background look: twelve at once would push every
        // other book off the home page's "recently checked")
        if (book)
          await fetchProviders(isbn, book, stores, { background: true });
      }).catch((e: Error) => {
        console.error("a store list's check failed:", e.message);
        return false;
      });
      if (ran) checked++;
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, one));
  return checked;
}
