// How hard the background jobs press our affiliate stores: BACKGROUND_PACE
// (collector/fillShared.ts), and the sweep's eBay ceiling at that pace
import config from "../../config/config.js";
import { paced, storeTurn } from "../../collector/fillShared.js";
import { pacedCeiling } from "../../collector/sweep.js";

const before = config.BACKGROUND_PACE;
afterEach(() => {
  config.BACKGROUND_PACE = before;
});

test("normal keeps every share as it is", () => {
  config.BACKGROUND_PACE = "normal";
  expect(paced(200)).toBe(200);
  expect(storeTurn(0.99)).toBe(true);
  expect(pacedCeiling(1000, 3000)).toBe(3000);
});

test("slow is about a quarter", () => {
  config.BACKGROUND_PACE = "slow";
  expect(paced(200)).toBe(50);
  expect(paced(50)).toBe(12);
  // a small share stays at least one: slow is never quietly off
  expect(paced(3)).toBe(1);
  expect(paced(0)).toBe(0);
  // about one run in four asks the store
  expect(storeTurn(0.1)).toBe(true);
  expect(storeTurn(0.5)).toBe(false);
  // a quarter of the room above where the sweep started
  expect(pacedCeiling(1000, 3000)).toBe(1500);
});

test("off asks the stores nothing", () => {
  config.BACKGROUND_PACE = "off";
  expect(paced(200)).toBe(0);
  expect(storeTurn(0)).toBe(false);
  // the ceiling is where the sweep started: no room
  expect(pacedCeiling(1000, 3000)).toBe(1000);
});
