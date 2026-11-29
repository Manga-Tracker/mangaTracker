// The Chapters list's books (client/src/lib/chapterShelf.ts): named as the
// reader collects, with their chapters, which are theirs, which is next, and
// where they are said in the same books
import { chapterShelf } from "../../../../client/src/lib/chapterShelf.js";
import {
  chaptersOutText,
  chaptersText,
} from "../../../../client/src/lib/chapterWords.js";
import type { Manga, ReleaseStatus } from "../../../../client/src/lib/types.js";

// twelve chapters a volume: vol. n holds ch. 12n-11 to 12n
const range = (volume: number) => ({
  volume,
  from: volume * 12 - 11,
  to: volume * 12,
});
const single = (volume: number) => ({
  volume,
  label: `Vol. ${volume}`,
  isbn13: `isbn-${volume}`,
  chapters: { from: volume * 12 - 11, to: volume * 12 },
});

// a release answer for someone whose next chapter is in `from`, with
// singles out to `to`
const found = (from: number, to: number, readingVolume: number) =>
  ({
    readingVolume,
    chapterBooks: Array.from({ length: to - from + 1 }, (_, i) =>
      single(from + i),
    ),
    chapterRanges: Array.from({ length: to }, (_, i) => range(i + 1)),
  }) as unknown as ReleaseStatus;

const reader = (over: Partial<Manga>) =>
  ({ bookmark: null, volumesOwned: null, ...over }) as Manga;

test("a singles reader: the books from their next chapter, theirs marked, the first next", () => {
  // on ch. 40 (vol. 4), owning 1-5
  const { rows, place } = chapterShelf(
    reader({ bookmark: 40, volumesOwned: 5 }),
    found(4, 6, 4),
  );
  expect(rows.map((r) => [r.label, r.mine, r.next])).toEqual([
    ["Vol. 4", true, true],
    ["Vol. 5", true, false],
    ["Vol. 6", false, false],
  ]);
  expect(rows[0]!.chapters).toEqual({ from: 37, to: 48 });
  expect(place).toBe("Ch. 40 · Vol. 4");
});

test("finished a volume: the next one is the one to read", () => {
  // on ch. 48, the end of vol. 4: vol. 5 holds ch. 49
  const { rows, place } = chapterShelf(
    reader({ bookmark: 48, ownedList: [1, 2, 3, 4] }),
    found(5, 6, 4),
  );
  expect(rows[0]).toMatchObject({ label: "Vol. 5", mine: false, next: true });
  expect(place).toBe("Ch. 48 · Vol. 4");
});

test("an edition collector: their edition's books, each once, with its chapters", () => {
  const editionPlace = {
    label: "Deluxe",
    read: 2,
    owned: [1, 2],
    books: [
      [1, 2, 3],
      [4, 5, 6],
      [7, 8, 9],
    ],
    bookNumbers: [1, 2, 3],
    toGet: [{ number: 3, isbn13: "deluxe-3", title: null }],
  };
  // on ch. 60 (vol. 5, in Deluxe 2), owning vols. 1-6 as Deluxe 1-2;
  // singles out to vol. 10, past the edition's last book
  const { rows, place } = chapterShelf(
    reader({ bookmark: 60, ownedList: [1, 2, 3, 4, 5, 6], editionPlace }),
    found(5, 10, 5),
  );
  expect(rows.map((r) => [r.label, r.mine, r.next, r.isbn13])).toEqual([
    ["Deluxe 2", true, true, null],
    ["Deluxe 3", false, false, "deluxe-3"],
    // not in a Deluxe yet: the single
    ["Vol. 10", false, false, "isbn-10"],
  ]);
  // the whole book's chapters, from vol. 4's start
  expect(rows[0]!.chapters).toEqual({ from: 37, to: 72 });
  expect(place).toBe("Ch. 60 · Deluxe 2");
});

test("a book whose first volume's chapters aren't known is named without them", () => {
  const editionPlace = {
    label: "VIZBIG",
    read: null,
    owned: null,
    books: [[4, 5, 6]],
    bookNumbers: [2],
  };
  const answer = found(5, 6, 5);
  // only vols. 5 and 6 known
  answer.chapterRanges = [range(5), range(6)];
  const { rows } = chapterShelf(reader({ bookmark: 50, editionPlace }), answer);
  expect(rows[0]).toMatchObject({ label: "VIZBIG 2", chapters: null });
});

test("no volume sure to hold their chapter: just the chapter", () => {
  const answer = found(5, 6, 5);
  answer.readingVolume = null;
  expect(chapterShelf(reader({ bookmark: 50 }), answer).place).toBe("Ch. 50");
});

test("chapters are said whole: a volume starting part way through one rounds up", () => {
  // vol. 13 starts at ch. 66.7, so vol. 12 holds up to ch. 66
  expect(chaptersText({ from: 64, to: 65.7 })).toBe("ch. 64–66");
  expect(chaptersText({ from: 66.7, to: 69 })).toBe("ch. 67–69");
  expect(chaptersText({ from: 213, to: null })).toBe("ch. 213 on");
  // a half chapter out isn't counted
  expect(chaptersOutText({ from: 72, to: 74.5 })).toBe("Ch. 72–74 are out");
  expect(chaptersOutText({ from: 1128, to: 1128 })).toBe("Ch. 1,128 is out");
});

test("nothing backwards and nothing claimed out that isn't", () => {
  // a volume of only a part chapter: just where it starts
  expect(chaptersText({ from: 66.2, to: 65.7 })).toBe("ch. 67");
  // only an extra (ch. 66.5) out past the newest volume, ending at 66
  expect(chaptersOutText({ from: 67, to: 66.5 })).toBeNull();
});

test("a book whose last volume's chapters aren't known is named without them", () => {
  const editionPlace = {
    label: "VIZBIG",
    read: null,
    owned: null,
    books: [[4, 5, 6]],
    bookNumbers: [2],
  };
  const answer = found(4, 6, 4);
  // vol. 6 not known
  answer.chapterRanges = [range(4), range(5)];
  const { rows } = chapterShelf(reader({ bookmark: 40, editionPlace }), answer);
  expect(rows[0]).toMatchObject({ label: "VIZBIG 2", chapters: null });
});
