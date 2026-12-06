// Edition books a trusted source knows (trusted_books: a collector's list,
// PRH's or ANN's word) in a series' edition lines (prices/editionLines.ts):
// the volumes the source says a book holds count like a title's own, and a
// book it says nothing of is worked out by the line's usual rules
import {
  buildEditionLines,
  type EditionDoc,
} from "../../prices/editionLines.js";

const kuroko = (n: number, isbn13: string): EditionDoc => ({
  title: `Kuroko's Basketball, Vol. ${String(n).padStart(2, "0")}, (2-in-1 of Volumes ${n * 2 - 1} & ${n * 2})`,
  isbn13,
  publishers: ["VIZ Media"],
  published: "2016-08-02",
  holds: [n * 2 - 1, n * 2],
});

const grimoire = (n: number, isbn13: string, holds: number[]): EditionDoc => ({
  title: `Witch Hat Atelier: Grimoire Edition ${n}`,
  isbn13,
  publishers: ["Kodansha Comics"],
  published: `2026-0${n + 4}-05`,
  holds,
});

const shape = (lines: ReturnType<typeof buildEditionLines>, key: string) =>
  lines
    .find((line) => line.key === key)
    ?.books.map((b) => [b.number, b.volumes, b.isbn13]);

test("a collector's 2-in-1 books, by the volumes the list says each holds", () => {
  const lines = buildEditionLines(
    "Kuroko's Basketball",
    [
      kuroko(1, "9781421587714"),
      kuroko(2, "9781421587721"),
      kuroko(3, "9781421587738"),
    ],
    30,
  );
  expect(shape(lines, "2in1")?.slice(0, 3)).toEqual([
    [1, [1, 2], "9781421587714"],
    [2, [3, 4], "9781421587721"],
    [3, [5, 6], "9781421587738"],
  ]);
});

test("Grimoire Edition: ANN's stated books, and the fourth by the line's size", () => {
  const lines = buildEditionLines(
    "Witch Hat Atelier",
    [
      grimoire(1, "9798888777794", [1, 2, 3]),
      grimoire(2, "9798888777800", [4, 5, 6]),
      grimoire(3, "9798888777817", [7, 8, 9]),
      // PRH says only "includes three volumes": nothing stated
      grimoire(4, "9798888777824", []),
    ],
    16,
  );
  expect(lines.find((l) => l.key === "grimoire")?.label).toBe(
    "Grimoire Edition",
  );
  expect(shape(lines, "grimoire")).toEqual([
    [1, [1, 2, 3], "9798888777794"],
    [2, [4, 5, 6], "9798888777800"],
    [3, [7, 8, 9], "9798888777817"],
    [4, [10, 11, 12], "9798888777824"],
    // worked out to the series' last volume, unlisted: the page links a
    // search (editionLines.ts)
    [5, [13, 14, 15], null],
  ]);
});

test("volumes a source gives that aren't one run are not taken", () => {
  const lines = buildEditionLines(
    "Witch Hat Atelier",
    [
      grimoire(1, "9798888777794", [1, 2, 3]),
      grimoire(2, "9798888777800", [4, 9, 6]),
      grimoire(3, "9798888777817", [7, 8, 9]),
    ],
    16,
  );
  expect(shape(lines, "grimoire")?.[1]).toEqual([
    2,
    [4, 5, 6],
    "9798888777800",
  ]);
});

test("a collector's title naming its volumes first: the book's own number, not a volume's", () => {
  const ranma: EditionDoc = {
    title: "Ranma 1/2, Vol. 37 & 38 (2-in-1 Vol. 19) [Final]",
    isbn13: "9781421585802",
    publishers: ["VIZ Media LLC"],
    published: "2017-03-14",
    holds: [37, 38],
    vouched: true,
  };
  const [line] = buildEditionLines("Ranma 1/2", [ranma], 38);
  const listed = line!.books.filter((book) => book.isbn13);
  expect(listed.map((book) => [book.number, book.volumes])).toEqual([
    [19, [37, 38]],
  ]);
  expect(line!.books).toHaveLength(19);
});
