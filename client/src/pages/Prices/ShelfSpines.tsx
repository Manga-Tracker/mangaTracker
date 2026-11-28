// A series on their shelf, under its genres on its price page: a little
// shelf of spines, theirs inked in, and how many volumes that is. Looked at
// as an edition (the Editions tab), its spines are that edition's books,
// laid out by the same rules as their shelf (lib/editionShelf.ts slotsOf): a
// 3-in-1 a wide spine. Only a book of that edition they've recorded is in
// the accent; volumes they own some other way are plain ink, so a mixed
// shelf never reads as more of this edition than they have. A click opens
// the series on their shelf. The app's own is components/prices/OnShelfChip
import { NavLink } from "react-router";
import type { OwnedBook } from "../../lib/books";
import { isSameBook, type EditionLine } from "../../lib/editions";
import { shareOwned, slotsOf, type Slot } from "../../lib/editionShelf";
import { todayOf } from "../../lib/editionNews";

// a single volume's spine, and the room between spines, in pixels
const SPINE = 5;
const GAP = 2;
// the inks the spines take in turn, as books on a real shelf differ
const INKS = ["bg-accent", "bg-ink", "bg-award-market"] as const;
// spines a little uneven in height, as books are
const heightOf = (n: number) => 17 + ((n * 7) % 6);

export default function ShelfSpines({
  mangaId,
  total,
  owned,
  line = null,
  recorded = [],
  withZero = false,
}: {
  mangaId: number;
  // the series' volumes in English: the shelf's length
  total: number;
  owned: number[];
  // the series has a vol. 0 out: counted in the caption too (no spine of
  // its own), so it agrees with the cost box's "N to go"
  withZero?: boolean;
  // the edition being looked at, else null for singles
  line?: EditionLine | null;
  recorded?: OwnedBook[];
}) {
  // nothing out yet (only preorders listed): no shelf to draw
  if (total < 1) return null;
  const slots: Slot[] = line
    ? slotsOf(line, total, todayOf(), recorded)
    : Array.from({ length: total }, (_, i) => ({
        volumes: [i + 1],
        book: null,
      }));
  const isTheirBook = (slot: Slot) =>
    Boolean(
      line &&
      slot.book &&
      recorded.some((had) => isSameBook(had, line, slot.book!)),
    );
  // a long series (One Piece, 113) squeezes its spines to fit the row: each
  // takes its share of the width, the room between them shrinking with it
  const units = slots.reduce((sum, slot) => sum + slot.volumes.length, 0);
  const natural = units * SPINE + (units - 1) * GAP;
  const count = owned.filter(
    (v) => (v >= 1 || (withZero && v === 0)) && v <= total,
  ).length;
  const caption = `${count} of ${total + (withZero ? 1 : 0)} volumes on your shelf`;
  return (
    <NavLink
      to={`/details/${mangaId}`}
      className="group flex w-full flex-col items-start gap-1"
      aria-label={`${caption}. Open it on your shelf`}
      viewTransition
    >
      <span
        aria-hidden
        className="flex items-end border-b-2 border-line pb-px"
        style={{
          width: `min(100%, ${natural}px)`,
          gap: `min(${GAP}px, calc(25% / ${units}))`,
        }}
      >
        {slots.map((slot, i) => {
          const share = shareOwned(slots, owned, i + 1);
          const ink = line
            ? isTheirBook(slot)
              ? "bg-accent"
              : "bg-ink"
            : INKS[i % INKS.length];
          return (
            <span
              key={slot.volumes.join("-")}
              className={`flex flex-col justify-end overflow-hidden ${share === 1 ? ink : "shadow-[inset_0_0_0_1px_var(--line-soft)]"}`}
              style={{
                // its share of the row: a 3-in-1 three times a single
                flex: `${slot.volumes.length} 1 0`,
                minWidth: 0,
                height: heightOf(i) + (slot.book ? 2 : 0),
              }}
            >
              {share > 0 && share < 1 && (
                <span className={ink} style={{ height: `${share * 100}%` }} />
              )}
            </span>
          );
        })}
      </span>
      <span className="font-mono text-[0.78rem] text-ink-soft underline-offset-3 group-hover:underline">
        {caption}
      </span>
    </NavLink>
  );
}
