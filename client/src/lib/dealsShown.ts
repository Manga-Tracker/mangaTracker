// Deals on volumes a reader owns already: left out, since they have the book.
// The home row fills their places from the next deals down; the Deals page
// shows them again when asked ("Include ones I own"). (Pure: the app's src/core
// copies it)
import type { DealCard } from "./types";

// how many covers the home page's deals row shows
export const HOME_DEALS = 8;

// `owned`: the ISBNs of the deals they own (GET /api/prices/deals/shelf);
// null when nobody is signed in or it couldn't be read, so nothing is left out
export const notOwned = (deals: DealCard[], owned: Set<string> | null) =>
  owned ? deals.filter((d) => !owned.has(d.isbn13)) : deals;

// the home row: the top deals they don't own, topped up from the spare ones
// (`moreDeals`: missing from an older server)
export const homeDeals = (
  highlights: { deals: DealCard[]; moreDeals?: DealCard[] },
  owned: Set<string> | null,
) =>
  notOwned([...highlights.deals, ...(highlights.moreDeals ?? [])], owned).slice(
    0,
    HOME_DEALS,
  );
