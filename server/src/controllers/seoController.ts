// The sitemap and the API's robots.txt. The sitemap is built here because
// only the API knows every series and volume; the site's own server
// (client/server.ts) passes it through on the main domain. Links point at
// the site, never at the API.
import type { Request, Response } from "express";
import config from "../config/config.js";
import priceQueries from "../models/priceQueries.js";
import { slugify } from "../prices/stores/match.js";
import { sendError } from "../middlewares/errorHandler.js";
import { CHEAP_SERIES_BUDGETS } from "../prices/cheapSeries.js";
import { knownVolumesBySeries } from "../prices/service.js";
import { getAfterAnimeIndex } from "../prices/afterAnime/afterAnime.js";
import { getEditionsIndex } from "../prices/pagesService.js";
import { VOLUMES_BEING_RECHECKED } from "../prices/sitemapHold.js";

const site = () => config.CLIENT_URL?.replace(/\/+$/, "");

const XML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};
const escapeXml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => XML_ESCAPES[c]!);

// the same addresses the pages name as their canonical ones
const seriesPath = (name: string) => `/prices/series/${slugify(name)}`;

// a series whose address its page can open: every series route asks for a
// name of 2 letters or more, so a one-letter one (CLAMP's X, /prices/series/x)
// only ever answers 404 and is left out of the sitemap
export const hasOwnPage = (name: string) => slugify(name).length >= 2;
// an edition's own page (client/src/lib/pricePaths.ts editionCanonicalPath)
const editionPath = (name: string, key: string) =>
  `${seriesPath(name)}/${encodeURIComponent(key)}`;

const entry = (path: string, lastmod?: Date | null) =>
  `  <url><loc>${escapeXml(site() + path)}</loc>${
    lastmod
      ? `<lastmod>${new Date(lastmod).toISOString().slice(0, 10)}</lastmod>`
      : ""
  }</url>`;

// Built at most once an hour, and once at a time: it reads every series, and
// anyone can ask for it
const KEPT_MS = 60 * 60_000;
let kept: { at: number; xml: string } | null = null;
let building: Promise<string> | null = null;
export const forgetSitemap = () => {
  kept = null;
};

const sitemap = async (_req: Request, res: Response) => {
  if (!site()) {
    sendError(res, 503, "CLIENT_URL isn't set");
    return;
  }
  if (!kept || Date.now() - kept.at > KEPT_MS) {
    building ??= buildSitemap().finally(() => {
      building = null;
    });
    // (one that can't be built now: the last one still stands)
    const xml = await building.catch((e: unknown) => {
      if (!kept) throw e;
      return null;
    });
    if (xml) kept = { at: Date.now(), xml };
  }
  res
    .type("application/xml")
    .set("Cache-Control", "public, max-age=3600")
    .send(kept!.xml);
};

async function buildSitemap() {
  const [{ series }, bySeries, animeShows, editions] = await Promise.all([
    priceQueries.getSitemapEntries(),
    knownVolumesBySeries(),
    // only shows with an answer: one without is a near-empty page
    getAfterAnimeIndex().catch(() => []),
    // every omnibus and deluxe line saved, each its own page
    getEditionsIndex().catch(() => []),
  ]);
  // a series with no volumes known yet is a near-empty page: it joins once
  // its list is built (by a visit, or prices/seriesFiller.ts)
  const withVolumes = series.filter(
    (s) => hasOwnPage(s.name) && bySeries.get(slugify(s.name))?.size,
  );
  const listed = new Set(withVolumes.map((s) => slugify(s.name)));
  const urls = [
    entry("/"),
    entry("/faq"),
    entry("/new-releases"),
    entry("/about"),
    entry("/updates"),
    entry("/acknowledgements"),
    entry("/privacy"),
    entry("/series"),
    entry("/editions"),
    entry("/deals"),
    ...CHEAP_SERIES_BUDGETS.map((b) => entry(`/complete-series-under-${b}`)),
    entry("/after-the-anime"),
    ...animeShows
      .filter((show) => show.seasons > 0)
      .map((show) => entry(`/after-the-anime/${show.slug}`, show.checkedAt)),
    ...withVolumes.map((s) => entry(seriesPath(s.name), s.fetchedAt)),
    // only for series the sitemap lists: an edition page is its series'
    // page named for it, as near-empty without the volumes
    ...editions
      .filter((s) => listed.has(slugify(s.name)))
      .flatMap((s) =>
        s.lines.map((line) => entry(editionPath(s.name, line.key))),
      ),
    // no volume pages: they stay live, linked from their series' pages,
    // but Google spent its visits on them and sent next to no one
    // (prices/sitemapHold.ts). Only the ones it's still rechecking
    ...VOLUMES_BEING_RECHECKED.map((path) => entry(path)),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

// this host is the API, not the site: keep crawlers to the sitemap and the
// cover images the site's pages show
const robots = (_req: Request, res: Response) => {
  res
    .type("text/plain")
    .send(
      "User-agent: *\nAllow: /sitemap.xml\nAllow: /api/prices/cover/\nDisallow: /\n",
    );
};

export default { sitemap, robots };
