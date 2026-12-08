// The one rule for a series' name in a request (middlewares/seriesName.ts):
// long light novel titles pass, up to what the tables that save names hold
import { validationResult } from "express-validator";
import type { Request } from "express";
import { SERIES_NAME_MAX, seriesNameIn } from "../../middlewares/seriesName.js";

const BOOKWORM =
  "Ascendance of a Bookworm ~I'll do anything to become a librarian!~ Part 1 If there aren't any books, I'll just have make some!";

async function passes(name: string) {
  const req = { query: { name } } as unknown as Request;
  await seriesNameIn("query").run(req);
  return validationResult(req).isEmpty();
}

test("a long light novel title is a name", async () => {
  expect(BOOKWORM.length).toBeGreaterThan(120);
  expect(await passes(BOOKWORM)).toBe(true);
});

test("too short or longer than a saved name can be is refused", async () => {
  expect(await passes("X")).toBe(false);
  expect(await passes("a".repeat(SERIES_NAME_MAX))).toBe(true);
  expect(await passes("a".repeat(SERIES_NAME_MAX + 1))).toBe(false);
});
