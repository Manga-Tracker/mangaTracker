// What a series' price page works out from its list of volumes: how they're
// grouped into cards, what each card says, and which numbers are missing from
// the catalog. Pure: no requests and no state.
import type { EditionBook } from "../../lib/editions";
import type { ToGet } from "./costBoxRules";
import { enoughPriced } from "../../lib/enoughPriced";
import { usedCopies } from "../../lib/finishCost";
import type { CheaperWay } from "../../lib/finishWays";
import { owns } from "../../lib/ownedVolumes";
import { notOutYet, releaseDayText } from "../../lib/releaseDate";
import type { SeriesVolume, ShelfMatch } from "../../lib/types";

// how many volumes a page of the list shows
export const PAGE_SIZE = 30;

// "Preorder · out Mar 30, 2027" for a volume not out yet, else nothing. A
// date given only to the month says the month
// With prices hidden there's nothing to order: "Not out yet · Mar 30, 2027"
function preorderText(published?: string, pricesHidden = false) {
  if (!published || !notOutYet(published)) return null;
  return pricesHidden
    ? `Not out yet · ${releaseDayText(published)}`
    : `Preorder · out ${releaseDayText(published)}`;
}

// the volumes of one card: one, or the several that one book holds
export type Card = SeriesVolume[];

// the series' volumes as cards: one each, except that the volumes of one book
// holding several (same ISBN, side by side) share a card. The shelf and its
// data still count each volume on its own
export function cardsOf(volumes: SeriesVolume[]) {
  const cards: Card[] = [];
  for (const volume of volumes) {
    const last = cards[cards.length - 1];
    const sameBookAsLast =
      volume.inBook && last?.[0]?.inBook && last[0].isbn13 === volume.isbn13;
    if (sameBookAsLast) last!.push(volume);
    else cards.push([volume]);
  }
  return cards;
}

// the last words under a card: its preorder date, or "See price" when we
// have no price for it yet, new or used (opening it looks its prices up).
// With prices hidden, the date only
function priceNote(volume: SeriesVolume, pricesHidden = false) {
  return (
    preorderText(volume.published, pricesHidden) ??
    (!pricesHidden &&
      volume.knownPriceCents == null &&
      volume.usedCents == null &&
      "See price")
  );
}

// under a card holding one volume. A book's volume shown alone (the rest on
// another page, or on their shelf) still says it comes in that book
export function oneVolumeSubtitle(volume: SeriesVolume, pricesHidden = false) {
  const inBook =
    volume.inBook &&
    `In Book ${volume.inBook.book} (vols ${volume.inBook.from}–${volume.inBook.to})`;
  const parts = [inBook, priceNote(volume, pricesHidden)].filter(Boolean);
  return parts.join(" · ") || undefined;
}

// under a card for one book holding several volumes: the card itself says
// which ("5–6", "Book 3"), so only its price note goes here
export function bookSubtitle(card: Card, pricesHidden = false) {
  return priceNote(card[0]!, pricesHidden) || undefined;
}

// a card's mark for someone with the series on their shelf: "yours" when
// every volume on it is theirs, "next" when it holds the next one they need
export function markOf(
  card: Card,
  mine: ShelfMatch,
  // the next volume they need; undefined when there's none
  next: number | undefined,
) {
  const isTheirs = (volume: number) =>
    Boolean(mine) &&
    volume >= 1 &&
    Number.isInteger(volume) &&
    owns(mine!, volume);
  if (card.every((v) => isTheirs(v.volume))) return "yours" as const;
  if (card.some((v) => v.volume === next)) return "next" as const;
  return undefined;
}

// whole volumes below the newest that no catalog lists yet (they're looked
// up a few a day): said on the page, so the list and its cost never pass for
// complete
export function unlistedNumbers(volumes: SeriesVolume[]) {
  const listed = new Set(volumes.map((v) => v.volume));
  const newestListed = Math.max(0, ...volumes.map((v) => v.volume));
  const unlisted: number[] = [];
  for (let number = 1; number <= newestListed; number++)
    if (!listed.has(number)) unlisted.push(number);
  return unlisted;
}

