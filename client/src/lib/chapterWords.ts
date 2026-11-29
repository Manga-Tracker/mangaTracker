// How a volume and a chapter are said together, for someone reading by the
// chapter with no books, so it's plain why that book is next: the buy box's
// "Vol. 5" over "ch. 34–42", the New card's "Read up to ch. 38 · vol. 5 has
// ch. 34–42" (the newest volume, whose end isn't known yet: "ch. 213 on").
// Pure, so the server's tests can load it.

export type ChapterRange = { from: number; to: number | null };

// "ch. 34–42", "ch. 213 on". In whole chapters (half ones aren't counted):
// a volume starting at ch. 66.7 holds ch. 66 in the one before it, so a
// start rounds up and an end that runs to a part chapter rounds up too
export const chaptersText = (range: ChapterRange) => {
  const from = Math.ceil(range.from);
  if (range.to == null) return `ch. ${from} on`;
  const to = Math.ceil(range.to);
  // (a volume of only a part chapter: just where it starts)
  return to <= from ? `ch. ${from}` : `ch. ${from}–${to}`;
};

// reading by the chapter, with no books and no volume read: their place is a
// chapter, so a card says it in chapters
export const readsByChapterOnly = (m: {
  bookmark: number | null;
  volumesOwned: number | null;
  readVolume?: number | null;
  ownedList?: number[] | null;
}) =>
  Boolean(m.bookmark) &&
  !m.volumesOwned &&
  !m.readVolume &&
  !m.ownedList?.length;

// chapters out that no volume holds yet, in whole ones: "Ch. 72–74 are
// out" (with ch. 74.5 out too). The New tab's list, web and app
export function chaptersOutText(range: { from: number; to: number }) {
  const n = (x: number) => x.toLocaleString("en-US");
  const from = Math.ceil(range.from);
  const to = Math.floor(range.to);
  // only a part chapter out past the books (an extra, ch. 66.5): no whole
  // chapter is, so nothing is said
  if (to < from) return null;
  return from === to
    ? `Ch. ${n(from)} is out`
    : `Ch. ${n(from)}–${n(to)} are out`;
}
