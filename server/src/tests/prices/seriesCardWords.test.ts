// The words under a series page's volume cards
// (client/src/pages/Prices/seriesPageRules.ts), with prices shown and
// hidden: hidden, no "See price", and a coming book isn't a preorder
import {
  bookSubtitle,
  oneVolumeSubtitle,
} from "../../../../client/src/pages/Prices/seriesPageRules.js";
import type { SeriesVolume } from "../../../../client/src/lib/types.js";

const vol = (over: Partial<SeriesVolume> = {}): SeriesVolume => ({
  isbn13: "9780000000001",
  title: "X, Vol. 1",
  volume: 1,
  coverUrl: "",
  knownPriceCents: null,
  ...over,
});

test("no price known: 'See price' only while prices show", () => {
  expect(oneVolumeSubtitle(vol())).toBe("See price");
  expect(oneVolumeSubtitle(vol(), true)).toBeUndefined();
  // a price known: nothing either way
  expect(oneVolumeSubtitle(vol({ knownPriceCents: 999 }))).toBeUndefined();
});

test("a coming book: a preorder, or with prices hidden not out yet", () => {
  const coming = vol({ published: "2099-03-30" });
  expect(oneVolumeSubtitle(coming)).toMatch(/^Preorder · out /);
  expect(oneVolumeSubtitle(coming, true)).toMatch(/^Not out yet · /);
  expect(oneVolumeSubtitle(coming, true)).not.toMatch(/Preorder/);
});

test("a book of several volumes keeps its volumes, drops 'See price'", () => {
  const inBook = { book: 1, from: 1, to: 2 };
  const card = [vol({ inBook }), vol({ volume: 2, inBook })];
  expect(bookSubtitle(card)).toBe("Vols. 1 & 2 in one book · See price");
  expect(bookSubtitle(card, true)).toBe("Vols. 1 & 2 in one book");
});
