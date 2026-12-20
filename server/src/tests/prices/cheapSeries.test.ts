// "Complete series under $60" (prices/cheapSeries.ts): a total is said only
// when every volume is out, priced and in the money
import {
  CHEAP_SERIES_BUDGETS,
  underThePrice,
  wholeRun,
} from "../../prices/cheapSeries.js";
import { isAppPage } from "../../../../client/pagePaths.js";
import {
  BUDGETS,
  cheapSeriesPath,
} from "../../../../client/src/lib/content/cheapSeries.js";

const now = new Date("2026-12-20T12:00:00Z");
const info = (over = {}) => ({
  name: "Zz Short",
  coverUrl: null,
  volumes: 2,
  status: "FINISHED",
  popularityRank: null,
  score: 70,
  ...over,
});
const vol = (n: number, isbn13 = `978000000000${n}`, published?: string) => ({
  isbn13,
  title: `Zz Short, Vol. ${n}`,
  coverUrl: null,
  published: published ?? "2020-01-01",
});
const copy = (cents: number, store = "eBay", day = "2026-12-18") => ({
  new: { cents, store, url: null, checkedAt: new Date(day) },
  used: null,
});
const runs = (over = {}) => [wholeRun(info(over), [vol(1), vol(2)], now)!];

test("a run counts only when it's finished and every volume is out", () => {
  expect(wholeRun(info(), [vol(1), vol(2)], now)?.books).toEqual([
    ["9780000000001"],
    ["9780000000002"],
  ]);
  expect(wholeRun(info({ status: "RELEASING" }), [vol(1), vol(2)], now)).toBe(
    null,
  );
  expect(wholeRun(info(), [vol(1)], now)).toBe(null);
  expect(wholeRun(info({ volumes: null }), [vol(1), vol(2)], now)).toBe(null);
  // vol. 2 is a preorder
  const soon = vol(2, "9780000000002", "2027-01-05");
  expect(wholeRun(info(), [vol(1), soon], now)).toBe(null);
  // a novel of the same name is another set of books
  const novel = info({ name: "Zz Short Light Novel" });
  expect(wholeRun(novel, [vol(1), vol(2)], now)).toBe(null);
});

test("more volumes in English than AniList counts: not the whole run", () => {
  expect(wholeRun(info(), [vol(1), vol(2), vol(3)], now)).toBe(null);
});

test("an omnibus or another language's book never stands in for a volume", () => {
  const omnibus = {
    ...vol(1, "9780000000009"),
    title: "Zz Short (Omnibus Edition), Vol. 1",
  };
  const spanish = vol(2, "9786070000002");
  expect(
    wholeRun(info(), [vol(1), omnibus, vol(2), spanish], now)?.books,
  ).toEqual([["9780000000001"], ["9780000000002"]]);
  expect(wholeRun(info(), [omnibus, vol(2)], now)).toBe(null);
  expect(wholeRun(info(), [vol(1), spanish], now)).toBe(null);
});

test("the total is every volume's, with its oldest price's day", () => {
  const copies = new Map([
    ["9780000000001", copy(3000, "eBay", "2026-12-18")],
    ["9780000000002", copy(3000, "Books-A-Million", "2026-12-01")],
  ]);
  expect(underThePrice(runs(), copies)).toEqual([
    {
      name: "Zz Short",
      coverUrl: null,
      volumes: 2,
      totalCents: 6000,
      shippingExtra: true,
      checkedAt: new Date("2026-12-01"),
    },
  ]);
});

test("over the money, or one volume with no price: not listed", () => {
  const first = ["9780000000001", copy(10000)] as const;
  const second = (found: { new: ReturnType<typeof copy>["new"] | null }) =>
    underThePrice(runs(), new Map([first, ["9780000000002", found]]));
  expect(second(copy(10001))).toEqual([]);
  expect(second({ new: null })).toEqual([]);
  expect(underThePrice(runs(), new Map([first]))).toEqual([]);
  expect(second(copy(10000))[0]?.shippingExtra).toBe(false);
});

test("the best known come first", () => {
  const copies = new Map([
    ["9780000000001", copy(500)],
    ["9780000000002", copy(500)],
  ]);
  const list = underThePrice(
    [
      ...runs({ name: "Low", score: 60 }),
      ...runs({ name: "High", score: 90 }),
      ...runs({ name: "Known", popularityRank: 39, score: 50 }),
    ],
    copies,
  );
  expect(list.map((s) => s.name)).toEqual(["Known", "High", "Low"]);
});

test("a run longer than any that comes in under the money is not read", () => {
  const books = (count: number) =>
    Array.from({ length: count }, (_, i) =>
      vol(i + 1, `97800000000${String(i + 1).padStart(2, "0")}`),
    );
  expect(wholeRun(info({ volumes: 23 }), books(23), now)?.books).toHaveLength(
    23,
  );
  expect(wholeRun(info({ volumes: 26 }), books(26), now)).toBe(null);
});

test("the site has a page for each budget in the sitemap, and no other", () => {
  expect(CHEAP_SERIES_BUDGETS).toEqual([...BUDGETS]);
  for (const b of BUDGETS) expect(isAppPage(cheapSeriesPath(b))).toBe(true);
  expect(isAppPage("/complete-series-under-75")).toBe(false);
});
