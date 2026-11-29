// The one genre a series shows, from AniList's genres and tags
import { genreOf, pickGenre } from "../../util/shelf/pickGenre.js";

const tag = (name: string, rank: number, isMediaSpoiler = false) => ({
  name,
  rank,
  isMediaSpoiler,
});

test("a strong tag names it: Vagabond is Historical, not Action", () => {
  expect(
    pickGenre(["Action", "Adventure", "Drama"], [tag("Historical", 94)]),
  ).toBe("Historical");
});

test("a weak or spoiler tag doesn't count", () => {
  expect(pickGenre(["Action"], [tag("Historical", 60)])).toBe("Action");
  expect(pickGenre(["Action"], [tag("Historical", 95, true)])).toBe("Action");
});

test("pairs and the broad genres last", () => {
  expect(pickGenre(["Action", "Fantasy", "Horror"])).toBe("Dark Fantasy");
  expect(pickGenre(["Adventure", "Mystery", "Romance"])).toBe("Mystery");
  expect(pickGenre([])).toBe("");
});

test("a saved answer from before the genre was picked uses its genres", () => {
  expect(genreOf({ genres: ["Comedy", "Romance"] })).toBe("Romance");
  expect(genreOf({ genres: ["Action"], genre: "Historical" })).toBe(
    "Historical",
  );
});
