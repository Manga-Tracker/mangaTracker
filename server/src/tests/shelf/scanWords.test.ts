// What the scanner calls a book (client lib/scanWords.ts): an edition's book
// by its own name, as the shelf and New have it, not only by its volumes
import { scanInside, scanTitle } from "../../../../client/src/lib/scanWords.js";

const book = (
  edition: string | null,
  bookNumber: number | null,
  volumes: number[],
) => ({ edition, bookNumber, volumes });

test.each([
  [book("VIZBIG", 11, [31, 32, 33]), "VIZBIG 11", " · vols. 31–33"],
  [book("Definitive", 2, [4, 5, 6]), "Definitive 2", " · vols. 4–6"],
  [book("3-in-1", 4, [10, 11, 12]), "3-in-1 Book 4", " · vols. 10–12"],
  // a last book holding fewer, and one holding a single volume
  [book("Deluxe", 14, [40, 41]), "Deluxe 14", " · vols. 40–41"],
  [book("Omnibus", 5, [13]), "Omnibus 5", " · vol. 13"],
  // a set's number says nothing worth reading
  [book("Box set", 1, [1, 2, 3]), "Box set", " · vols. 1–3"],
  // volumes that aren't in a row are never said as if they were
  [book("Omnibus", 1, [1, 2, 5]), "Omnibus 1", " · vols. 1–2, 5"],
])("an edition's book: %j", (scanned, name, inside) => {
  expect(scanTitle("Vagabond", scanned)).toBe(`Vagabond · ${name}`);
  expect(scanInside(scanned)).toBe(inside);
});

test("a plain volume says its volume once", () => {
  expect(scanTitle("Slam Dunk", book(null, 31, [31]))).toBe(
    "Slam Dunk · Vol. 31",
  );
  expect(scanInside(book(null, 31, [31]))).toBe("");
});

test("a book holding two volumes with no edition goes by them", () => {
  expect(scanTitle("Vinland Saga", book(null, 9, [17, 18]))).toBe(
    "Vinland Saga · Vols. 17–18",
  );
});

test("a book whose volumes aren't known goes by its edition", () => {
  expect(scanTitle("Ranma ½", book("Deluxe", 8, []))).toBe(
    "Ranma ½ · Deluxe 8",
  );
  expect(scanTitle("Ranma ½", book("Deluxe", null, []))).toBe(
    "Ranma ½ · Deluxe",
  );
  expect(scanInside(book("Deluxe", 8, []))).toBe("");
});
