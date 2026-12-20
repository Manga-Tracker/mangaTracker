// The covers in our emails: found the way the site finds them (client
// lib/coverSizes.ts and components/cover/), so a book with a cover there has
// one here. Two things differ in an inbox. An address on the site itself
// ("/api/prices/cover/9798888779453") means nothing there, so it's written
// out in full. And an email can't swap in a stand-in when a picture turns
// out to be missing, as a page can, so ours are looked at before it goes.
//
// For each book, the first of these that's there:
//
//   1. its own cover, by its ISBN (a single volume or an edition's book)
//      (a series whose cover they set to one of their own books' has that
//      one before the rest)
//   2. the series' English cover, by the name on their shelf, then by
//      AniList's official one
//   3. the series' Japanese cover: the one on their shelf, then the one
//      saved with the series
//   4. none: the email draws one from the series' name (drawnCover.ts)
//
// 2 and 3 are shown with the book's number on them.
import config from "../config/config.js";
import { isCoverShaped } from "../prices/sources/coverResizer.js";
import { IMPORTABLE_COVER } from "../prices/coverHosts.js";
import { catalogSources, coverPath } from "../prices/sources/covers.js";
import { site } from "../util/email/emailTemplate.js";

// a series' cover is asked for at this width: sharp at the email's size
const WIDTH = 220;
const SERIES_ROUTE = "/api/prices/cover/series";
const OWN_COVER = /^\/api\/prices\/cover\/97[89]\d{10}$/;
const SERIES_COVER =
  /^\/api\/prices\/cover\/series\?(?:name|u)=[^&#\s"]+&w=220$/;
const isOurs = (url: string) => OWN_COVER.test(url) || SERIES_COVER.test(url);
// a cover not answered for by then is passed over
const COVER_WAIT_MS = 8000;

// a cover's address as an email can use it, or null when it can't be one
export function emailCover(url?: string | null): string | null {
  if (!url) return null;
  if (isOurs(url)) return `${site()}${url}`;
  return url.startsWith("https://") ? url : null;
}

// A series' covers, best first (2 and 3 above). `names`: what the prices
// call it (a light novel's says so, or it would get the manga's cover), and
// AniList's name. `theirs`: the cover on their shelf. `catalog`: the one
// saved with the series. A catalog's cover goes through our route, which
// resizes it (and MangaDex's can't be shown from anywhere else)
export function seriesCoversOf({
  names,
  theirs,
  catalog,
}: {
  names: (string | null | undefined)[];
  theirs?: string | null;
  catalog?: string | null;
}): string[] {
  const asked = (key: "name" | "u", value: string) =>
    `${SERIES_ROUTE}?${key}=${encodeURIComponent(value)}&w=${WIDTH}`;
  const english = names.flatMap((name) => (name ? [asked("name", name)] : []));
  const japanese = [theirs, catalog].flatMap((url) => {
    if (!url) return [];
    if (catalogSources(url, WIDTH).length) return [asked("u", url)];
    return emailCover(url) ? [url] : [];
  });
  // a book of theirs they picked as its cover stays their pick, as on the site
  const picked = theirs && OWN_COVER.test(theirs) ? [theirs] : [];
  return [...new Set([...picked, ...english, ...japanese])];
}

// Whether this picture is there. One of our own routes is asked of this very
// server. It answers with a redirect when it can't fetch the picture itself
// just now: to Open Library's or the catalog's own copy, never to an address
// a reader typed, so it's followed as their mail app will follow it. A
// catalog's own image server is asked directly, and never followed elsewhere
// `server`: whose routes to ask (scripts/previewDigest.ts asks the site's)
export async function coverLoads(
  url: string,
  server = `http://127.0.0.1:${config.PORT}`,
): Promise<boolean> {
  const ours = url.startsWith("/");
  try {
    const answer = await fetch(ours ? `${server}${url}` : url, {
      redirect: ours ? "follow" : "error",
      signal: AbortSignal.timeout(COVER_WAIT_MS),
    });
    if (
      !answer.ok ||
      !(answer.headers.get("content-type") ?? "").startsWith("image/")
    ) {
      await answer.body?.cancel();
      return false;
    }
    // a store's "No image available" is a picture too, but a square or wide
    // one: the site hides those (client lib/prices.ts hidePlaceholderCover)
    return await isCoverShaped(Buffer.from(await answer.arrayBuffer()));
  } catch {
    return false;
  }
}

type Covered = {
  isbn13?: string | null;
  seriesCovers?: string[];
  coverUrl?: string | null;
  seriesCoverUrl?: string | null;
};

// Each line with the cover it will show: the book's own (`coverUrl`), or the
// series' in its place (`seriesCoverUrl`). Only our own routes and the
// catalogs' image servers are ever asked: a reader can save any web address
// as a series' cover, and this server mustn't be sent to fetch it. Such a
// link is taken as it is
export function withWorkingCovers<T extends Covered>(
  items: T[],
  loads: (url: string) => Promise<boolean> = (url) => coverLoads(url),
): Promise<T[]> {
  const works = async (url: string) =>
    emailCover(url) !== null &&
    (!(isOurs(url) || IMPORTABLE_COVER.test(url)) || (await loads(url)));
  return Promise.all(
    items.map(async (item) => {
      const own = item.isbn13 ? coverPath(item.isbn13.trim()) : null;
      if (own && (await works(own)))
        return { ...item, coverUrl: own, seriesCoverUrl: null };
      for (const url of item.seriesCovers ?? [])
        if (await works(url))
          return { ...item, coverUrl: null, seriesCoverUrl: url };
      return { ...item, coverUrl: null, seriesCoverUrl: null };
    }),
  );
}
