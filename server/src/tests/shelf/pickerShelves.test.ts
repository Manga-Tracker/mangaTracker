// The add and edit forms' bookcase laid out (client/src/lib/pickerShelves.ts):
// folds of runs they own, and a box set of theirs shut in its own box
import {
  fullRuns,
  isLocked,
  keepShut,
  liveFolds,
  openFold,
  pickerRows,
  shutBoxes,
} from "../../../../client/src/lib/pickerShelves.js";

const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const box = { volumes: Array.from({ length: 21 }, (_, i) => 28 + i) };
const owned = upTo(72);
const folds = fullRuns(owned);

test("a run of five or more folds, wherever it starts; the newest two stay out", () => {
  expect(folds).toEqual([[1, 70]]);
  // four in a row is too few; a gap ends a run
  expect(fullRuns([1, 2, 3, 4, 9, 10, 11, 12, 13, 14, 20, 21])).toEqual([
    [9, 14],
  ]);
  expect(fullRuns(upTo(6))).toEqual([]);
});

test("a box set shut: its own row, the folds cut either side of it", () => {
  const shut = shutBoxes([box], owned, []);
  expect(shut).toEqual([box]);
  expect(liveFolds(folds, [box])).toEqual([
    [1, 27],
    [49, 70],
  ]);
  expect(
    pickerRows(72, folds, [box], shut).map((r) => [r.kind, r.from, r.to]),
  ).toEqual([
    ["fold", 1, 27],
    ["box", 28, 48],
    ["fold", 49, 70],
    ["spines", 71, 72],
  ]);
});

test("opened, it's its volumes, ten to a shelf, still never folded", () => {
  const shut = shutBoxes([box], owned, ["28-48"]);
  expect(shut).toEqual([]);
  const rows = pickerRows(72, folds, [box], shut);
  expect(
    rows.filter((r) => r.kind === "spines").map((r) => [r.from, r.to]),
  ).toEqual([
    [28, 37],
    [38, 47],
    [48, 48],
    [71, 72],
  ]);
  // opening a fold piece opens the run it came from
  expect(openFold(folds, [1, 27])).toEqual([]);
});

test("shut, a slide and Up to vol. leave it whole; Clear doesn't", () => {
  const shut = shutBoxes([box], owned, []);
  expect(isLocked(30, folds, [box], shut)).toBe(true);
  expect(isLocked(25, folds, [box], shut)).toBe(true);
  expect(isLocked(10, folds, [box], shut)).toBe(true);
  // their newest stays a tap away
  expect(isLocked(72, folds, [box], shut)).toBe(false);
  // "Up to vol." 20: the box's volumes stay ticked
  expect(keepShut(upTo(20), shut)).toEqual([...upTo(20), ...box.volumes]);
  // Clear opens every box set (the picker's own step): nothing stays shut,
  // and with its volumes gone it isn't one
  expect(shutBoxes([box], [], [])).toEqual([]);
  expect(shutBoxes([box], upTo(72), ["28-48"])).toEqual([]);
});

test("one they own part of is never shut", () => {
  const part = owned.filter((v) => v !== 30);
  expect(shutBoxes([box], part, [])).toEqual([]);
});
