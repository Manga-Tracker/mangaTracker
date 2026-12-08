// The price search asks AniList with every form of what was typed
// (prices/searchText.ts searchForms), the forms' answers merged; the rules
// themselves are tested in tests/site/searchText.test.ts. Here: what the
// popular retry keeps, as prices/sources/anilist.ts merges it
import { interleaved, onceEach } from "../../prices/searchText.js";

test("two searches' answers are taken in turn by rank, each once", () => {
  expect(
    interleaved([
      [1, 2, 3],
      [9, 8],
    ]),
  ).toEqual([1, 9, 2, 8, 3]);
  expect(interleaved([[], [4]])).toEqual([4]);
  expect(onceEach([1, 9, 1, 8], (n) => n)).toEqual([1, 9, 8]);
});
