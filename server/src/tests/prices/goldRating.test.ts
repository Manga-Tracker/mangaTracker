// When a series' rating shows in gold (client/src/lib/goldRating.ts)
import { isGoldRating } from "../../../../client/src/lib/goldRating.js";

test("4.2 stars or more is gold, whatever its popularity", () => {
  expect(isGoldRating(92, 12)).toBe(true); // Vagabond, 4.6
  expect(isGoldRating(84, 900)).toBe(true); // a niche 4.2
  expect(isGoldRating(83, 900)).toBe(true); // rounds to 4.2, as shown
  expect(isGoldRating(82, 900)).toBe(false); // 4.1
});

test("a top-100 hit is gold from 4.0", () => {
  expect(isGoldRating(80, 40)).toBe(true);
  expect(isGoldRating(80, 100)).toBe(true);
  expect(isGoldRating(80, 101)).toBe(false);
  expect(isGoldRating(78, 8)).toBe(false); // 3.9, however popular
});

test("no rating, never gold", () => {
  expect(isGoldRating(null, 1)).toBe(false);
  expect(isGoldRating(undefined, undefined)).toBe(false);
});