// the volumes on one page of the list, by volume number (so gaps in the
// catalog don't skew the pages). The first page takes vol. 0 and below too
export function volumesOnPage(volumes: SeriesVolume[], pageIndex: number) {
  const first = pageIndex * PAGE_SIZE + 1;
  const last = first + PAGE_SIZE - 1;
  return volumes.filter((v) => {
    const isBeforeTheFirst = pageIndex === 0 && v.volume < 1;
    return (v.volume >= first || isBeforeTheFirst) && v.volume <= last;
  });
}

// what the cost box's "See stores" lists: each book once, as its
// total counts it (one holding vols. 1 and 2 is one copy to buy)
export function booksToGet(
  volumes: Pick<SeriesVolume, "isbn13" | "volume" | "title" | "coverUrl">[],
): ToGet[] {
  const held = new Map<string, number[]>();
  for (const v of volumes)
    held.set(v.isbn13, [...(held.get(v.isbn13) ?? []), v.volume]);
  return [...held].map(([isbn13, numbers]) => {
    const { title, coverUrl } = volumes.find((v) => v.isbn13 === isbn13)!;
    const corner =
      numbers.length > 2
        ? `${numbers[0]}–${numbers.at(-1)}`
        : numbers.join(" & ");
    return {
      isbn13,
      label: `${numbers.length > 1 ? "Vols." : "Vol."} ${corner}`,
      corner,
      title,
      coverUrl,
    };
  });
}

// the same for an edition's books; one no catalog lists has nothing to open
export const editionToGet = (books: EditionBook[]): ToGet[] =>
  books.flatMap((b) =>
    b.isbn13
      ? {
          isbn13: b.isbn13,
          label: `Book ${b.number}`,
          corner: String(b.number),
          title: b.title ?? "",
          coverUrl: `/api/prices/cover/${b.isbn13}`,
        }
      : [],
  );

// an edition's books used, by the same rule as a series' singles
export const editionUsed = (books: EditionBook[]) =>
  usedCopies(
    books.map((b) => ({
      usedCents: b.usedCents ?? null,
      usedCheckedAt: b.usedCheckedAt,
      isbn13: b.isbn13 ?? undefined,
    })),
  );

// the cheaper edition's books in the singles' place, and the volumes it
// doesn't hold, which say "Vol." on their corner beside its book numbers
export function editionWay(
  way: CheaperWay,
  // the singles it's weighed against
  singles: Pick<
    SeriesVolume,
    "isbn13" | "volume" | "title" | "coverUrl" | "knownPriceCents"
  >[],
) {
  const rest = new Set(way.rest);
  return {
    books: [
      ...editionToGet(way.books).map((b) => ({
        ...b,
        label: `${way.line.label} ${b.corner}`,
      })),
      ...booksToGet(singles.filter((v) => rest.has(v.volume))).map((b) => ({
        ...b,
        corner: b.label,
      })),
    ],
    unlisted: way.books
      .filter((b) => !b.isbn13)
      .map((b) => `${way.line.label} ${b.number}`),
    first: !enoughPriced(
      singles.filter((v) => v.knownPriceCents != null).length,
      singles.length,
    ),
  };
}

// prices just checked with the stores, by ISBN: new, used or both, null when
// there's none any more (useStores.ts)
export type Checked = Record<
  string,
  { new?: number | null; used?: number | null }
>;
export const addChecked = (before: Checked, found: Checked): Checked => ({
  ...before,
  ...Object.fromEntries(
    Object.entries(found).map(([isbn, now]) => [
      isbn,
      { ...before[isbn], ...now },
    ]),
  ),
});

// the page's volumes, or an edition's books, at those prices
export const pricedNow = <
  T extends {
    isbn13?: string | null;
    knownPriceCents?: number | null;
    usedCents?: number | null;
  },
>(
  books: T[],
  checked: Checked,
  now = new Date().toISOString(),
): T[] =>
  books.map((book) => {
    const found = book.isbn13 ? checked[book.isbn13] : undefined;
    if (!found) return book;
    return {
      ...book,
      ...(found.new !== undefined && {
        knownPriceCents: found.new,
        knownCheckedAt: now,
      }),
      ...(found.used !== undefined && {
        usedCents: found.used,
        usedCheckedAt: now,
      }),
    };
  });
