// The switch for the anime pictures on After the anime pages
// (config ANIME_BANNERS), read on every answer and every picture asked for,
// so changing it on Railway takes effect at once, with no app release:
//   on       Kitsu's full-size picture first, AniList's banner when Kitsu
//            has none (anilist.ts withBestBanner)
//   anilist  AniList's banners only: a saved Kitsu picture is swapped for
//            the AniList banner saved beside it
//   off      none, anywhere
import config from "../config/config.js";
import { isAniListBanner, isAnimeBanner } from "./coverHosts.js";
import type { AnimeState, SeriesInfo } from "./types.js";

export const bannerMode = () => config.ANIME_BANNERS;

// the picture a page is sent for this anime, as the switch says
export function shownBanner(anime: AnimeState): string | null {
  const mode = bannerMode();
  if (mode === "off") return null;
  if (mode === "anilist")
    return isAniListBanner(anime.banner)
      ? anime.banner!
      : (anime.aniListBanner ?? null);
  return anime.banner ?? null;
}

// whether the banner route may fetch this address, as the switch says
export function mayShowBanner(url: string) {
  const mode = bannerMode();
  if (mode === "off") return false;
  if (mode === "anilist") return isAniListBanner(url);
  return isAnimeBanner(url);
}

// a series' facts for a page that doesn't show the banner (the series
// page): without the banner addresses, so none goes out past the switch
export function withoutBanners<T extends SeriesInfo | null>(info: T): T {
  if (!info?.anime) return info;
  const { state, episodes } = info.anime;
  return { ...info, anime: { state, episodes } };
}
