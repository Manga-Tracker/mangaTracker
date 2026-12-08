// The volume a season's next chapter is in, from the saved volume starts,
// when MangaUpdates doesn't say (prices/afterAnime/nextVolume.ts)
import {
  buyChaptersOf,
  withNextVolumes,
} from "../../prices/afterAnime/nextVolume.js";

// Vinland Saga: vol. 14 starts at chapter 94, vol. 15 at 101, vol. 16 at 108
const starts = [
  { volume: 14, firstChapter: 94 },
  { volume: 15, firstChapter: 101 },
  { volume: 16, firstChapter: 108 },
];
const season2 = {
  label: "Season 2",
  endVolume: 14,
  endChapter: 100,
  endsMidChapter: false,
  nextChapter: 101,
  nextVolume: null,
  note: "",
  corrected: false,
};

test("the next chapter's volume comes from where the volumes start", () => {
  expect(withNextVolumes([season2], starts)[0]!.nextVolume).toBe(15);
});

test("only an answer that agrees with where the season ends is taken", () => {
  // MangaUpdates says it ends in vol. 10: these starts number it otherwise
  expect(
    withNextVolumes([{ ...season2, endVolume: 10 }], starts)[0]!.nextVolume,
  ).toBeNull();
  // nothing saved: the safe pick stays
  expect(withNextVolumes([season2], [])[0]!.nextVolume).toBeNull();
  // MangaUpdates' own answer, or a reader's fix, is never replaced
  expect(
    withNextVolumes([{ ...season2, nextVolume: 14 }], starts)[0]!.nextVolume,
  ).toBe(14);
});

test("the volume to buy says the chapters in it", () => {
  // vol. 15 runs from chapter 101 to the one before vol. 16 opens
  expect(buyChaptersOf({ ...season2, nextVolume: 15 }, starts)).toEqual({
    from: 101,
    to: 107,
  });
});

test("no range when the next volume's start isn't saved", () => {
  expect(buyChaptersOf({ ...season2, nextVolume: 16 }, starts)).toBeNull();
});

test("no range when the starts number the chapters another way", () => {
  // chapter 150 isn't in vol. 15 by these starts: nothing is said
  expect(
    buyChaptersOf({ ...season2, nextVolume: 15, nextChapter: 150 }, starts),
  ).toBeNull();
});

// Wikipedia's page is found by name, so a list can be another series'. It's
// taken only when it also puts the season's last chapter in the volume
// MangaUpdates says the season ends in
test("a list that disagrees on where the season ends is not used", () => {
  // these starts put chapter 100 in vol. 15, not vol. 14
  const elsewhere = [
    { volume: 14, firstChapter: 90 },
    { volume: 15, firstChapter: 96 },
    { volume: 16, firstChapter: 104 },
  ];
  expect(withNextVolumes([season2], elsewhere)[0]!.nextVolume).toBeNull();
});

// "I'm in Love with the Villainess": the anime ends at chapter 25, the last of
// vol. 5, so chapter 26 is in vol. 6
test("a season ending on a volume's last chapter names the next volume", () => {
  const villainess = [
    { volume: 5, firstChapter: 21 },
    { volume: 6, firstChapter: 26 },
    { volume: 7, firstChapter: 31 },
  ];
  const anime = {
    ...season2,
    label: "The anime",
    endVolume: 5,
    endChapter: 25,
    nextChapter: 26,
  };
  expect(withNextVolumes([anime], villainess)[0]!.nextVolume).toBe(6);
});
