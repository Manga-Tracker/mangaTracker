// The home page's Latest deals row: which deals on a reader's own series come
// first (prices/shelfDeals.ts firstDeals), and the row made of them and the
// top deals (client lib/dealsShown.ts homeDeals)
import { firstDeals, type DealShelfRow } from "../../prices/shelfDeals.js";
import type { DealCard } from "../../../../client/src/lib/types.js";

const on = (manga: DealShelfRow, volumes: number[], isEdition = false) =>
  volumes.map((volume) => ({
    deal: { isbn13: `${volume}`, volume, isEdition },
    manga,
  }));

test("the volume they need next, then the biggest discount, two a series", () => {
  // discounts as listed: vol. 9 the biggest, vol. 5 the smallest
  const reading = { volumesOwned: 4 };
  expect(firstDeals(on(reading, [9, 7, 5]))).toEqual(["5", "9"]);
  const other = { volumesOwned: 1 };
  expect(firstDeals([...on(reading, [9, 7, 5]), ...on(other, [30])])).toEqual([
    "5",
    "9",
    "30",
  ]);
});

test("never one they own, ordered, or from before their books begin", () => {
  const from23 = { volumesOwned: 25, ownedList: [23, 24, 25] };
  expect(firstDeals(on(from23, [4, 24, 27]))).toEqual(["27"]);
  // vol. 5 is on its way: vol. 6 is next
  const ordered = { volumesOwned: 4, orderedList: [5] };
  expect(firstDeals(on(ordered, [8, 5, 6]))).toEqual(["6", "8"]);
});

test("To read: the first they're missing is next, vol. 1 owning none", () => {
  expect(firstDeals(on({ planned: true }, [8, 1]))).toEqual(["1", "8"]);
  const gappy = { planned: true, volumesOwned: 4, ownedList: [1, 2, 4] };
  expect(firstDeals(on(gappy, [5, 3]))).toEqual(["3", "5"]);
});

test("editions wait their turn: what one holds isn't known", () => {
  const singles = { volumesOwned: 1 };
  const deluxe = { volumesOwned: 3, edition: "deluxe" };
  expect(firstDeals(on(singles, [2], true))).toEqual([]);
  expect(firstDeals(on(deluxe, [2], true))).toEqual([]);
  expect(firstDeals(on(deluxe, [4]))).toEqual([]);
});

const deal = (isbn13: string) => ({ isbn13 }) as DealCard;
const top = Array.from({ length: 8 }, (_, i) => deal(`top-${i + 1}`));
const highlights = { deals: top, moreDeals: [deal("spare")] };
const row = async (owned: Set<string> | null, first?: DealCard[]) => {
  const { homeDeals } =
    await import("../../../../client/src/lib/dealsShown.js");
  return homeDeals(highlights, owned, first).map((d) => d.isbn13);
};

test("the row: theirs, then the top deals, eight in all and none twice", async () => {
  expect(await row(null)).toEqual(top.map((d) => d.isbn13));
  const mixed = await row(new Set(["top-1"]), [deal("mine"), deal("top-5")]);
  expect(mixed).toEqual([
    "mine",
    "top-5",
    "top-2",
    "top-3",
    "top-4",
    "top-6",
    "top-7",
    "top-8",
  ]);
});
