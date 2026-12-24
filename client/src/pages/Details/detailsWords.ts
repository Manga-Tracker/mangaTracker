// Small pure rules of the details page (tested: detailsWords.test.ts)
import { formatCents } from "../../lib/prices";

// The room a long title asks for beside the shelf's spines: enough to sit
// in about two lines (a letter of it is near half its size wide, and it's
// set at up to 3.4rem). When that and the spines don't fit one row, the
// title takes the row and the spines go under it. Nothing for a title that
// sits in two lines in the room it always had ("Berserk", "Jujutsu
// Kaisen"): that one stays beside the spines, which give way to it
const USUAL_REM = 18;
export const titleRoom = (name: string) => {
  const rem = Math.round((name.trim().length / 2) * 1.7);
  return rem > USUAL_REM ? `${rem}rem` : null;
};

// a volume's ticket in "The books": its new price, else the used one we
// know (the price alone: the ticket has no room for more, and its page says
// which it is), else a nudge to check
export const volumePrice = (v: {
  knownPriceCents?: number | null;
  usedCents?: number | null;
}) => {
  if (v.knownPriceCents != null) return formatCents(v.knownPriceCents);
  if (v.usedCents != null) return formatCents(v.usedCents);
  return "check price";
};
