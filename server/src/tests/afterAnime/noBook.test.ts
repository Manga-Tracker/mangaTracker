// Why a season of an After the anime page has no book to point at
// (client/src/pages/AfterAnime/bookFor.ts noBook, listStateOf), the one rule
// the web page and the app both use. Only a whole list may say a volume
// isn't out in English
import {
  listStateOf,
  noBook,
} from "../../../../client/src/pages/AfterAnime/bookFor.js";
import type { AnimeStop } from "../../../../client/src/lib/afterAnimeText.js";
import type { SeriesVolume } from "../../../../client/src/lib/types.js";

const stop = (over: Partial<AnimeStop> = {}): AnimeStop => ({
  label: "Season 1",
  endVolume: 5,
  endChapter: 40,
  endsMidChapter: false,
  nextChapter: 41,
  nextVolume: 6,
  note: "",
  corrected: false,
  coversAll: false,
  ...over,
});
const vol = (volume: number): SeriesVolume => ({
  isbn13: `97800000000${String(volume).padStart(2, "0")}`,
  title: `X, Vol. ${volume}`,
  volume,
  coverUrl: "",
  knownPriceCents: null,
});
const upTo = (n: number) => Array.from({ length: n }, (_, i) => vol(i + 1));

test("how far a list can be trusted", () => {
  expect(listStateOf(true, null)).toBe("loading");
  expect(listStateOf(false, null)).toBe("failed");
  expect(listStateOf(false, { incomplete: true })).toBe("partial");
  expect(listStateOf(false, { incomplete: false })).toBe("whole");
  expect(listStateOf(false, {})).toBe("whole");
});

test("a book to point at: no reason", () => {
  expect(noBook(stop(), upTo(10), "whole")).toBeNull();
});

test("the anime told it all, or no volume on record", () => {
  expect(noBook(stop({ coversAll: true }), upTo(10), "whole")).toBe(
    "coversAll",
  );
  // Solo Leveling: a chapter, no volume
  const byChapter = stop({ endVolume: null, nextVolume: null });
  expect(noBook(byChapter, upTo(10), "whole")).toBe("unknown");
  expect(noBook(byChapter, null, "failed")).toBe("unknown");
});

test("not out in English: only when the whole list ends before it", () => {
  expect(noBook(stop(), upTo(5), "whole")).toBe("notOut");
  // a list that failed, came back short, or isn't in yet says nothing
  expect(noBook(stop(), null, "failed")).toBeNull();
  expect(noBook(stop(), null, "loading")).toBeNull();
  expect(noBook(stop(), upTo(5), "partial")).toBeNull();
});

test("a gap in the list: out, only missing from it", () => {
  // Attack on Titan: vols. 22 and 24 listed, 23 not
  const gap = upTo(10).filter((v) => v.volume !== 6);
  expect(noBook(stop(), gap, "whole")).toBe("unlisted");
  // a book of two after it counts as later
  const books = [
    ...upTo(5),
    { ...vol(7), inBook: { book: 4, from: 7, to: 8 } },
  ];
  expect(noBook(stop(), books, "whole")).toBe("unlisted");
});
