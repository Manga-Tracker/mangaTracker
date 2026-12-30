// What finishing a series costs: the volumes they don't own yet, added up at
// the prices already stored (a volume is priced the first time someone opens
// its page). Never asks for a price, so it never spends a paid search; a
// volume nobody has opened yet is counted as not priced.
import { TOTAL_EXACT_DAYS } from "./priceAge";
import { enoughPriced } from "./enoughPriced";
import { owns } from "./ownedVolumes";
import type { Manga } from "./types";

// the volumes out that they don't own. A half volume or a vol. 0 is theirs
// only when their list names it ("up to vol. 14" says nothing of a 0)
export const stillToGet = <T extends { volume: number }>(
  volumes: T[],
  owned: Pick<Manga, "volumesOwned"> & { ownedList?: number[] },
) => volumes.filter((v) => !owns(owned, v.volume));

// the volumes a series total counts: whole ones out, from a vol. 0 prequel
// on (a .5 extra isn't the run). Every total in the cost box, the count of
// what's left and the edition comparison go by this one rule, so they
// always cover the same volumes
export const countsInRun = (v: { volume: number }) =>
  v.volume >= 0 && Number.isInteger(v.volume);

type FinishCost = {
  // every one priced today, each price under 30 days old: the total is to
  // the cent, not an estimate (the same rule as seriesCost's complete)
  exact: boolean;
  // the priced ones, added up
  cents: number;
  priced: number;
  // every volume still to get, priced or not
  left: number;
  // all of them: the priced ones plus the rest at the series' usual new
  // price (the middle of every priced volume, owned ones too)
  estimateCents: number;
};

type Priced = {
  knownPriceCents: number | null;
  // what it has usually sold for new, from every price ever recorded: it
  // stands in when no store has it right now, so an estimate never goes
  // stale for want of a fresh check
  recordedCents?: number | null;
  // when today's price was checked: one over 30 days old makes it "About"
  knownCheckedAt?: string | null;
  isbn13?: string;
};
// a volume's price for the estimate: today's, else what it has gone for
const priceOf = (v: Priced) => v.knownPriceCents ?? v.recordedCents ?? null;
const hasPrice = (v: Priced) => priceOf(v) != null;

const sum = (numbers: number[]) => {
  let total = 0;
  for (const n of numbers) total += n;
  return total;
};

// the middle of some prices (null when there are none)
function median(prices: number[]) {
  if (!prices.length) return null;
  const sorted = [...prices].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const isOdd = sorted.length % 2 === 1;
  return isOdd
    ? sorted[middle]!
    : Math.round((sorted[middle - 1]! + sorted[middle]!) / 2);
}

// each book once: two volumes in one book (the same ISBN) are bought, and
// paid for, once. A volume with no ISBN is its own book. Where two share an
// ISBN the later one is kept, in the first one's place
function oneOfEachBook<T extends { isbn13?: string }>(volumes: T[]) {
  const byBook = new Map<string | number, T>();
  volumes.forEach((v, index) => byBook.set(v.isbn13 || index, v));
  return [...byBook.values()];
}

// the prices we have, for some volumes
function pricesOf(volumes: Priced[]) {
  const prices: number[] = [];
  for (const v of volumes) {
    const cents = priceOf(v);
    if (cents != null) prices.push(cents);
  }
  return prices;
}

// `series`: every volume of it, for the usual price the unpriced ones are
// counted at; without it, the priced ones still to get
export function finishCost(
  toGet: Priced[],
  series: Priced[] = toGet,
  now = Date.now(),
): FinishCost | null {
  if (!toGet.length) return null;
  const usual = median(pricesOf(series)) ?? median(pricesOf(toGet));
  // nothing priced anywhere in the series: no line rather than a guess
  if (usual == null) return null;

  const booksToGet = oneOfEachBook(toGet);
  const cents = sum(pricesOf(booksToGet));
  const unpricedBooks = booksToGet.filter((v) => !hasPrice(v)).length;
  return {
    exact: booksToGet.every(
      (v) => v.knownPriceCents != null && isFresh(v.knownCheckedAt, now),
    ),
    cents,
    priced: toGet.filter(hasPrice).length,
    left: toGet.length,
    estimateCents: cents + unpricedBooks * usual,
  };
}

// an estimate as it's said: to the nearest $10 ("About $580"), its cents
// would claim a precision it lacks. Every total that rounds, rounds by this
export const toNearestTen = (cents: number) => Math.round(cents / 1000) * 1000;

