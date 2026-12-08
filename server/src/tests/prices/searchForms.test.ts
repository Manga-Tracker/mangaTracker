// The browser's AniList searches ask every form of what was typed and merge
// them (client lib/anilist.ts eachForm). A form AniList refused ("slow
// down") with nothing found elsewhere is a failure, never "not on AniList":
// the import waits and asks again instead of marking the row unmatched
import { eachForm } from "../../../../client/src/lib/anilist.js";
import { pickNamed } from "../../prices/sources/anilist.js";

const busy = () => Promise.reject(new Error("AniList busy"));
const hit = (id: number, name: string) => ({ id, name });
const ask =
  (answers: Record<string, () => Promise<{ id: number; name: string }[]>>) =>
  (form: string) =>
    answers[form]!();

test("a refused form with nothing found elsewhere is a failure", async () => {
  await expect(
    eachForm(
      "I'm in Love",
      ask({ "I'm in Love": async () => [], "I’m in Love": busy }),
      (h) => h.name,
      (h) => h.id,
    ),
  ).rejects.toThrow("AniList busy");
});

test("a refused form doesn't sink another's finds", async () => {
  const found = await eachForm(
    "I'm in Love",
    ask({
      "I'm in Love": busy,
      "I’m in Love": async () => [hit(3, "I’m in Love with the Villainess")],
    }),
    (h) => h.name,
    (h) => h.id,
  );
  expect(found.map((h) => h.id)).toEqual([3]);
});

test("the most-read retry keeps its order", async () => {
  const found = await eachForm(
    "I'm",
    ask({
      "I'm": async () => [hit(1, "Zeta"), hit(2, "I'm First")],
      "I’m": async () => [hit(3, "Beta")],
    }),
    (h) => h.name,
    (h) => h.id,
    true,
  );
  expect(found.map((h) => h.id)).toEqual([1, 3, 2]);
});

// AniList's search for "Boxer" gives "Boxer" (5 readers) and "The Boxer"
// (46,893): a series called exactly that wins over a better-read "The" twin
test("an exact name wins over a better-read twin with The", () => {
  const media = [
    {
      title: { english: "Boxer", romaji: "Boxer" },
      synonyms: [],
      popularity: 5,
    },
    {
      title: { english: "The Boxer", romaji: "The Boxer" },
      synonyms: [],
      popularity: 46893,
    },
  ];
  expect(pickNamed("Boxer", media)?.title.english).toBe("Boxer");
  expect(pickNamed("The Boxer", media)?.title.english).toBe("The Boxer");
  // with no exact one, the key finds it
  expect(
    pickNamed("Pokemon Adventures", [
      {
        title: { english: "Pokémon Adventures", romaji: null },
        synonyms: [],
        popularity: 1,
      },
    ])?.title.english,
  ).toBe("Pokémon Adventures");
});
