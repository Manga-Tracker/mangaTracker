// what an edition saves is only said on prices under 30 days old
import { expect, test } from "vitest";
import type { CheaperWords } from "../../lib/finishWays";
import { savesText } from "./costBoxRules";

const words = (over: Partial<CheaperWords>): CheaperWords => ({
  books: "Definitive books 1–3",
  plus: null,
  newCents: 6000,
  usedCents: 3000,
  newExact: true,
  usedExact: true,
  clearlyNew: false,
  clearlyUsed: false,
  newUnderUsed: false,
  oldNew: false,
  oldUsed: false,
  ...over,
});
const total = (cents: number) => ({ cents, exact: true });
const said = (over: Partial<CheaperWords>) =>
  savesText(
    words(over),
    { new: total(9000), used: total(7000) },
    { new: total(6000), used: total(3000) },
    false,
  );

test("each saving goes by its own prices' age", () => {
  expect(said({ clearlyNew: true })).toBe("Saves $30 new");
  expect(said({ clearlyNew: true, oldUsed: true })).toBe("Saves $30 new");
  expect(said({ clearlyNew: true, oldNew: true })).toBeNull();
  expect(said({ clearlyUsed: true })).toBe("Saves $40 used");
  expect(said({ clearlyUsed: true, oldUsed: true })).toBeNull();
  expect(said({ newUnderUsed: true })).toBe("Saves $10");
  expect(said({ newUnderUsed: true, oldNew: true })).toBeNull();
  expect(said({ newUnderUsed: true, oldUsed: true })).toBeNull();
});
