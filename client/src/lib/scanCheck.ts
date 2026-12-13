// What a scanned book is to someone before anything is saved: theirs already,
// part of it, on its way, or new to them. The scanner's answer, in words
// (lib/scan.ts checkScan asks; the app's scanner and the website's show it).
// Pure, so the two can't disagree and the server's Jest tests it
import { bookName } from "./bookName";
import type { OwnedBook } from "./books";
import { ownedCount, owns } from "./ownedVolumes";
import { scannedVolumes } from "./scanWords";
import type { ScannedBook } from "./types";

type Entry = {
  volumesOwned: number | null;
  ownedList?: number[];
  orderedList?: number[];
};

export type Verdict = {
  //   yours    this very book, or as good as
  //   others   every volume in it, but in other books of theirs
  //   some     part of it
  //   ordered  none of it yet, all of it on its way
  //   none     none of it
  kind: "yours" | "others" | "some" | "ordered" | "none";
  // of its volumes: how many it holds, and the ones they lack
  holds: number;
  missing: number[];
  // all that's missing is on order
  onTheWay: boolean;
  // how many volumes of the series they have; null when it isn't on the shelf
  ofSeries: number | null;
  // the one book of theirs its volumes are in ("VIZBIG 11"); null when they
  // are in several, or single volumes
  inBook: string | null;
};

const nameOf = (b: OwnedBook) =>
  b.label && b.number != null ? bookName(b.label, b.number) : (b.label ?? null);

export function verdictOf(
  book: Pick<ScannedBook, "isbn13" | "volumes" | "edition">,
  // the series on their shelf, if it is
  entry: Entry | null,
  // the books behind it (lib/books.ts); a volume ticked by hand has none
  books: OwnedBook[] = [],
): Verdict {
  const holds = book.volumes.length;
  if (!entry)
    return {
      kind: "none",
      holds,
      missing: book.volumes,
      onTheWay: false,
      ofSeries: null,
      inBook: null,
    };
  const owned = { ...entry, ownedList: entry.ownedList ?? [] };
  const missing = book.volumes.filter((v) => !owns(owned, v));
  const ordered = new Set(entry.orderedList ?? []);
  const onTheWay =
    missing.length > 0 && missing.every((volume) => ordered.has(volume));
  const base = { holds, missing, onTheWay, ofSeries: ownedCount(owned) };
  if (missing.length === holds)
    return { ...base, kind: onTheWay ? "ordered" : "none", inBook: null };
  if (missing.length) return { ...base, kind: "some", inBook: null };
  // every volume is theirs: in this book, or in others?
  const isThisOne = (b: OwnedBook) =>
    b.isbn13
      ? b.isbn13 === book.isbn13
      : b.volumes.join() === book.volumes.join();
  const holding = books.filter((b) =>
    b.volumes.some((v) => book.volumes.includes(v)),
  );
  const inBooks = new Set(holding.flatMap((b) => b.volumes));
  const allRecorded = book.volumes.every((v) => inBooks.has(v));
  // a volume ticked by hand could be in any book, this one too; and another
  // printing of the same single volume is the same to them
  const samePrinting = (b: OwnedBook) =>
    holds === 1 && b.volumes.length === 1 && !book.edition;
  if (!allRecorded || holding.some((b) => isThisOne(b) || samePrinting(b)))
    return { ...base, kind: "yours", inBook: null };
  return {
    ...base,
    kind: "others",
    inBook: holding.length === 1 ? nameOf(holding[0]!) : null,
  };
}

// something in it isn't theirs yet. With every volume theirs, in this book or
// in others, the scanner never offers a double; nor one that's on its way
export const canAdd = (verdict: Verdict) =>
  verdict.kind === "none" || verdict.kind === "some";

// the longest series name a line of the answer says in full; its book's own
// name is right above it
const LONGEST_NAME = 40;
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// the answer, big, and the line under it. `toBuy`: on their To buy list
export function verdictWords(
  verdict: Verdict,
  name: string,
  toBuy = false,
): { title: string; line: string } {
  const series = name.length > LONGEST_NAME ? "this series" : name;
  const { kind, holds, missing, onTheWay, ofSeries, inBook } = verdict;
  if (kind === "yours")
    return {
      title: "Already yours",
      line: `You have ${ofSeries === 1 ? "1 volume" : `${ofSeries} volumes`} of ${series}.`,
    };
  if (kind === "others")
    return holds === 1
      ? {
          title: "Already yours",
          line: inBook
            ? `It's inside your ${inBook}.`
            : "It's inside another book of yours.",
        }
      : {
          title: `You have all ${holds}`,
          line: inBook
            ? `They're in your ${inBook}.`
            : "You have them in other books.",
        };
  if (kind === "some")
    return {
      title: `You have ${holds - missing.length} of these ${holds}`,
      line:
        (onTheWay
          ? `${sentence(scannedVolumes(missing))} ${missing.length === 1 ? "is" : "are"} on the way.`
          : `You're missing ${scannedVolumes(missing)}.`) +
        (toBuy ? " This book is on your To buy list." : ""),
    };
  if (kind === "ordered")
    return { title: "On its way", line: "You marked this one as ordered." };
  // what they own but never added isn't known here, so it says only what the
  // shelf does: "You don't have it" could sell them a second copy
  return {
    title: "Not on your shelf",
    line: toBuy
      ? "It's on your To buy list."
      : ofSeries
        ? `You have ${ofSeries === 1 ? "1 other volume" : `${ofSeries} other volumes`} of ${series}.`
        : `This would be your first volume of ${series}.`,
  };
}
