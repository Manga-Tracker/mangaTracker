// Small pure rules of the details page (tested: detailsWords.test.ts)
import { formatCents } from "../../lib/prices";

// A title too long to sit beside the shelf's spines in two lines, in the
// room it has there (18rem). Measured in the page: a letter of it is near
// 1.55rem wide at its full size, so half the title is 0.78rem a letter, and
// a little over for where the words break. Such a title takes the row, the
// tags and the spines under it; "Berserk", "Fullmetal Alchemist" stay
// beside the spines
const BESIDE_REM = 18;
const REM_A_LETTER = 0.84;
export const isLongTitle = (name: string) =>
  Math.round(name.trim().length * REM_A_LETTER) > BESIDE_REM;

type Priced = { knownPriceCents?: number | null; usedCents?: number | null };

// the price a ticket in "The books" shows: the new one, else the used one
// we know (the price alone: the ticket has no room for more, and its page
// says which it is). The folded line says the same one
export const shownCents = (v: Priced) =>
  v.knownPriceCents ?? v.usedCents ?? null;

// a volume's ticket: that price, else a nudge to check
export const volumePrice = (v: Priced) => {
  const cents = shownCents(v);
  return cents != null ? formatCents(cents) : "check price";
};

// an edition's book: the same, or (the catalog has no ISBN for it, so it
// has no page to check on) to look for it
export const bookPrice = (book: Priced & { isbn13: string | null }) =>
  book.isbn13 || shownCents(book) != null ? volumePrice(book) : "find it";
