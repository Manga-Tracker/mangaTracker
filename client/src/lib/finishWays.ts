// The cheapest way to finish a series: their missing volumes as singles, or
// an edition's books that hold them. Said only when an edition is clearly
// cheaper, new against new and used against used, beside what finishing
// in singles costs. Box sets aren't weighed: which volumes a set holds isn't
// known. Prices are the stored ones, estimated by the same rules as every
// other total (lib/finishCost.ts, lib/enoughPriced.ts). Pure, so the
// server's Jest can test it
import type { EditionBook, EditionLine } from "./editions";
import { shelfBooksOf } from "./editionShelf";
import { enoughPriced } from "./enoughPriced";
import { finishCost, usedCopies } from "./finishCost";
import { rangesText } from "./ownedVolumes";
import { isFresh } from "./priceAge";

// clearly cheaper: by a tenth of the singles' cost, and five dollars
export const CHEAPER_BY_SHARE = 0.1;
export const CHEAPER_BY_CENTS = 500;
// a new edition against used singles, with any price in it estimated: by a
// quarter, so a saving is never only the guesses' doing
export const UNSURE_BY_SHARE = 0.25;

type Single = {
  volume: number;
  knownPriceCents: number | null;
  recordedCents?: number | null;
  usedCents?: number | null;
  knownCheckedAt?: string | null;
  usedCheckedAt?: string | null;
  isbn13?: string;
};

// New and used are weighed apart, never mixed: a collector wants to know
// which they're paying for, and new singles against used books isn't a fair
// race (a new edition under the price of used singles is: newUnderUsed). Each
// total null when too few are priced in that condition
export type CheaperWay = {
  line: EditionLine;
  // the edition's books to buy, in order
  books: EditionBook[];
  // the volumes still wanted that none of its books hold, bought as singles
  rest: number[];
  // all of it, new: those books and the singles left over
  newCents: number | null;
  // all of it, used
  usedCents: number | null;
  // every one of them priced: to the cent, not an estimate
  newExact: boolean;
  usedExact: boolean;
  // clearly cheaper than the singles in that condition
  clearlyNew: boolean;
  clearlyUsed: boolean;
  // the singles have no total new (out of print, mostly), and the edition
  // new is clearly under what they go for used
  newUnderUsed: boolean;
  // a new price behind the saving is over 30 days old, or a used one: it
  // isn't claimed on those
  oldNew: boolean;
  oldUsed: boolean;
};

const median = (prices: number[]) => {
  if (!prices.length) return null;
  const sorted = [...prices].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]!
    : Math.round((sorted[middle - 1]! + sorted[middle]!) / 2);
};

