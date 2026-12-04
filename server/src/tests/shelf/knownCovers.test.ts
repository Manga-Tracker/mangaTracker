// Covers the server already knows, for shelf series that came in without one
import { coversFor, knownByTitle } from "../../util/shelf/knownCovers.js";

const known = knownByTitle([
  { name: "Frieren: Beyond Journey's End", anilistId: 1, cover: "f.jpg" },
  // the same series twice (two imports' titles): still one
  { name: "Naruto", anilistId: 2, cover: "n.jpg" },
  { name: "NARUTO", anilistId: 2, cover: "n.jpg" },
  // two series, one title: never guessed
  { name: "Overlord", anilistId: 3, cover: "o-manga.jpg" },
  { name: "Overlord", anilistId: 4, cover: "o-novel.jpg" },
  // no cover to give
  { name: "Berserk", anilistId: 5, cover: null },
]);

const series = (id: number, name: string, over = {}) => ({
  id,
  name,
  image: null as string | null,
  ...over,
});

test("a coverless series gets the cover of the series with its title", () => {
  const found = coversFor(
    [series(1, "Frieren: Beyond Journey’s End"), series(2, "naruto")],
    known,
  );
  expect(found).toEqual(
    new Map([
      [1, "f.jpg"],
      [2, "n.jpg"],
    ]),
  );
});

test("a title two series share is left alone", () => {
  expect(coversFor([series(1, "Overlord")], known).size).toBe(0);
});

test("a series with a cover, a light novel, or no known match is left alone", () => {
  const found = coversFor(
    [
      series(1, "Naruto", { image: "mine.jpg" }),
      series(2, "Naruto", { lightNovel: true }),
      series(3, "Berserk"),
      series(4, "Not A Known Series"),
    ],
    known,
  );
  expect(found.size).toBe(0);
});
