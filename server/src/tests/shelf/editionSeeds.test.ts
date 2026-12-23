// The ISBNs the hand table seeds (util/shelf/editions.ts KnownEdition.isbns):
// a wrong one puts another book behind a store link, so each must be a real
// ISBN-13, a book the edition has, and in the table once
import { allKnownEditions } from "../../util/shelf/editions.js";
import { RULES_FROM } from "../../prices/editionSource.js";

const checksumOk = (isbn: string) => {
  if (!/^97[89]\d{10}$/.test(isbn)) return false;
  const sum = [...isbn]
    .slice(0, 12)
    .reduce((t, c, i) => t + Number(c) * (i % 2 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === Number(isbn[12]);
};

const seeds = allKnownEditions().flatMap((known) =>
  Object.entries(known.isbns ?? {}).map(([number, isbn]) => ({
    series: known.series,
    number: Number(number),
    books: known.books,
    isbn,
  })),
);

test("there are seeds to check", () => {
  expect(seeds.length).toBeGreaterThan(20);
});

test.each(seeds)(
  "$series book $number: $isbn is a valid ISBN-13 of a book the edition has",
  (seed) => {
    expect(checksumOk(seed.isbn)).toBe(true);
    expect(Number.isInteger(seed.number)).toBe(true);
    expect(seed.number).toBeGreaterThanOrEqual(1);
    expect(seed.number).toBeLessThanOrEqual(seed.books);
  },
);

test("no ISBN is seeded twice", () => {
  const isbns = seeds.map((s) => s.isbn);
  expect(new Set(isbns).size).toBe(isbns.length);
});

test("not Food Wars! 22, once taken for Naruto 3-in-1 21", () => {
  expect(seeds.map((s) => s.isbn)).not.toContain("9781421597041");
});

test("the rules' moment is already past: one still to come rebuilds without end", () => {
  expect(RULES_FROM).toBeLessThanOrEqual(Date.now());
});
