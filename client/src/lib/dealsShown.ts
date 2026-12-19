// Deals on volumes a reader owns already: left out, since they have the book.
// The home row fills their places from the next deals down, after the deals
// on their own series; the Deals page leaves them out too. (Pure: the app's
// src/core copies it)
import type { DealCard } from "./types";

// how many covers the home page's deals row shows
export const HOME_DEALS = 8;

// `owned`: the ISBNs of the deals they own (GET /api/prices/deals/shelf);
// null when nobody is signed in or it couldn't be read, so nothing is left out
export const notOwned = (deals: DealCard[], owned: Set<string> | null) =>
  owned ? deals.filter((d) => !owned.has(d.isbn13)) : deals;

// the home row: the deals on their series (`first`, picked by the server),
// then the top ones for everyone, topped up from the spare ones (`moreDeals`:
// missing from an older server). Each once, and none they own
export const homeDeals = (
  highlights: { deals: DealCard[]; moreDeals?: DealCard[] },
  owned: Set<string> | null,
  first: DealCard[] = [],
) => {
  const theirs = new Set(first.map((d) => d.isbn13));
  const others = [...highlights.deals, ...(highlights.moreDeals ?? [])].filter(
    (d) => !theirs.has(d.isbn13),
  );
  return notOwned([...first, ...others], owned).slice(0, HOME_DEALS);
};

// the deals on a reader's series apart from the rest, the volumes they need
// next first (`first`, as the server picked them), else in the order given
export const splitByShelf = (
  deals: DealCard[],
  onShelf: Set<string> | null,
  first: DealCard[] = [],
) => {
  const place = new Map(first.map((d, i) => [d.isbn13, i]));
  const theirs = deals.filter((d) => onShelf?.has(d.isbn13));
  return {
    theirs: [
      ...theirs
        .filter((d) => place.has(d.isbn13))
        .sort((a, b) => place.get(a.isbn13)! - place.get(b.isbn13)!),
      ...theirs.filter((d) => !place.has(d.isbn13)),
    ],
    others: deals.filter((d) => !onShelf?.has(d.isbn13)),
  };
};
