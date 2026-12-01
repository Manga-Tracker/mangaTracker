// A saved list's key has 200 letters at most (series_volumes.key). A name
// too long for it could never be saved, so it was looked up on every visit
import { editionsKey, volumesKey } from "../../prices/volumesKey.js";
import { halfAnswerKey } from "../../prices/editionSource.js";

const long =
  "My Party Tried to Kill Me, But Thanks to an Infinite Gacha I Got LVL 9999 Friends and Am Out For Revenge on My Former Party Members and the World Light Novel and Then Some More Words";

test("an ordinary name's key is as it always was", () => {
  expect(volumesKey("Jujutsu Kaisen")).toBe("v10:jujutsu kaisen");
});

test("a very long name's every key fits the column", () => {
  for (const key of [
    volumesKey(long),
    editionsKey(long),
    halfAnswerKey(long),
    `${volumesKey(long)}:boxsets:ca`,
  ])
    expect(key.length).toBeLessThanOrEqual(200);
});

test("the same long name always gets the same key, and another doesn't", () => {
  expect(volumesKey(long)).toBe(volumesKey(long));
  expect(volumesKey(`${long} Part 2`)).not.toBe(volumesKey(long));
});
