// The add and edit forms' bookcase (components/volumePicker/VolumePicker.tsx,
// and the app's own picker), laid out in rows: spines ten to a shelf, and
// what's shut in a box. Pure, so both pickers share it and the server's
// Jest can test it. Two things shut:
//   a fold     a run of volumes they own, five or more in a row, wherever
//              it starts ("Vols. 1–27"), so what still matters isn't rows
//              down. Their newest two stay out as spines: the one they most
//              likely just changed is a tap away. Worked out as the page
//              opens or "Up to vol." is typed, never as they tap
//   a box set  one of theirs (editionShelf.ts theirBoxSets): "Box set 28–48"
// Shut, either is locked: a slide, a shift-click or "Up to vol." passes it
// by, so nothing in it is taken off by accident. Opening it, or Clear, is
// the way in. A box set opened is its volumes, to untick one by one.

// spines to a shelf
export const SHELF = 10;
// the fewest volumes in a row that fold
export const FOLD_LEAST = 5;
// their newest volumes, kept out of any fold
const KEEP_OUT = 2;

// a run of volumes they own, as [first, last] volume
export type Run = [number, number];
// a box set of theirs: the volumes it holds
export type PickerBox = { volumes: number[] };

export type PickerRow =
  | { kind: "fold"; run: Run; from: number; to: number }
  | { kind: "box"; box: PickerBox; from: number; to: number }
  | { kind: "spines"; from: number; to: number };

// runs of whole volumes in a row, FOLD_LEAST or more long
const runsOf = (volumes: number[]): Run[] => {
  const runs: Run[] = [];
  let from: number | null = null;
  let last = 0;
  for (const v of volumes) {
    if (from != null && v !== last + 1) {
      if (last - from + 1 >= FOLD_LEAST) runs.push([from, last]);
      from = null;
    }
    from ??= v;
    last = v;
  }
  if (from != null && last - from + 1 >= FOLD_LEAST) runs.push([from, last]);
  return runs;
};

// the runs they own to fold, their newest two left out
export function fullRuns(list: number[]): Run[] {
  const whole = [...new Set(list)]
    .filter((v) => Number.isInteger(v) && v >= 1)
    .sort((a, b) => a - b);
  return runsOf(whole.slice(0, Math.max(0, whole.length - KEEP_OUT)));
}

const firstOf = (box: PickerBox) => Math.min(...box.volumes);
const lastOf = (box: PickerBox) => Math.max(...box.volumes);
// a box set's name in the picker's own state: "28-48"
export const boxKey = (box: PickerBox) => `${firstOf(box)}-${lastOf(box)}`;

// the box sets shut: theirs, not opened, and every volume still ticked
export const shutBoxes = <T extends PickerBox>(
  boxes: T[],
  owned: number[],
  opened: string[],
): T[] => {
  const have = new Set(owned);
  return boxes.filter(
    (box) =>
      box.volumes.length > 1 &&
      !opened.includes(boxKey(box)) &&
      box.volumes.every((v) => have.has(v)),
  );
};

const runFrom = (run: Run) => run[0];
const runTo = (run: Run) => run[1];

// The folds still shut: a fold never takes in a box set's volume, shut or
// opened (the box set is the box there, and opened it's to be seen). A fold
// around one is cut either side of it, a piece still FOLD_LEAST long staying
// folded (1–27 before the box set 28–48)
export function liveFolds(folds: Run[], boxes: PickerBox[]): Run[] {
  const boxed = new Set(boxes.flatMap((box) => box.volumes));
  return folds.flatMap(([first, last]) => {
    const free: number[] = [];
    for (let v = first; v <= last; v++) if (!boxed.has(v)) free.push(v);
    return runsOf(free);
  });
}

// opening a fold: the whole run it's a piece of opens
export const openFold = (folds: Run[], piece: Run) =>
  folds.filter((run) => !(run[0] <= piece[0] && piece[1] <= run[1]));

// whether a volume is shut away: a slide or "Up to vol." leaves it be.
// `boxes`: their box sets; `shut`: those not opened (shutBoxes)
export const isLocked = (
  v: number,
  folds: Run[],
  boxes: PickerBox[],
  shut: PickerBox[],
) =>
  liveFolds(folds, boxes).some((run) => v >= runFrom(run) && v <= runTo(run)) ||
  shut.some((box) => box.volumes.includes(v));

// "Up to vol." typed: a shut box set's volumes stay ticked, whatever the
// number (typing 30 never takes 31-48 out of their box)
export const keepShut = (list: number[], shut: PickerBox[]) =>
  [...new Set([...list, ...shut.flatMap((box) => box.volumes)])].sort(
    (a, b) => a - b,
  );

// The bookcase's rows, for `count` spines: a fold, a box set, or a shelf's
// spines (cut where a box set starts or ends in it)
export function pickerRows(
  count: number,
  folds: Run[],
  boxes: PickerBox[],
  shut: PickerBox[],
): PickerRow[] {
  const live = liveFolds(folds, boxes);
  const rows: PickerRow[] = [];
  let from: number | null = null;
  const endSpines = (to: number) => {
    if (from != null && to >= from) rows.push({ kind: "spines", from, to });
    from = null;
  };
  for (let v = 1; v <= count; v++) {
    const run = live.find((r) => runFrom(r) === v);
    if (run) {
      endSpines(v - 1);
      rows.push({ kind: "fold", run, from: runFrom(run), to: runTo(run) });
      v = runTo(run);
      continue;
    }
    const box = shut.find((b) => firstOf(b) === v);
    if (box) {
      endSpines(v - 1);
      rows.push({ kind: "box", box, from: firstOf(box), to: lastOf(box) });
      continue;
    }
    if (shut.some((b) => b.volumes.includes(v))) {
      endSpines(v - 1);
      continue;
    }
    from ??= v;
    // a shelf holds ten (counted from where it starts, after a fold)
    if (v - from + 1 === SHELF) endSpines(v);
  }
  endSpines(count);
  return rows;
}
