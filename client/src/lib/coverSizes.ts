// One cover, at the widths it can be had at. The server resizes covers to
// a short list of widths and sends them as WebP (server
// prices/sources/coverResizer.ts): a page says how wide the cover is drawn
// (`sizes`), the browser is offered every width (`srcSet`), and the browser
// picks, since it knows the screen (a phone needs three times the pixels of
// the width drawn).
//
// Where a cover comes from decides which of our routes resizes it:
//
//   a volume's own cover      /api/prices/cover/<isbn>?w=330
//                             (the server finds it once, on Open Library
//                             or Google Books)
//   a series' cover           /api/prices/cover/series?name=<the series>
//                             &u=<its AniList cover>&w=330
//   anything else             shown as it is, at its one size
//
// A series' cover is asked for by the series' name, and the server sends
// the English one (its first US volume's) where it knows it, and AniList's
// Japanese one otherwise. That is the order everywhere but New's In Japan
// side, which asks for the Japanese one first (`japanFirst`). A cover the
// reader pasted a link to themselves is theirs: it's never swapped.
//
// Use SeriesPicture for a series (components/cover/SeriesPicture.tsx) and
// Cover for a volume (components/cover/Cover.tsx); they do all of this.
// Pure, so the server's tests can load it.

// the widths the server makes: the same list as its COVER_WIDTHS, change
// both together
export const COVER_WIDTHS = [120, 220, 330, 480] as const;

export type CoverChoice = { url: string; width: number };

const OUR_ROUTE = /^(\/api\/prices\/cover\/\d{13})(?:\?.*)?$/;
// a series cover from a catalog the server resizes from (its covers.ts
// catalogSources): AniList, MangaUpdates or Hardcover
// the small MangaDex cover New's In Japan cards use (the server's
// coverHosts.ts MANGADEX_COVER is the same shape)
const MANGADEX_SMALL_COVER =
  /^https:\/\/uploads\.mangadex\.org\/covers\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpe?g|png|webp)\.256\.jpg$/;
const CATALOG_COVER = [
  /^https:\/\/s4\.anilist\.co\/file\/anilistcdn\/media\/manga\/cover\/(?:small|medium|large)\/[\w.-]+$/,
  /^https:\/\/cdn\.mangaupdates\.com\/image\/(?:thumb\/)?i\d+\.(?:jpe?g|png|gif|webp)$/i,
  /^https:\/\/assets\.hardcover\.app\/[\w./-]+\.(?:jpe?g|png|webp)$/i,
  // a Japanese volume's MangaDex cover (New's In Japan cards): MangaDex
  // doesn't let other sites show it, so it comes through the server
  MANGADEX_SMALL_COVER,
];
const isCatalogCover = (url: string) =>
  CATALOG_COVER.some((shape) => shape.test(url));

// A volume's own cover, looked up by its ISBN. (Only these can turn out to
// be a store's "No image available" picture, which the Cover hides)
export const isVolumeCover = (url: string) => OUR_ROUTE.test(url);

// Which series the cover is for, when it's a series' cover
export type ForSeries = { name: string; japanFirst?: boolean };

// A cover picked for the reader from a catalog (AniList, MangaUpdates,
// Hardcover, or MyAnimeList and Kitsu from a list import): the Japanese
// edition's. Any other address is a
// link they pasted themselves (the cover picker tells them apart the same
// way)
// (MangaDex: only the small cover New's In Japan cards use, so a MangaDex
// link they paste stays theirs)
const FROM_A_CATALOG =
  /anilist\.co|myanimelist|kitsu|mangaupdates\.com|hardcover\.app/i;
export const isOwnPick = (url: string) =>
  !FROM_A_CATALOG.test(url) &&
  !MANGADEX_SMALL_COVER.test(url) &&
  !OUR_ROUTE.test(url);

const everyWidth = (address: string): CoverChoice[] =>
  COVER_WIDTHS.map((width) => ({ url: `${address}w=${width}`, width }));

// Every width this cover can be had at, narrowest first. One entry (the
// address as given, width 0) for a cover we can't resize; none when there's
// nothing to ask for. `series`: it's that series' cover, so the English
// one is asked for by name
export function coverChoices(
  url: string | null | undefined,
  series?: ForSeries,
): CoverChoice[] {
  const ours = url?.match(OUR_ROUTE);
  if (ours) return everyWidth(`${ours[1]}?`);
  const catalog = url && isCatalogCover(url) ? url : null;
  if (series && !(url && isOwnPick(url))) {
    const asked = new URLSearchParams({ name: series.name });
    if (catalog) asked.set("u", catalog);
    if (series.japanFirst) asked.set("first", "japan");
    return everyWidth(`/api/prices/cover/series?${asked}&`);
  }
  if (catalog)
    return everyWidth(
      `/api/prices/cover/series?u=${encodeURIComponent(catalog)}&`,
    );
  return url ? [{ url, width: 0 }] : [];
}

// On a slow or data-saving connection: only the two narrowest, so a sharp
// screen settles for a lighter picture
const SLOW_CHOICES = 2;
export const forSlowConnection = (choices: CoverChoice[]) =>
  choices.slice(0, SLOW_CHOICES);

// An anime's banner (After the anime's top), resized by the server at
// these widths: the same list as its BANNER_WIDTHS, change both together.
// Only AniList's and Kitsu's banner addresses (the server's coverHosts.ts
// ANILIST_BANNER and KITSU_BANNER); none for anything else
export const BANNER_WIDTHS = [640, 1280] as const;
const ANIME_BANNER = [
  /^https:\/\/s4\.anilist\.co\/file\/anilistcdn\/media\/anime\/banner\/[\w.-]+$/,
  /^https:\/\/media\.kitsu\.(?:app|io)\/anime\/(?:(?:cover_images\/)?\d+\/(?:tiny|small|large|original)|\d+\/cover_image\/(?:(?:tiny|small|large)-)?[0-9a-f]+)\.(?:jpe?g|png|webp)(?:\?\d+)?$/,
];
export function bannerChoices(url: string | null | undefined): CoverChoice[] {
  if (!url || !ANIME_BANNER.some((shape) => shape.test(url))) return [];
  const address = `/api/prices/cover/banner?u=${encodeURIComponent(url)}&`;
  return BANNER_WIDTHS.map((width) => ({ url: `${address}w=${width}`, width }));
}

// A banner's frame follows the picture's own shape, between 4.2:1 and
// 2.5:1: Kitsu's pictures (about 3.3 to 4.1:1) show whole; AniList's thin
// 4.75:1 strips are made a little taller, losing a sliver at each side; a
// 4:3 picture is cut to 2.5:1 from its upper part, where faces are. Before
// it has loaded, a usual shape holds its room
export const BANNER_RATIO_BEFORE = 3.8;
const WIDEST = 4.2;
const TALLEST = 2.5;
export function bannerRatio(width: number, height: number) {
  if (!(width > 0 && height > 0)) return BANNER_RATIO_BEFORE;
  return Math.min(WIDEST, Math.max(TALLEST, width / height));
}
