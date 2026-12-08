// The rules for searching and comparing series names (prices/searchText.ts),
// one file shared with the website and the apps: the API's copy must be the
// site's, character for character
import { readFileSync } from "node:fs";
import {
  byName,
  mergedAnswers,
  nameHas,
  nameKey,
  searchBase,
  searchForms,
  searchText,
  withoutExtraWords,
  withoutVolume,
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

test("a tab or line break pasted in keeps the words apart", () => {
  expect(searchBase("One\tPiece")).toBe("One Piece");
  expect(searchBase("Frieren:\nBeyond Journey's End")).toBe(
    "Frieren: Beyond Journey's End",
  );
  expect(searchBase("​one piece")).toBe("one piece");
  // digits keep their x: "3×3 Eyes" is "3x3 Eyes"
  expect(searchBase("3×3 Eyes")).toBe("3x3 Eyes");
});

test("what's typed after a name is left out of the search", () => {
  expect(withoutExtraWords("jujutsu kaisen vol 3")).toBe("jujutsu kaisen");
  expect(withoutExtraWords("Jujutsu Kaisen Volume 12")).toBe("Jujutsu Kaisen");
  expect(withoutExtraWords("naruto vols 1-3")).toBe("naruto");
  expect(withoutExtraWords("berserk v. 2")).toBe("berserk");
  expect(withoutExtraWords("demon slayer manga vol 3")).toBe("demon slayer");
  expect(withoutExtraWords("one piece box set")).toBe("one piece");
  expect(withoutExtraWords("death note complete series")).toBe("death note");
  // a number that's part of the name stays
  expect(withoutVolume("Mob Psycho 100")).toBe("Mob Psycho 100");
  expect(withoutVolume("Kaiju No. 8")).toBe("Kaiju No. 8");
  expect(withoutExtraWords("86")).toBe("86");
  // never down to nothing
  expect(withoutExtraWords("manga")).toBe("manga");
  expect(searchForms("jujutsu kaisen vol 3")).toEqual(["jujutsu kaisen"]);
  // words that may be the name's: sent both ways
  expect(searchForms("Renai Manga")).toEqual(["Renai", "Renai Manga"]);
  expect(searchForms("Hamatora THE COMIC")).toEqual([
    "Hamatora",
    "Hamatora THE COMIC",
  ]);
  expect(searchForms("demon slayer manga vol 3")).toEqual([
    "demon slayer",
    "demon slayer manga",
  ]);
  expect(withoutExtraWords("Naruto Box Set 1")).toBe("Naruto");
  expect(withoutExtraWords("Dragon Ball Complete Box Set")).toBe("Dragon Ball");
  // normalised first: full-width volume words come off too
  expect(searchForms("Ｎａｒｕｔｏ ｖｏｌ ３")).toEqual(["Naruto"]);
  expect(searchText("overlord light novel vol 3")).toBe("overlord light novel");
});

test("what was typed keeps its The: a few letters after it don't match everything", () => {
  expect(nameHas("Gantz", "the g")).toBe(false);
  expect(nameHas("Primrose", "the rose")).toBe(false);
  expect(nameHas("The Rose of Versailles", "the rose")).toBe(true);
  expect(nameHas("The Promised Neverland", "promised neverland")).toBe(true);
  expect(nameHas("The Promised Neverland", "thepromisedneverland")).toBe(true);
  expect(nameHas("A Bride's Story", "ABride'sStory")).toBe(true);
  expect(nameHas("Assassin & Cinderella", "assassin cinderella")).toBe(true);
  expect(nameHas("The Earl and The Fairy", "TheEarlandTheFairy")).toBe(true);
  expect(nameHas("Fushigi Yûgi", "fushigi yugi")).toBe(true);
  // "and c" isn't "c"
  expect(nameHas("Black Clover", "and c")).toBe(false);
});

test("a name given picks exactly that one first, then by its key", () => {
  const shelf = [{ name: "The Boxer" }, { name: "Boxer" }, { name: "!!" }];
  expect(byName(shelf, "boxer", (s) => s.name)?.name).toBe("Boxer");
  expect(byName(shelf, "the boxer", (s) => s.name)?.name).toBe("The Boxer");
  expect(byName([{ name: "I’m Here" }], "I'm here", (s) => s.name)?.name).toBe(
    "I’m Here",
  );
  // an empty key matches nothing
  expect(byName([{ name: "!!" }], "??", (s) => s.name)).toBeUndefined();
});

// found by an independent stress test (2026-12-08)
test("a key matches from the start of a word, never from inside one", () => {
  expect(nameHas("GTO: Great Teacher Onizuka", "hero")).toBe(false);
  expect(nameHas("Delicious in Dungeon", "sin")).toBe(false);
  expect(nameHas("Re:ZERO", "re zero")).toBe(true);
  expect(nameHas("JoJo's Bizarre Adventure", "bizarre adv")).toBe(true);
  expect(nameHas("Sailor Moon", "Re:")).toBe(false);
  expect(nameHas("The Promised Neverland", "promised neverland vol 3")).toBe(
    true,
  );
  expect(nameHas("Witch Hat Atelier", "witch hat atelier manga")).toBe(true);
});

test("a shop's title and other volume forms come off", () => {
  expect(searchForms("One Piece, Vol. 1: Romance Dawn")).toEqual(["One Piece"]);
  expect(searchForms("Naruto, Vol. 3 (3)")).toEqual(["Naruto"]);
  expect(searchForms("naruto v3")).toEqual(["naruto"]);
  expect(searchForms("naruto (vol 3)")).toEqual(["naruto"]);
  expect(searchForms("naruto vol 3 manga")).toEqual(["naruto"]);
  expect(searchForms("The Manga")).toEqual(["The Manga"]);
  expect(searchForms("Hamatora THE COMIC")).toEqual([
    "Hamatora",
    "Hamatora THE COMIC",
  ]);
  expect(searchBase("nar​uto")).toBe("naruto");
  expect(searchBase("I´m")).toBe("I'm");
  // a giant paste stays quick
  const started = Date.now();
  searchForms("a ".repeat(50_000));
  expect(Date.now() - started).toBeLessThan(500);
});

test("a name typed together still opens its series", () => {
  const shelf = [{ name: "The Apothecary Diaries" }];
  expect(byName(shelf, "TheApothecaryDiaries", (s) => s.name)).toBe(shelf[0]);
});

// found by the second independent stress test (2026-12-08)
test("a volume being typed, or a bare number, still finds the series", () => {
  expect(searchForms("naruto vol")).toEqual(["naruto"]);
  expect(searchForms("naruto v")).toEqual(["naruto"]);
  expect(searchForms("naruto 3")).toEqual(["naruto", "naruto 3"]);
  expect(searchForms("Mob Psycho 100")).toEqual([
    "Mob Psycho",
    "Mob Psycho 100",
  ]);
  expect(searchForms("86")).toEqual(["86"]);
  expect(searchForms("death note (manga)")).toEqual([
    "death note",
    "death note (manga)",
  ]);
  expect(nameHas("Naruto", "naruto vol")).toBe(true);
  expect(nameHas("Witch Hat Atelier", "Witch Hat Atelier 12")).toBe(true);
  expect(searchForms("hellʹs paradise")).toEqual([
    "hell's paradise",
    "hell’s paradise",
  ]);
  // no extra search for a name ending "—The"
  expect(searchForms("One Piece: Ace's Story—The Manga")).toEqual([
    "One Piece: Ace's Story",
    "One Piece: Ace’s Story",
    "One Piece: Ace's Story—The Manga",
    "One Piece: Ace’s Story—The Manga",
  ]);
});

test("a typed The finds a name without one, when letters follow it", () => {
  expect(nameHas("Apothecary Diaries", "the apothecary diaries")).toBe(true);
  expect(nameHas("Bride's Story", "a bride's story")).toBe(true);
  expect(nameHas("Gantz", "the g")).toBe(false);
});

test("a giant paste in a shelf search stays quick", () => {
  const started = Date.now();
  nameHas("One Piece", "x".repeat(5_000));
  expect(Date.now() - started).toBeLessThan(200);
});
