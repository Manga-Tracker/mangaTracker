// The rules for searching and comparing series names (prices/searchText.ts),
// one file shared with the website and the apps: the API's copy must be the
// site's, character for character
import { readFileSync } from "node:fs";
import {
  mergedAnswers,
  nameHas,
  nameKey,
  searchBase,
  searchForms,
} from "../../prices/searchText.js";

test("the API's copy of the search rules is the website's", () => {
  const read = (path: string) =>
    readFileSync(new URL(path, import.meta.url), "utf8");
  expect(read("../../prices/searchText.ts")).toBe(
    read("../../../../client/src/lib/searchText.ts"),
  );
});

// AniList finds nothing for "pokémon adventures", full-width "ＳＰＹ×ＦＡＭＩＬＹ"
// or a straight ' in a name written with ’ (checked live, 2026-12-07)
test("a search is sent without accents, full-width letters or ×", () => {
  expect(searchForms("pokémon adventures")).toEqual(["pokemon adventures"]);
  expect(searchForms("ＳＰＹ×ＦＡＭＩＬＹ")).toEqual(["SPY x FAMILY"]);
  expect(searchForms("Hunter×Hunter")).toEqual(["Hunter x Hunter"]);
  expect(searchForms("  one   piece ")).toEqual(["one piece"]);
  // Japanese keeps its voiced marks
  expect(searchForms("ガンダム")).toEqual(["ガンダム"]);
});

test("a search with any apostrophe is sent with ' and with ’", () => {
  expect(searchForms("I'm in love with the")).toEqual([
    "I'm in love with the",
    "I’m in love with the",
  ]);
  for (const typed of ["I’m", "I‘m", "Iʼm"])
    expect(searchForms(typed)).toEqual(["I'm", "I’m"]);
  expect(searchForms("Rae’s 'notes'")).toEqual([
    "Rae's 'notes'",
    "Rae’s ’notes’",
  ]);
  expect(searchBase("Fushigi Yûgi")).toBe("Fushigi Yugi");
});

test("names are compared by what identifies them", () => {
  expect(nameKey("Hunter × Hunter")).toBe(nameKey("hunter x hunter"));
  expect(nameKey("I’m in Love with the Villainess")).toBe(
    nameKey("I'm in love with the villainess"),
  );
  expect(nameKey("The Promised Neverland")).toBe(nameKey("Promised Neverland"));
  expect(nameKey("Fushigi Yûgi")).toBe(nameKey("Fushigi Yuugi"));
  expect(nameKey("Ｏｎｅ Ｐｉｅｃｅ")).toBe(nameKey("One Piece"));
});

test("a name holds what was typed, whatever its marks", () => {
  expect(nameHas("JoJo's Bizarre Adventure", "jojos")).toBe(true);
  expect(nameHas("Pokémon Adventures", "pokemon")).toBe(true);
  expect(nameHas("I’m in Love with the Villainess", "i'm in love")).toBe(true);
  expect(nameHas("SPY x FAMILY", "spy×family")).toBe(true);
  expect(nameHas("Kaguya-sama: Love Is War", "kaguya sama")).toBe(true);
  expect(nameHas("Berserk", "one piece")).toBe(false);
  // only punctuation or "The": the words are looked for as typed
  expect(nameHas("Berserk", "the")).toBe(false);
  expect(nameHas("The Rose of Versailles", "the")).toBe(true);
  expect(nameHas("Berserk", "!!")).toBe(false);
});

test("several searches' answers: in turn by rank, once each, names starting with the text first", () => {
  const first = [
    { id: 1, name: "Nae Choeaeneun" },
    { id: 2, name: "I'm in Love with the Older Girl Next Door" },
  ];
  const second = [
    { id: 3, name: "I’m in Love with the Villainess" },
    { id: 1, name: "Nae Choeaeneun" },
  ];
  const merged = mergedAnswers(
    [first, second],
    "I'm in love with the",
    (s) => s.name,
    (s) => s.id,
  );
  expect(merged.map((s) => s.id)).toEqual([3, 2, 1]);
});
