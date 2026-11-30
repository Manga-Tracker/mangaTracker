// The details page's shelf of volumes (components/volumeShelf): every volume of
// the series in one row of fixed size, theirs standing in ink. When the books
// are too thin to read, the ones near the pointer grow like a magnifier: the
// one pointed at reaches full size where it sits, and the books towards each
// end squeeze up to make room, so the row still fills the shelf exactly, ends
// included. Pure, so the server's Jest can test it.

// a book at full size, as on the add form's picker
export const BOOK = 22;
// a box set stands this much wider than a book, so its run name ("Box
// set") has room over it and its range ("28–48") on its spine, even with
// the shelf at rest and every book drawn thin
export const BOX_EXTRA = 40;
// a short shelf's books grow this much past full size to fill more of the
// room (a long one's are squeezed below it anyway, so never grow)
export const SHORT_GROW = 1.5;
// a series that's one box set and nothing else: the box drawn this wide,
// the whole of its shelf
export const LONE_BOX = 140;

// how much bigger than 16px the page's text is: 1 on phones and laptops,
// 1.125 or 1.25 on tablets (index.css), where the books grow with it
export const pageScale = () =>
  parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
// how many neighbours grow with it
const SPREAD = 2.6;
// a mouse hits a book this wide without help: one click ticks it
export const TAPPABLE = 14;
// a finger needs it wider. Thinner than this on a touch screen and the
// shelf shows a page of full-size books instead (it was 14 for both, which
// left a 22-volume series on a phone as one strip of 14px books)
export const FINGER_TAPPABLE = 20;
// wide enough for its number, and for room between books
export const NUMBERED = 15;
export const SPACED = 5;

// squeezes books into `room` px, keeping each at least `thinnest` wide
function squeeze(widths: number[], room: number, thinnest: number) {
  const floor = widths.length * thinnest;
  const have = widths.reduce((a, b) => a + b, 0);
  if (have <= room || have <= floor) return widths;
  const k = Math.max(0, room - floor) / (have - floor);
  return widths.map((w) => thinnest + (w - thinnest) * k);
}

// each book's width. `aimed` is where the pointer is, counted in resting books
// from the left (0 to total); null is resting. The book aimed at grows to
// full size right where it sits at rest, its neighbours less, and the books
// between it and each end are squeezed to make room, so the row always fills
// the shelf exactly: nothing moves under the pointer, and the first and last
// volumes never leave the shelf
export function bookWidths(
  total: number,
  width: number,
  aimed: number | null,
  // a book at full size: an edition's books are thicker than a volume
  full = BOOK,
): number[] {
  const BOOK = full;
  const base = Math.min(BOOK, width / total);
  if (aimed == null || base >= BOOK) return Array(total).fill(base);
  const grown = Array.from(
    { length: total },
    (_, i) =>
      base + (BOOK - base) * Math.exp(-(((i + 0.5 - aimed) / SPREAD) ** 2)),
  );
  // squeezed books stay a sliver, and all of them still fit beside a full one
  const thinnest = Math.max(0, Math.min(1, base, (width - BOOK) / (total - 1)));
  const k = Math.min(total - 1, Math.max(0, Math.floor(aimed)));
  const into = aimed - k;
  const own = grown[k]!;
  const left = grown.slice(0, k);
  const right = grown.slice(k + 1);
  // room either side of the aimed book, keeping the aimed point where it was
  // (or as near as the ends allow)
  const at = aimed * base;
  let leftRoom = Math.max(left.length * thinnest, at - into * own);
  const rightRoom = Math.max(right.length * thinnest, width - leftRoom - own);
  // near the right end there may not be room: the left side gives it up
  leftRoom = width - own - rightRoom;
  return [
    ...squeeze(left, leftRoom, thinnest),
    own,
    ...squeeze(right, rightRoom, thinnest),
  ];
}

// the pointer's x on the shelf, in resting books
export const aimAt = (x: number, total: number, width: number, full = BOOK) =>
  Math.min(total - 0.001, Math.max(0, x / Math.min(full, width / total)));

// the book (1 to total) at x on the shelf, as laid out; null past the end
export function bookAt(widths: number[], x: number): number | null {
  if (x < 0) return null;
  let edge = 0;
  for (let i = 0; i < widths.length; i++) {
    edge += widths[i]!;
    if (x < edge) return i + 1;
  }
  return null;
}
