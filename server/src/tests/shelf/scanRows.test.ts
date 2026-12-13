// What the scanner says and offers for each scan (client lib/scanRows.ts),
// on the website and in the app
import type { ScannedBook } from "../../../../client/src/lib/types.js";
import { saidOf, type ScanRow } from "../../../../client/src/lib/scanRows.js";
import { verdictOf } from "../../../../client/src/lib/scanCheck.js";

const book: ScannedBook = {
  isbn13: "9781421533384",
  title: "Slam Dunk, Vol. 31",
  volume: 31,
  volumes: [31],
  series: "Slam Dunk",
  shelfName: "Slam Dunk",
  lightNovel: false,
  coverUrl: null,
};
const row = (more: Partial<ScanRow>): ScanRow => ({
  key: 1,
  isbn: book.isbn13,
  ...more,
});
const checked = (ownedList: number[], orderedList: number[] = []) =>
  row({
    check: {
      kind: "checked",
      book,
      name: "Slam Dunk",
      verdict: verdictOf(book, { volumesOwned: null, ownedList, orderedList }),
    },
  });
const offers = (r: ScanRow, onToBuy = false) => saidOf(r, onToBuy)?.actions;

test("still being looked up: nothing is said", () => {
  expect(saidOf(row({}))).toBeNull();
});

test("adding is offered only for what isn't theirs or on its way", () => {
  expect(offers(checked([1]))).toEqual(["add", "toBuy", "fix"]);
  expect(offers(checked([1]), true)).toEqual(["add", "fix"]);
  expect(offers(checked([1, 31]))).toEqual(["fix"]);
  expect(offers(checked([1], [31]))).toEqual(["fix"]);
});

test("no answer, and no scans left, are never said as not having it", () => {
  const failed = { kind: "failed", isbn: book.isbn13 } as const;
  expect(saidOf(row({ check: failed }))?.title).toBe("Couldn't check");
  expect(saidOf(row({ result: failed }))?.title).toBe("That didn't save");
  expect(saidOf(row({ result: { ...failed, why: "scans" } }))).toMatchObject({
    title: "Out of scans",
    actions: ["byTitle"],
  });
});

test("on the shelf from this scan: undone or put right from there", () => {
  const undo = async () => {};
  const result = {
    kind: "marked",
    book,
    name: "Slam Dunk",
    id: 1,
    undo,
  } as const;
  const said = saidOf({ ...checked([1]), result });
  expect(said?.line).toBe("Vol. 31 is marked yours now.");
  expect(said?.actions).toEqual(["undo", "fix"]);
  expect(offers(row({ result, undone: true }))).toEqual([]);
});
