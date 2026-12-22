// One scanned book on the scanner's screen, the website's and the app's: what's
// known of it, and what to say. A book is checked first and saves nothing (`check`); added from there,
// or by Rapid add, it also has what that did to the shelf (`result`)
import type { CheckResult, ScanResult, Why } from "./scan";
import { canAdd, verdictWords } from "./scanCheck";
import { scanInside, scannedVolumes, scanTitle } from "./scanWords";
import type { Tone } from "./scanLook";

// one that failed, or was undone: scanned again, it makes way
export const isOver = (row: ScanRow) =>
  Boolean(row.undone) || (row.result ?? row.check)?.kind === "failed";

export type ScanRow = {
  key: number;
  isbn: string;
  check?: CheckResult;
  result?: ScanResult;
  // being added, or put on the To buy list, right now
  busy?: "shelf" | "toBuy";
  // what went wrong with the last of those
  problem?: string;
  // put on the To buy list from here
  wanted?: boolean;
  // taken back off the shelf, with no check to go back to
  undone?: boolean;
};

// what stopped an add, when trying again wouldn't help (lib/scan.ts Why)
const STOPPED: Record<Why, { title: string; line: string; next: Action[] }> = {
  scans: {
    title: "Out of scans",
    line: "You're out of scans. You can still check books, or add one by its title.",
    next: ["byTitle"],
  },
  series: {
    title: "Your shelf is full",
    line: "Your shelf has all the series it can hold. Volumes of those can still be added.",
    next: [],
  },
  signedOut: {
    title: "You're signed out",
    line: "Sign in again to check your shelf.",
    next: [],
  },
  takenOff: {
    title: "That didn't save",
    line: "It came off your shelf and the fix didn't go on. Try it again.",
    next: ["retry"],
  },
};
export const whyNot = (why: Why | undefined) =>
  why ? STOPPED[why].line : "That didn't save. Try again.";

// on the shelf because of this scan
export const landed = (row: ScanRow) =>
  !row.undone &&
  (row.result?.kind === "marked" || row.result?.kind === "added");

export type Action =
  | "add"
  | "toBuy"
  | "undo"
  | "which"
  | "retry"
  | "byTitle"
  // quiet: the scanner got the book wrong
  | "fix";

export type Said = {
  tone: Tone;
  // the book: "Vagabond · VIZBIG 11"
  name: string;
  // the answer, big, and a line under it
  title: string;
  line: string;
  // the same answer, short, for the list
  note: string;
  actions: Action[];
};

// what to say of one scan. `onToBuy`: it's on their To buy list. Null while
// it's still being looked up
// `toBuy` false: no To buy at all (prices hidden), no button and no word of it
export function saidOf(
  row: ScanRow,
  onList = false,
  toBuy = true,
): Said | null {
  const onToBuy = toBuy && onList;
  const { check } = row;
  const result = row.result ?? (check?.kind === "checked" ? undefined : check);
  if (!result && !check) return null;

  if (!result && check?.kind === "checked") {
    const { verdict, book } = check;
    const { title, line } = verdictWords(verdict, check.name, onToBuy);
    const addable = canAdd(verdict);
    return {
      tone: verdict.kind === "ordered" ? "coming" : addable ? "new" : "yours",
      name: scanTitle(check.name, book),
      title,
      line,
      note:
        (onToBuy && verdict.kind === "none" ? "On your To buy list" : title) +
        scanInside(book),
      actions: [
        ...(addable ? (["add"] as const) : []),
        ...(toBuy && addable && !onToBuy && !verdict.onTheWay
          ? (["toBuy"] as const)
          : []),
        "fix",
      ],
    };
  }
  if (!result) return null;

  if (result.kind === "unknown")
    return {
      tone: "bad",
      name: result.isbn,
      title: "Couldn't find it",
      line: "You might still have it, so check your shelf first.",
      note: "Couldn't find this one",
      actions: ["byTitle"],
    };
  if (result.kind === "failed" && result.why) {
    const { title, line, next } = STOPPED[result.why];
    return {
      tone: "bad",
      name: result.isbn,
      title,
      line,
      note: title,
      actions: next,
    };
  }
  if (result.kind === "failed") {
    const saving = row.result !== undefined;
    return {
      tone: "bad",
      name: result.isbn,
      title: saving ? "That didn't save" : "Couldn't check",
      line: saving
        ? "Nothing was added. Try it again."
        : "No answer came back, so we can't tell if you have it.",
      note: saving ? "That didn't save" : "Couldn't check",
      actions: ["retry"],
    };
  }

  const name = scanTitle(result.name, result.book);
  if (result.kind === "unsure")
    return {
      tone: "new",
      name,
      title: "Not sure",
      line: "We don't know which volumes are in this book.",
      note: "Which volumes are in this book?",
      actions: ["which"],
    };
  if (row.undone)
    return {
      tone: "new",
      name,
      title: "Taken back off",
      line: "It isn't on your shelf any more.",
      note: "Undone",
      actions: [],
    };
  if (result.kind === "already")
    return {
      tone: "yours",
      name,
      title: "Already yours",
      line: `It was on your shelf before this scan${scanInside(result.book)}.`,
      note: `Already yours${scanInside(result.book)}`,
      actions: ["fix"],
    };
  const volumes = scannedVolumes(result.book.volumes);
  return {
    tone: "added",
    name,
    title: "On your shelf",
    line:
      result.kind === "added"
        ? `The series is on your shelf now, with ${volumes}.`
        : `${volumes.charAt(0).toUpperCase() + volumes.slice(1)} ${result.book.volumes.length === 1 ? "is" : "are"} marked yours now.`,
    note:
      result.kind === "added"
        ? `Added to your shelf with ${volumes}`
        : `Marked yours${scanInside(result.book)}`,
    actions: ["undo", "fix"],
  };
}
