// AniList matches ' and ’ only to themselves, so a search typed with a
// keyboard's apostrophe asks for both forms (prices/sources/anilist.ts)
import {
  apostropheForms,
  interleaved,
  startingFirst,
} from "../../prices/sources/anilist.js";

test("a search with an apostrophe is asked both ways", () => {
  expect(apostropheForms("I'm in love with the")).toEqual([
    "I'm in love with the",
    "I’m in love with the",
  ]);
  expect(apostropheForms("I’m in love")).toEqual([
    "I’m in love",
    "I'm in love",
  ]);
  expect(apostropheForms("Berserk")).toEqual(["Berserk"]);
});

test("each series once, names starting with what was typed first", () => {
  const found = [
    { id: 1, name: "Nae Choeaeneun Agyeogyeongae" },
    { id: 2, name: "I’m in Love with the Villainess" },
    { id: 1, name: "Nae Choeaeneun Agyeogyeongae" },
    { id: 3, name: "I'm in Love with the Older Girl Next Door" },
  ];
  const ordered = startingFirst(found, "I'm in love with the", (s) => s.name);
  expect(ordered.map((s) => s.id)).toEqual([2, 3, 1]);
});

// one search's weaker matches never push the other's best ones down
test("two searches' answers are taken in turn by rank", () => {
  expect(
    interleaved([
      [1, 2, 3],
      [9, 8],
    ]),
  ).toEqual([1, 9, 2, 8, 3]);
  expect(interleaved([[], [4]])).toEqual([4]);
});
