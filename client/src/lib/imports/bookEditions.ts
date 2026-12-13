// What an import's edition books are called: "VIZBIG 11", "3-in-1 Books 1–2",
// as the shelf names them once they're in. Part of the book import
// (bookImport.ts lists the parts).
import { bookName } from "../bookName";
import type { NewBook } from "../books";
import { ownedPhrase, rangesText } from "../ownedVolumes";

// a copy of the server's names (server/src/util/shelf/editionNames.ts), in
// its order; tests/shelf/importEditions.test.ts checks they agree
const LABELS: [label: string, words: RegExp][] = [
  ["Deluxe", /\bdeluxe\b/i],
  ["Perfect Edition", /\bperfect\s+edition\b/i],
  ["Collector's Edition", /\bcollector'?s\s+edition\b/i],
  ["Master Edition", /\bmaster\s+edition\b/i],
  ["Fullmetal Edition", /\bfullmetal\s+edition\b/i],
  ["Definitive", /\bdefinitive\s+edition\b/i],
  ["Eternal Edition", /\beternal\s+edition\b/i],
  ["Complete Edition", /\bcomplete\s+(edition|collection)\b/i],
  ["Anniversary Edition", /\banniversary\s+edition\b/i],
  ["Hardcover", /\bhardcover\s+edition\b/i],
  ["Kanzenban", /\bkanzenban\b/i],
  ["Black Edition", /\bblack\s+edition\b/i],
  ["Ultimate Edition", /\bultimate\s+edition\b/i],
  ["Colossal Edition", /\bcolossal\s+edition\b/i],
  ["Master's Edition", /\bmaster'?s\s+edition\b/i],
  ["Legendary Edition", /\blegendary\s+edition\b/i],
  ["Grimoire Edition", /\bgrimoire\s+edition\b/i],
  ["All-in-One", /\ball\s*-?\s*in\s*-?\s*one\b/i],
  ["VIZBIG", /\bvizbig\b/i],
  ["4-in-1", /\b4\s*-?\s*in\s*-?\s*1\b/i],
  ["3-in-1", /\b3\s*-?\s*in\s*-?\s*1\b/i],
  ["2-in-1", /\b2\s*-?\s*in\s*-?\s*1\b/i],
  ["Omnibus", /\bomnibus\b/i],
];
export const editionLabelOf = (title: string) =>
  LABELS.find(([, words]) => words.test(title.replace(/’/g, "'")))?.[0] ?? null;

// an edition's books by their numbers: "VIZBIG 5–7", "3-in-1 Book 4". Only
// its name when a title gave no number
function booksText(label: string, numbers: number[]) {
  if (!numbers.length) return label;
  if (numbers.length === 1) return bookName(label, numbers[0]!);
  const many = /-in-1$/i.test(label) ? `${label} Books` : label;
  return `${many} ${rangesText(numbers)}`;
}

// said as every other row says it, long lists cut short
const volumesText = (volumes: number[]) =>
  ownedPhrase({ volumesOwned: 0, ownedList: volumes }) ?? "";

// "VIZBIG 11 · vols. 31–33", and with singles beside them "Deluxe 1 and
// vols. 4–5". Null when they own no edition's book, or the books don't add up
// to the volumes the row counts (a count given with Edit)
export function editionsPhrase(s: {
  bookList?: NewBook[];
  ownedList?: number[] | null;
  ownedVolumes: number;
  restore?: boolean;
}): string | null {
  // their own backup lists volumes, not books, whatever the series is called
  if (s.restore) return null;
  const owned = new Set(s.ownedList ?? []);
  if (!owned.size || s.ownedVolumes > Math.max(...owned)) return null;
  const byLabel = new Map<string, number[]>();
  // an edition with a book whose number nobody says: named without numbers,
  // or "Omnibus 5" would speak for two of them
  const unnumbered = new Set<string>();
  const inside = new Set<number>();
  for (const book of s.bookList ?? []) {
    if (book.edition === "single") continue;
    const label =
      book.edition === "boxset" ? "Box set" : editionLabelOf(book.title ?? "");
    if (!label) continue;
    if (!book.volumes.every((v) => owned.has(v))) return null;
    book.volumes.forEach((v) => inside.add(v));
    if (book.number == null) unnumbered.add(label);
    const numbers = byLabel.get(label) ?? [];
    byLabel.set(
      label,
      book.number == null || numbers.includes(book.number)
        ? numbers
        : [...numbers, book.number].sort((a, b) => a - b),
    );
  }
  if (!byLabel.size) return null;
  const books = [...byLabel]
    .map(([l, n]) => booksText(l, unnumbered.has(l) ? [] : n))
    .join(", ");
  const singles = [...owned].filter((v) => !inside.has(v));
  return singles.length
    ? `${books} and ${volumesText(singles)}`
    : `${books} · ${volumesText([...owned])}`;
}
