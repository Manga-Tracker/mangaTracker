// The home page's Latest deals row: which deals on a reader's own series come
// first (prices/shelfDeals.ts firstDeals), and the row made of them and the
// top deals (client lib/dealsShown.ts homeDeals)
import {
  fewOfASeries,
  firstDeals,
  wantedNext,
  type DealShelfRow,
} from "../../prices/shelfDeals.js";
import { splitByShelf } from "../../../../client/src/lib/dealsShown.js";
import { DEALS_MOST, topDeals } from "../../../../client/src/lib/topDeals.js";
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

test("what to look for next: three ahead, then the gaps, none they have", () => {
  const out = Array.from({ length: 30 }, (_, i) => i + 1);
  expect(wantedNext({ volumesOwned: 5 }, out)).toEqual([6, 7, 8]);
  // at the end of what's out: the gap they have
  const gap = {
    volumesOwned: 29,
    ownedList: out.filter((v) => v !== 12 && v !== 30),
  };
  expect(wantedNext(gap, out)).toEqual([30, 12]);
  // vol. 6 is on its way
  expect(wantedNext({ volumesOwned: 5, orderedList: [6] }, out)).toEqual([
    7, 8, 9,
  ]);
  // reading on with none bought; on To read; nowhere yet; an edition
  expect(wantedNext({ readVolume: 3 }, out)).toEqual([4, 5, 6]);
  // read to the end without buying: the ones they read aren't gaps
  expect(wantedNext({ readVolume: 30 }, out)).toEqual([]);
  expect(wantedNext({ readVolume: 29 }, out)).toEqual([30]);
  expect(wantedNext({ planned: true }, out)).toEqual([1, 2, 3]);
  expect(wantedNext({}, out)).toEqual([]);
  expect(wantedNext({ volumesOwned: 5, edition: "deluxe" }, out)).toEqual([]);
  expect(wantedNext({ volumesOwned: 5 }, [])).toEqual([]);
});

const priced = (isbn13: string, series: string, priceCents: number) =>
  ({ isbn13, series, priceCents, avgCents: 1000 }) as DealCard;

test("everyone's deals: the biggest first, three to a series, so many at most", () => {
  const many = Array.from({ length: 80 }, (_, i) =>
    priced(`${i}`, `Series ${i}`, 700),
  );
  const one = [500, 510, 520, 530].map((cents) =>
    priced(`same-${cents}`, "One Series", cents),
  );
  const list = topDeals([...many, ...one]);
  expect(list).toHaveLength(DEALS_MOST);
  expect(list.slice(0, 4).map((d) => d.isbn13)).toEqual([
    "same-500",
    "same-510",
    "same-520",
    "0",
  ]);
  expect(fewOfASeries([1, 2, 3, 4], () => "one", 3)).toEqual([1, 2, 3]);
});

test("a reader's own series apart, the volume they need next leading", () => {
  const deals = ["a", "b", "c", "d"].map((isbn) => priced(isbn, isbn, 700));
  const split = splitByShelf(deals, new Set(["b", "c", "d"]), [deals[2]!]);
  expect(split.theirs.map((d) => d.isbn13)).toEqual(["c", "b", "d"]);
  expect(split.others.map((d) => d.isbn13)).toEqual(["a"]);
  // signed out: one list
  expect(splitByShelf(deals, null)).toEqual({ theirs: [], others: deals });
});
