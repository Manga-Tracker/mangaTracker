// which of a series' books the nightly sweep prices, and in what order
import { pricedVolumesOf } from "../../collector/sweep.js";
import { pool } from "../../config/prisma.js";

afterAll(() => pool.end());

const TODAY = "2026-12-24";
const book = (title: string, isbn13: string, published = "2020-01-01") => ({
  title,
  isbn13,
  published,
});

test("numbered volumes out now, in order", () => {
  const priced = pricedVolumesOf(
    [
      book("Some Series, Vol. 2", "9781421513898"),
      book("Some Series, Vol. 1", "9781421513881"),
      book("Some Series, Vol. 3", "9781421513904", "2027-03-01"),
    ],
    TODAY,
  );
  expect(priced.map((v) => v.volume)).toEqual([1, 2]);
  expect(priced.some((v) => v.ofBook)).toBe(false);
});

// "Vinland Saga, Book 9", "Booty Royale …, Book 2": they were skipped, so
// such a book nobody had shelved waited for a visitor to get a price
test("books holding several volumes are priced too, in their own order", () => {
  const priced = pricedVolumesOf(
    [
      book("Some Series, Book 2", "9781648274954"),
      book("Some Series, Book 1", "9781648274916"),
    ],
    TODAY,
  );
  expect(priced.map((v) => [v.volume, v.ofBook])).toEqual([
    [1, true],
    [2, true],
  ]);
});
