// The volumes the nightly sweep prices first for an after-the-anime page
// (prices/afterAnime/nextVolume.ts afterAnimeNumbers): vol. 1 and each
// season's volume to read next
import { readAnimeStops } from "../../prices/afterAnime/animeLines.js";
import { afterAnimeNumbers } from "../../prices/afterAnime/nextVolume.js";

const sorted = (numbers: Set<number>) => [...numbers].sort((a, b) => a - b);

test("vol. 1 and the volume each season's next chapter is in", () => {
  const stops = readAnimeStops(
    "Vol 1, Chap 1 (S1) / Vol 8, Chap 64 (S2)",
    "Vol 8, Chap 63 (S1) / Vol 16, Chap 137 (S2)",
  );
  // season 2's next chapter isn't named: the end volume and the one after
  expect(sorted(afterAnimeNumbers(stops))).toEqual([1, 8, 16, 17]);
});

test("no answer still prices vol. 1", () => {
  expect(sorted(afterAnimeNumbers([]))).toEqual([1]);
});
