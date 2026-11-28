// When a series' rating shows as loved (client/src/lib/lovedRating.ts)
import { isLoved } from "../../../../client/src/lib/lovedRating.js";

test("4.2 stars or more is loved, whatever its popularity", () => {
  expect(isLoved(92, 12)).toBe(true); // Vagabond, 4.6
  expect(isLoved(84, 900)).toBe(true); // a niche 4.2
  expect(isLoved(83, 900)).toBe(true); // rounds to 4.2, as shown
  expect(isLoved(82, 900)).toBe(false); // 4.1, not popular
});

test("a top-100 hit is loved from 4.0", () => {
  expect(isLoved(80, 37)).toBe(true); // Naruto, 4.0
  expect(isLoved(82, 100)).toBe(true);
  expect(isLoved(80, 101)).toBe(false);
  expect(isLoved(77, 25)).toBe(false); // Black Clover, 3.9
});

test("no rating, not loved", () => {
  expect(isLoved(null, 1)).toBe(false);
  expect(isLoved(undefined, undefined)).toBe(false);
});
