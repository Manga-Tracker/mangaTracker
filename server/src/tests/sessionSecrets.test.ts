// The session secret (config.ts secretsFrom): "new,old" while a new one
// settles in, and never a short one on the live site
import { secretsFrom } from "../config/config.js";

const LONG = "a".repeat(64);

test("one secret is used as it is", () => {
  expect(secretsFrom(LONG, true)).toEqual([LONG]);
});

test("a new and an old secret are both kept, the new one first", () => {
  expect(secretsFrom(`${LONG},old`, true)).toEqual([
    LONG,
    "old",
    // the whole text, as an older server signed with it
    `${LONG},old`,
  ]);
});

test("the live site refuses a short signing secret", () => {
  expect(() => secretsFrom("short", true)).toThrow(/at least 32/);
  expect(() => secretsFrom(`short,${LONG}`, true)).toThrow(/at least 32/);
});

test("off the live site a short one is fine", () => {
  expect(secretsFrom("test-secret", false)).toEqual(["test-secret"]);
});

test("an empty secret is refused", () => {
  expect(() => secretsFrom(" , ", false)).toThrow(/empty/);
});