export type SeriesCost = {
  // every volume out (a book holding two counts twice here, once in the money)
  volumes: number;
  // the priced ones, added up
  cents: number;
  priced: number;
  // all of them: the priced ones plus the rest at the priced ones' middle
  // price. Null with too few priced to go by
  estimateCents: number | null;
  // the middle price the rest are counted at
  usualCents: number | null;
  // every book priced: the total is exact, not an estimate
  complete: boolean;
};

// what a run costs, as the pages say it: to the cent when every book is
// priced, else an estimate to the nearest $10 ("About $480"), since cents
// would claim a precision it lacks. Null with nothing priced at all
// (SeriesCostBox's "Collect every volume", OtherEditions' line beside it)
export function runTotal(cost: SeriesCost | null) {
  if (!cost || cost.estimateCents == null) return null;
  return cost.complete
    ? { cents: cost.estimateCents, exact: true }
    : { cents: toNearestTen(cost.estimateCents), exact: false };
}

// the used copies found for a series, added up, and what all of it would
// come to used: the ones with no copy on sale at the middle of those found.
// Null when fewer than half the books have one
export function usedCopies(
  volumes: {
    usedCents?: number | null;
    usedCheckedAt?: string | null;
    isbn13?: string;
  }[],
  now = Date.now(),
) {
  const books = oneOfEachBook(volumes);
  const prices: number[] = [];
  // a book holding two volumes is one copy to buy
  for (const book of books)
    if (book.usedCents != null) prices.push(book.usedCents);
  const usual = median(prices);
  // too few on sale used to say what all of it comes to (lib/enoughPriced.ts)
  if (usual === null || !enoughPriced(prices.length, books.length)) return null;
  const cents = sum(prices);
  const unpricedBooks = books.length - prices.length;
  return {
    // counted in volumes, like the box's own "all 30"
    volumes: volumes.filter((volume) => volume.usedCents != null).length,
    cents,
    estimateCents: cents + unpricedBooks * usual,
    // every book has a used copy on sale, none checked over 30 days ago:
    // the total is exact
    complete:
      unpricedBooks === 0 &&
      books.every((book) => isFresh(book.usedCheckedAt, now)),
  };
}

// what buying a whole series new costs, at stored prices: for anyone
// weighing up a series before buying it. Null with nothing priced; else an
// estimate of all of it, the unpriced at the priced ones' middle price, once
// at least half the books are priced (estimateCents null before that)
// a total counting a price checked over 30 days ago is "About", not exact
// (lib/priceAge.ts TOTAL_EXACT_DAYS)
const EXACT_FOR_MS = TOTAL_EXACT_DAYS * 24 * 60 * 60 * 1000;
export const isFresh = (checkedAt: string | null | undefined, now: number) =>
  !checkedAt || now - new Date(checkedAt).getTime() <= EXACT_FOR_MS;

export function seriesCost(
  volumes: {
    knownPriceCents: number | null;
    knownCheckedAt?: string | null;
    isbn13?: string;
  }[],
  now = Date.now(),
): SeriesCost | null {
  const books = oneOfEachBook(volumes);
  const prices: number[] = [];
  let anyOld = false;
  for (const book of books)
    if (book.knownPriceCents != null) {
      prices.push(book.knownPriceCents);
      if (!isFresh(book.knownCheckedAt, now)) anyOld = true;
    }
  const usual = median(prices);
  if (usual === null) return null;

  const cents = sum(prices);
  const unpricedBooks = books.length - prices.length;
  return {
    volumes: volumes.length,
    cents,
    // counted in volumes, like `volumes`, for "8 of 113 priced"
    priced: volumes.filter((v) => v.knownPriceCents != null).length,
    // too few priced for a total worth saying (lib/enoughPriced.ts)
    estimateCents: enoughPriced(prices.length, books.length)
      ? cents + unpricedBooks * usual
      : null,
    usualCents: usual,
    // every one priced, and every price under 30 days old
    complete: unpricedBooks === 0 && !anyOld,
  };
}

// what an edition's books all cost new, by the same rule as a series'
// singles (OtherEditions' lines, an edition's own page)
export const lineCost = (
  books: {
    knownPriceCents?: number | null;
    knownCheckedAt?: string | null;
    isbn13?: string | null;
  }[],
) =>
  seriesCost(
    books.map((book) => ({
      knownPriceCents: book.knownPriceCents ?? null,
      knownCheckedAt: book.knownCheckedAt,
      isbn13: book.isbn13 ?? undefined,
    })),
  );
