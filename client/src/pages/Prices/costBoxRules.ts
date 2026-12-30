// What a series' cost box works out from its totals: how each is said, what
// an edition saves, which copies can be bought and in which order the stores
// show. No page code, so the phone app's box goes by the same rules
import type { Copy, CopyKind } from "../../lib/copies";
import { toNearestTen } from "../../lib/finishCost";
import type { CheaperWords } from "../../lib/finishWays";
import { formatCents, wholeMoney } from "../../lib/prices";

export type Total = { cents: number; exact: boolean };
export type WayKey = "singles" | "edition";

// a book to get: a volume, or an edition's book
export type ToGet = {
  isbn13: string;
  // "Vol. 3", "Book 1"; one holding two volumes, "Vols. 1 & 2"
  label: string;
  // on its cover's corner: "3", "1 & 2"
  corner: string;
  title: string;
  coverUrl: string | null;
};

// one way to buy it: the singles, or an edition's books in their place
export type Way = {
  key: WayKey;
  books: ToGet[];
  // an edition's books no catalog lists
  unlisted: string[];
  // which copies it has a total for, the one to start with first
  kinds: CopyKind[];
};

// a total as it's said: to the cent when exact, else to the nearest $10
export const shownCents = ({ cents, exact }: Total) =>
  exact ? cents : toNearestTen(cents);
export const money = (total: Total) =>
  total.exact ? formatCents(total.cents) : wholeMoney(shownCents(total));

// what the edition saves, on the totals as shown so the sum on the screen
// adds up: new when it clearly wins new, else used, saying which ("Saves
// $366 new"). Null when it doesn't, or when a price behind it is over 30 days
// old: it may cost something else by now
export function savesText(
  cheaper: CheaperWords,
  singles: { new: Total | null; used: Total | null },
  edition: { new: Total | null; used: Total | null },
  guessed: boolean,
) {
  const by = (a: Total | null, b: Total | null) =>
    a && b ? shownCents(a) - shownCents(b) : 0;
  const onNew =
    cheaper.clearlyNew && !guessed && !cheaper.oldNew
      ? by(singles.new, edition.new)
      : 0;
  if (onNew > 0) return `Saves ${wholeMoney(onNew)} new`;
  // new for less than the singles used: no one condition to name
  const onEither =
    cheaper.newUnderUsed && !cheaper.oldNew && !cheaper.oldUsed
      ? by(singles.used, edition.new)
      : 0;
  if (onEither > 0) return `Saves ${wholeMoney(onEither)}`;
  const onUsed =
    cheaper.clearlyUsed && !cheaper.oldUsed
      ? by(singles.used, edition.used)
      : 0;
  return onUsed > 0 ? `Saves ${wholeMoney(onUsed)} used` : null;
}

// used only when it saves something, on the totals as shown: a few sellers
// asking a lot can put a run's used total far over its new one, and two
// estimates can round to the same "about $90"
export const usedIfCheaper = (run: Total | null, used: Total | null) =>
  used && run && shownCents(used) >= shownCents(run) ? null : used;

// an edition's own totals, beside the singles'
export const editionTotals = (cheaper: CheaperWords | null) => ({
  new:
    cheaper?.newCents != null
      ? { cents: cheaper.newCents, exact: cheaper.newExact }
      : null,
  used:
    cheaper?.usedCents != null
      ? { cents: cheaper.usedCents, exact: cheaper.usedExact }
      : null,
});

// what can be bought from the box: the singles (or the one list it counts),
// and the cheaper edition's books beside them
export function waysToBuy(
  singles: { books: ToGet[]; unlisted: string[] },
  run: Total | null,
  used: Total | null,
  cheaper: CheaperWords | null,
  edition: { books: ToGet[]; unlisted: string[] } | undefined,
): Way[] {
  const kinds: CopyKind[] = [];
  if (run) kinds.push("new");
  if (usedIfCheaper(run, used)) kinds.push("used");
  const ways: Way[] = [{ key: "singles", ...singles, kinds }];
  if (cheaper && edition?.books.length) {
    const { newCents, usedCents } = cheaper;
    const its: CopyKind[] = [];
    if (newCents != null) its.push("new");
    if (usedCents != null && (newCents == null || usedCents < newCents))
      its.push("used");
    const { books, unlisted } = edition;
    ways.push({ key: "edition", books, unlisted, kinds: its });
  }
  return ways;
}

// the line under the stores, as they're asked again and after: what came of
// it is always said, so it never just goes away
export type CheckState = "checking" | "updated" | "same" | "failed";
export const CHECK_SAYS: Record<CheckState, string> = {
  checking: "Checking for newer prices…",
  updated: "Prices updated just now.",
  same: "No newer prices right now.",
  failed: "Couldn't check for newer prices.",
};

export type Priced = { book: ToGet; copy?: Copy };

// the books by the store each is cheapest at, the store with the most first,
// and the ones with no price apart
export function byStore(books: ToGet[], copies: Record<string, Copy>) {
  const stores = new Map<string, Priced[]>();
  const unpriced: Priced[] = [];
  for (const book of books) {
    const copy = copies[book.isbn13];
    if (!copy) unpriced.push({ book });
    else
      stores.set(copy.store, [
        ...(stores.get(copy.store) ?? []),
        { book, copy },
      ]);
  }
  return {
    stores: [...stores]
      .map(([name, group]) => ({
        name,
        group,
        cents: group.reduce((sum, { copy }) => sum + (copy?.cents ?? 0), 0),
      }))
      .sort((a, b) => b.group.length - a.group.length || b.cents - a.cents),
    unpriced,
  };
}
