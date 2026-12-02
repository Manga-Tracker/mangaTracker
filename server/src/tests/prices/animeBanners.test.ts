// The ANIME_BANNERS switch (prices/animeBanners.ts): what a page is sent and
// what the banner route fetches, as it says, without anything saved changing
import {
  mayShowBanner,
  shownBanner,
  withoutBanners,
} from "../../prices/animeBanners.js";
import type { AnimeState, SeriesInfo } from "../../prices/types.js";

const config = (await import("../../config/config.js")).default;

const KITSU =
  "https://media.kitsu.app/anime/46231/cover_image/3889183203c74864e499990fce30cadf.jpg";
const ANILIST =
  "https://s4.anilist.co/file/anilistcdn/media/anime/banner/151807-37yfQA3ym8PA.jpg";
const saved: AnimeState = {
  state: "ended",
  episodes: null,
  banner: KITSU,
  aniListBanner: ANILIST,
  bannerRule: 4,
};

afterEach(() => {
  config.ANIME_BANNERS = "on";
});

test("on: Kitsu's picture, and both hosts may be fetched", () => {
  expect(shownBanner(saved)).toBe(KITSU);
  expect(mayShowBanner(KITSU)).toBe(true);
  expect(mayShowBanner(ANILIST)).toBe(true);
  expect(mayShowBanner("https://evil.example/x.jpg")).toBe(false);
});

test("anilist: AniList's banner saved beside it, and only AniList's fetched", () => {
  config.ANIME_BANNERS = "anilist";
  expect(shownBanner(saved)).toBe(ANILIST);
  // AniList's was the pick: still it
  expect(
    shownBanner({ ...saved, banner: ANILIST, aniListBanner: undefined }),
  ).toBe(ANILIST);
  // Kitsu's with no AniList one beside it: none
  expect(shownBanner({ ...saved, aniListBanner: null })).toBeNull();
  expect(mayShowBanner(KITSU)).toBe(false);
  expect(mayShowBanner(ANILIST)).toBe(true);
});

test("off: none shown, none fetched", () => {
  config.ANIME_BANNERS = "off";
  expect(shownBanner(saved)).toBeNull();
  expect(mayShowBanner(KITSU)).toBe(false);
  expect(mayShowBanner(ANILIST)).toBe(false);
});

test("the series page never carries the banner addresses", () => {
  const info = { name: "Solo Leveling", anime: saved } as SeriesInfo;
  expect(withoutBanners(info).anime).toEqual({
    state: "ended",
    episodes: null,
  });
  expect(withoutBanners(null)).toBeNull();
  const noAnime = { name: "X" } as SeriesInfo;
  expect(withoutBanners(noAnime)).toBe(noAnime);
});