// what an edition's books for the needed volumes come to new, the ones
// without a price at the edition's usual one; null with too few priced
function booksNew(line: EditionLine, books: EditionBook[]) {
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

// the same used, by the rule every used total goes by (lib/finishCost.ts)
const booksUsed = (books: EditionBook[]) =>
  usedCopies(
    books.map((b) => ({
      usedCents: b.usedCents,
      isbn13: b.isbn13 ?? undefined,
    })),
  )?.estimateCents ?? null;

// clearly cheaper, by both the share and the dollars
const isClearly = (singles: number | null, way: number | null) =>
  singles != null &&
  way != null &&
  singles - way >= singles * CHEAPER_BY_SHARE &&
  singles - way >= CHEAPER_BY_CENTS;

// `needed`: the volumes out that they don't own (lib/finishCost.ts
// countsInRun). `singles`: every volume of the series on sale (for the
// singles' usual price). `today`: a book still to come isn't one to buy.
// `shown`: the singles' totals the cost box shows beside it, new and used,
// so the edition is weighed against the very numbers on the screen (worked
// out here when not given). The edition that saves the most, in whichever
// condition it's clearly cheaper; null when none is
export function cheaperEdition(
  needed: number[],
  singles: Single[],
  lines: EditionLine[],
  today?: string,
  shown?: { newCents: number | null; usedCents: number | null },
): CheaperWay | null {
  if (!needed.length) return null;
  const now = Date.now();
  const want = new Set(needed);
  const wanted = (volumes: Set<number>) =>
    singles.filter((v) => volumes.has(v.volume));
  const singlesNew = (volumes: Set<number>) =>
    finishCost(wanted(volumes), singles)?.estimateCents ?? null;
  const singlesUsed = (volumes: Set<number>) =>
    usedCopies(wanted(volumes))?.estimateCents ?? null;
  const allNew = shown ? shown.newCents : singlesNew(want);
  const allUsed = shown ? shown.usedCents : singlesUsed(want);

  let best: { way: CheaperWay; surely: number; saves: number } | null = null;
  for (const line of lines) {
    const books = shelfBooksOf(line, today).filter((book) =>
      book.volumes.some((v) => want.has(v)),
    );
    if (!books.length) continue;
    // the volumes still wanted that none of its books hold, as singles
    const covered = new Set(books.flatMap((b) => b.volumes));
    const rest = new Set(needed.filter((v) => !covered.has(v)));
    const plus = (fromBooks: number | null, restCents: number | null) =>
      fromBooks == null || (rest.size && restCents == null)
        ? null
        : fromBooks + (rest.size ? restCents! : 0);
    const newCents = plus(
      booksNew(line, books),
      rest.size ? singlesNew(rest) : 0,
    );
    const usedCents = plus(booksUsed(books), rest.size ? singlesUsed(rest) : 0);
    const clearlyNew = isClearly(allNew, newCents);
    const clearlyUsed = isClearly(allUsed, usedCents);
    // the one race across conditions that's fair: new for less than used
    const newExact =
      books.every(
        (b) => b.knownPriceCents != null && isFresh(b.knownCheckedAt, now),
      ) &&
      (!rest.size || Boolean(finishCost(wanted(rest), singles)?.exact));
    const sure = newExact && Boolean(usedCopies(wanted(want))?.complete);
    const newUnderUsed =
      allNew == null &&
      isClearly(allUsed, newCents) &&
      (sure || newCents! <= allUsed! * (1 - UNSURE_BY_SHARE));
    if (!clearlyNew && !clearlyUsed && !newUnderUsed) continue;
    // whether the prices behind each claim are recent: a new saving counts
    // the new prices on both sides, new for less than used only the new ones
    // it buys and the singles' used ones
    const bought = [...books, ...wanted(rest)];
    const both = [...books, ...wanted(want)];
    const oldNew = (newUnderUsed ? bought : both).some(
      (b) => b.knownPriceCents != null && !isFresh(b.knownCheckedAt, now),
    );
    const oldUsed = (clearlyUsed ? both : wanted(want)).some(
      (b) => b.usedCents != null && !isFresh(b.usedCheckedAt, now),
    );
    const byNew = clearlyNew ? allNew! - newCents! : 0;
    const byUsed = clearlyUsed ? allUsed! - usedCents! : 0;
    const byEither = newUnderUsed ? allUsed! - newCents! : 0;
    // one that saves on recent prices goes before any that only may
    const surely = Math.max(
      oldNew ? 0 : byNew,
      oldUsed ? 0 : byUsed,
      oldNew || oldUsed ? 0 : byEither,
    );
    const saves = Math.max(byNew, byUsed, byEither);
    const better =
      !best ||
      (surely || best.surely ? surely > best.surely : saves > best.saves);
    if (better)
      best = {
        way: {
          line,
          books,
          rest: [...rest],
          newCents,
          usedCents,
          newExact,
          usedExact:
            books.every(
              (b) => b.usedCents != null && isFresh(b.usedCheckedAt, now),
            ) &&
            (!rest.size || Boolean(usedCopies(wanted(rest))?.complete)),
          clearlyNew,
          clearlyUsed,
          newUnderUsed,
          oldNew,
          oldUsed,
        },
        surely,
        saves,
      };
  }
  return best?.way ?? null;
}

// what the cost box says about it: "VIZBIG 7–12" on its panel, "+ vol. 37"
// under it (the singles it still takes, so the total never hides them), and
// its totals
export function cheaperWords(way: CheaperWay) {
  const rest = [...way.rest].sort((a, b) => a - b);
  return {
    books: waysBooksText(way),
    plus: rest.length
      ? `+ ${rest.length === 1 ? "vol." : "vols."} ${rangesText(rest)}`
      : null,
    newCents: way.newCents,
    usedCents: way.usedCents,
    newExact: way.newExact,
    usedExact: way.usedExact,
    clearlyNew: way.clearlyNew,
    clearlyUsed: way.clearlyUsed,
    newUnderUsed: way.newUnderUsed,
    oldNew: way.oldNew,
    oldUsed: way.oldUsed,
  };
}
export type CheaperWords = ReturnType<typeof cheaperWords>;

// "Definitive books 7–9", "VIZBIG books 5, 8": the books to buy, by their
// numbers ("books" keeps a "3-in-1" apart from the numbers after it)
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
  return `${way.line.label} ${numbers.length === 1 ? "book" : "books"} ${runs.join(", ")}`;
}
