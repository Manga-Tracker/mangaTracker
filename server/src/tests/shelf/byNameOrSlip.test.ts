// Every shelf's name filter (client lib/nearMatches.ts byNameOrSlip): by the
// name, else a slip of the finger, never for a few letters
import { byNameOrSlip } from "../../../../client/src/lib/nearMatches.js";

const shelf = [
  "SPY x FAMILY",
  "Hunter x Hunter",
  "Chainsaw Man",
  "Vinland Saga",
];
const find = (typed: string) => byNameOrSlip(shelf, typed, (name) => name);

test("every shelf finds what the home shelf finds", () => {
  expect(find("spy family")).toEqual(["SPY x FAMILY"]);
  expect(find("hunter hunter")).toEqual(["Hunter x Hunter"]);
  expect(find("chainsw")).toEqual(["Chainsaw Man"]);
  expect(find("saga")).toEqual(["Vinland Saga"]);
  expect(find("chx")).toEqual([]);
  expect(find("  ")).toEqual(shelf);
});
