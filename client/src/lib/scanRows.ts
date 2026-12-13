// One scanned book on the scanner's screen, the website's and the app's: what's
// known of it, and what to say. A book is checked first and saves nothing (`check`); added from there,
// or by Rapid add, it also has what that did to the shelf (`result`)
import type { CheckResult, ScanResult } from "./scan";
import { canAdd, verdictWords } from "./scanCheck";
import { scanInside, scannedVolumes, scanTitle } from "./scanWords";
import type { Tone } from "./scanLook";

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

// a free account with all its scans used: only adding uses them
export const OUT_OF_SCANS =
  "You're out of scans. You can still check books, or add one by its title.";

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
export function saidOf(row: ScanRow, onToBuy = false): Said | null {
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
        ...(addable && !onToBuy && !verdict.onTheWay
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
  if (result.kind === "failed" && result.full)
    return {
      tone: "bad",
      name: result.isbn,
      title: "Out of scans",
      line: OUT_OF_SCANS,
      note: "Out of scans",
      actions: ["byTitle"],
    };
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
