// The cost line of the pages search engines read (client/server.ts, whose
// type check wants the .ts endings)
import { enoughPriced } from "./enoughPriced.ts";
import { isFresh } from "./priceAge.ts";

// a total: "$1,560", or with cents when it's exact ("$1,357.35")
const usdTotal = (cents: number, exact: boolean) =>
  `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: exact ? 2 : 0,
    maximumFractionDigits: exact ? 2 : 0,
  })}`;

// what some books all cost new, as the pages' boxes say it: exact when
// every one is priced and none over 30 days ago, else the priced ones plus
// the rest at their middle price, "about" and to the nearest $10. Null with fewer than half priced
// (enoughPriced.ts)
export function costText(
  books: { cents?: number | null; checkedAt?: string | null }[],
) {
  const prices = books.map((b) => b.cents);
  const priced = prices.filter((c): c is number => c != null);
  if (!enoughPriced(priced.length, prices.length)) return null;
  const sorted = [...priced].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const usual =
    sorted.length % 2
      ? sorted[mid]!
      : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
  const total =
    priced.reduce((sum, c) => sum + c, 0) +
    (prices.length - priced.length) * usual;
  const exact =
    priced.length === prices.length &&
    books.every((b) => isFresh(b.checkedAt, Date.now()));
  return `${exact ? "" : "about "}${usdTotal(exact ? total : Math.round(total / 1000) * 1000, exact)}`;
}
