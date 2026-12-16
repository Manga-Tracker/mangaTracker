// The image addresses this server takes covers from, by who serves them:
// the one list, read by the cover routes (sources/covers.ts), where a
// series' saved cover came from (seriesSources.ts), the cover checks
// (models/coversAndSitemap.ts) and what an import may save
// (controllers/manga/import.ts). Only addresses of exactly these shapes
// are fetched by the cover routes, so they can't be used to make this
// server fetch anything else. (The browser keeps its own copy:
// client lib/coverSizes.ts, which the app shares.)

// a series cover on AniList's image host, which keeps each one at up to
// three widths under one file name
export const ANILIST_COVER =
  /^(https:\/\/s4\.anilist\.co\/file\/anilistcdn\/media\/manga\/cover\/)(small|medium|large)(\/[\w.-]+)$/;
// an anime's banner, for the After the anime page (afterAnime/): Kitsu's
// full-size picture (sources/kitsu.ts), or AniList's (one size, 1900x400)
// when Kitsu has none
export const ANILIST_BANNER =
  /^https:\/\/s4\.anilist\.co\/file\/anilistcdn\/media\/anime\/banner\/[\w.-]+$/;
// MangaUpdates' covers: one size, about 160px wide
export const MANGAUPDATES_COVER =
  /^https:\/\/cdn\.mangaupdates\.com\/image\/(?:thumb\/)?i\d+\.(?:jpe?g|png|gif|webp)$/i;
// Hardcover's, the host its API answers with (an edition's cover, by ISBN)
export const HARDCOVER_COVER =
  /^https:\/\/assets\.hardcover\.app\/[\w./-]+\.(?:jpe?g|png|webp)$/i;
// the publisher's own, through Penguin Random House (an edition's cover, by
// ISBN: sources/penguin.ts penguinPageOf)
export const PRH_COVER =
  /^https:\/\/images\.penguinrandomhouse\.com\/cover\/97[89]\d{10}$/;
// a Japanese volume's cover on MangaDex, at the 256-wide size it makes
// (util/releases/volumeDataFormatter.ts mangaDexCoverUrl): New's In Japan
// cards. MangaDex doesn't let other sites show its pictures, so the cover
// routes fetch and serve them
export const MANGADEX_COVER =
  /^https:\/\/uploads\.mangadex\.org\/covers\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpe?g|png|webp)\.256\.jpg$/;
// Google Books' (an edition's cover)
export const GOOGLE_COVER = /^https:\/\/books\.google(?:usercontent)?\.com\//;
// what a list import may set as a series' cover: the catalogs' own image
// servers (AniList, Kitsu, MangaUpdates)
export const IMPORTABLE_COVER =
  /^https:\/\/(s4\.anilist\.co|media\.kitsu\.(app|io)|cdn\.mangaupdates\.com)\//;

export const isHardcoverCover = (url: string | null | undefined) =>
  Boolean(url && HARDCOVER_COVER.test(url));
export const isPrhCover = (url: string | null | undefined) =>
  Boolean(url && PRH_COVER.test(url));
export const isGoogleCover = (url: string | null | undefined) =>
  Boolean(url && GOOGLE_COVER.test(url));
// Kitsu's come at two kinds of address: the older
// /anime/cover_images/<id>/small.jpg, and the newer
// /anime/<id>/cover_image/small-<hash>.jpeg
export const KITSU_BANNER =
  /^https:\/\/media\.kitsu\.(?:app|io)\/anime\/(?:(?:cover_images\/)?\d+\/(?:tiny|small|large|original)|\d+\/cover_image\/(?:(?:tiny|small|large)-)?[0-9a-f]+)\.(?:jpe?g|png|webp)(?:\?\d+)?$/;
export const isAniListBanner = (url: string | null | undefined) =>
  Boolean(url && ANILIST_BANNER.test(url));
export const isKitsuBanner = (url: string | null | undefined) =>
  Boolean(url && KITSU_BANNER.test(url));
// what the banner route will fetch: either
export const isAnimeBanner = (url: string | null | undefined) =>
  isAniListBanner(url) || isKitsuBanner(url);

// A cover a shared shelf may show its visitors: this site's own (a path
// here) or one on the image hosts above. A shelf can save any https
// picture for itself; one elsewhere isn't sent to others, so a shelf can't
// make its visitors load (and be counted by) a server of its owner's
const SHAREABLE = [
  ANILIST_COVER,
  MANGAUPDATES_COVER,
  HARDCOVER_COVER,
  PRH_COVER,
  MANGADEX_COVER,
  GOOGLE_COVER,
  IMPORTABLE_COVER,
];
export const shareableCover = (url: string | null | undefined) =>
  url &&
  ((/^\/(?![/\\])/.test(url) && !/\s/.test(url)) ||
    SHAREABLE.some((host) => host.test(url)))
    ? url
    : null;
