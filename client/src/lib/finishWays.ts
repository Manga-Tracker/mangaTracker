// The cheapest way to finish a series: their missing volumes as singles, or
// an edition's books that hold them. Said only when an edition is clearly
// cheaper ("Cheaper as Definitive 7–9: about $130"), beside what finishing
// in singles costs. Box sets aren't weighed: which volumes a set holds isn't
// known. Prices are the stored ones, estimated by the same rules as every
// other total (lib/finishCost.ts, lib/enoughPriced.ts). Pure, so the
// server's Jest can test it
import type { EditionBook, EditionLine } from "./editions";
import { shelfBooksOf } from "./editionShelf";
import { enoughPriced } from "./enoughPriced";
import { finishCost } from "./finishCost";
import { rangesText } from "./ownedVolumes";

// clearly cheaper: by a tenth of the singles' cost, and five dollars
export const CHEAPER_BY_SHARE = 0.1;
export const CHEAPER_BY_CENTS = 500;

type Single = {
  volume: number;
  knownPriceCents: number | null;
  recordedCents?: number | null;
  isbn13?: string;
};

export type CheaperWay = {
  line: EditionLine;
  // the edition's books to buy, in order
  books: EditionBook[];
  // the volumes still wanted that none of its books hold, bought as singles
  rest: number[];
  // all of it: those books, and singles for the volumes no book of it holds
  cents: number;
  // what finishing in singles comes to, for weighing the two
  singlesCents: number;
};

const median = (prices: number[]) => {
  if (!prices.length) return null;
  const sorted = [...prices].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]!
    : Math.round((sorted[middle - 1]! + sorted[middle]!) / 2);
};

// what an edition's books for the needed volumes come to, the ones without
// a price at the edition's usual one; null with too few priced to go by
function booksCost(line: EditionLine, books: EditionBook[]) {
  const prices = books.flatMap((b) =>
    b.knownPriceCents != null ? [b.knownPriceCents] : [],
  );
  if (!enoughPriced(prices.length, books.length)) return null;
  const usual = median(
    line.books.flatMap((b) =>
      b.knownPriceCents != null ? [b.knownPriceCents] : [],
    ),
  );
  if (usual == null) return null;
  return (
    prices.reduce((sum, c) => sum + c, 0) +
    (books.length - prices.length) * usual
  );
}

// `needed`: the volumes out that they don't own. `singles`: every volume of
// the series on sale (for the singles' usual price). `today`: a book still
// to come isn't one to buy
export function cheaperEdition(
  needed: number[],
  singles: Single[],
  lines: EditionLine[],
  today?: string,
): CheaperWay | null {
  if (!needed.length) return null;
  const want = new Set(needed);
  const inSingles = (volumes: Set<number>) =>
    finishCost(
      singles.filter((v) => volumes.has(v.volume)),
      singles,
    );
  const allSingles = inSingles(want);
  if (!allSingles) return null;
  const singlesCents = allSingles.estimateCents;

  let best: CheaperWay | null = null;
  for (const line of lines) {
    const books = shelfBooksOf(line, today).filter((book) =>
      book.volumes.some((v) => want.has(v)),
    );
    if (!books.length) continue;
    const fromBooks = booksCost(line, books);
    if (fromBooks == null) continue;
    // the volumes still wanted that none of its books hold, as singles
    const covered = new Set(books.flatMap((b) => b.volumes));
    const rest = new Set(needed.filter((v) => !covered.has(v)));
    const restCost = rest.size ? inSingles(rest) : null;
    if (rest.size && !restCost) continue;
    const cents = fromBooks + (restCost?.estimateCents ?? 0);
    if (!best || cents < best.cents)
      best = { line, books, rest: [...rest], cents, singlesCents };
  }
  if (!best) return null;
  const saving = singlesCents - best.cents;
  return saving >= singlesCents * CHEAPER_BY_SHARE && saving >= CHEAPER_BY_CENTS
    ? best
    : null;
}

// what the cost box says about it: "VIZBIG 7–12 + vol. 37" (the singles
// it still takes said, so the total never hides them), what it comes to,
// and "3 volumes in each VIZBIG book" when every book holds the same number
export function cheaperWords(way: CheaperWay) {
  const rest = [...way.rest].sort((a, b) => a - b);
  const plus = rest.length
    ? ` + ${rest.length === 1 ? "vol." : "vols."} ${rangesText(rest)}`
    : "";
  const sizes = new Set(way.books.map((b) => b.volumes.length));
  const each = sizes.size === 1 ? [...sizes][0]! : 0;
  return {
    books: `${waysBooksText(way)}${plus}`,
    cents: way.cents,
    perBook: each > 1 ? `${each} volumes in each ${way.line.label} book` : null,
  };
}

// "Definitive 7–9", "VIZBIG 5, 8": the books to buy, by their numbers
export function waysBooksText(way: CheaperWay) {
  const numbers = way.books.map((b) => b.number);
  const runs: string[] = [];
  let start = numbers[0]!;
  let prev = start;
  for (const n of [...numbers.slice(1), Number.NaN]) {
    if (n === prev + 1) {
      prev = n;
      continue;
    }
    runs.push(start === prev ? `${start}` : `${start}–${prev}`);
    start = n;
    prev = n;
  }
  return `${way.line.label} ${runs.join(", ")}`;
}
