// What a series page keeps in memory between visits, and what forgets it
// (client/src/lib/seriesMemory.ts)
import {
  forgetSavedTo,
  keepWhenAnswered,
  recalled,
} from "../../../../client/src/lib/seriesMemory.js";

test("an answer is kept for the next visit", () => {
  keepWhenAnswered("books", 1)([{ id: 5 }]);
  keepWhenAnswered("lines", "Vagabond")(["vizbig"]);
  expect(recalled("books", 1)).toEqual([{ id: 5 }]);
  expect(recalled("lines", "Vagabond")).toEqual(["vizbig"]);
  expect(recalled("books", 2)).toBeUndefined();
});

test("a save to a series forgets its books and news, not the catalog's", () => {
  keepWhenAnswered("books", 3)([]);
  keepWhenAnswered("releases", 3)({});
  keepWhenAnswered("books", 4)([]);
  keepWhenAnswered("buy", "Berserk")({ volumes: [] });
  // reading it is no change
  forgetSavedTo("/api/manga/3/books", "GET");
  expect(recalled("books", 3)).toEqual([]);
  forgetSavedTo("/api/manga/3/owned", "PUT");
  expect(recalled("books", 3)).toBeUndefined();
  expect(recalled("releases", 3)).toBeUndefined();
  expect(recalled("books", 4)).toEqual([]);
  expect(recalled("buy", "Berserk")).toEqual({ volumes: [] });
  // a save that isn't one series' (changes sent after offline): all of it
  forgetSavedTo("/api/manga/offline-changes", "POST");
  expect(recalled("books", 4)).toBeUndefined();
  expect(recalled("buy", "Berserk")).toBeUndefined();
});

test("an answer asked for before a save isn't kept", () => {
  const keep = keepWhenAnswered("books", 6);
  forgetSavedTo("/api/manga/6", "PUT");
  keep(["from before the save"]);
  expect(recalled("books", 6)).toBeUndefined();
  // asked after it: kept
  keepWhenAnswered("books", 6)(["after"]);
  expect(recalled("books", 6)).toEqual(["after"]);
});
