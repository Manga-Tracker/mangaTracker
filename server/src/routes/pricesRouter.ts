// /api/prices/*  public: anyone can search volumes and compare prices.
// Each route has its own per-visitor allowance (rateLimit), sized to how
// it's used and how much it can cost us upstream
import { Router, type RequestHandler } from "express";
import prices from "../controllers/pricesController.js";
import { recentPricesForApps } from "../prices/cardPrices.js";
import { requireSignIn } from "../middlewares/auth.js";
import { peopleAndCrawlers, rateLimit } from "../middlewares/rateLimit.js";

const perMinute = (max: number) => rateLimit({ max, windowMs: 60_000 });
// what a page asks for as it opens, where a crawler only ever gets what's
// saved (the controller checks isCrawler or crawlerVisit.ts holds lookups
// back). Google renders pages from a few addresses, quickly: refused at a
// person's allowance, a page can come out blank, which Google counts as a
// "soft 404" (73 pages in Search Console, 2026-12). Crawlers get their own,
// bigger one
const pageData = (max: number) =>
  peopleAndCrawlers(perMinute(max), perMinute(600));

export const pricesRouter = Router();
pricesRouter.use(recentPricesForApps);

pricesRouter.get("/search", perMinute(40), prices.search);
// Canadian prices, sandboxed in prices/canada; before "/:isbn" so it isn't read as one
pricesRouter.get("/ca/:isbn", perMinute(20), prices.canadaVolume);
// typeahead: called as people type, so it gets a bigger allowance
pricesRouter.get("/series-search", perMinute(120), prices.seriesSearch);
pricesRouter.get("/series-near", perMinute(60), prices.seriesNear);
// a volume out in Japan: its Japanese name and ISBN, for its stores
pricesRouter.get("/japan-volume", perMinute(30), prices.japanVolume);
// a search list's saved covers (client lib/anilist.ts listCovers)
pricesRouter.get("/series-covers", perMinute(120), prices.seriesCovers);
pricesRouter.get("/highlights", perMinute(60), prices.highlights);
// the About page's "volumes priced" count, worked out hourly
pricesRouter.get("/stats", perMinute(60), prices.stats);
pricesRouter.get("/deals", perMinute(60), prices.deals);
// each volume's known price, as Buy next shows it (the app's shelf strip)
pricesRouter.get("/known", pageData(60), prices.known);
// and the store each one is at, for a series page's "See stores"
pricesRouter.get("/copies", pageData(60), prices.copies);
// and with a free look at the ones that need it: a few openings a minute
pricesRouter.get("/copies/check", perMinute(10), prices.copiesChecked);
pricesRouter.get(
  "/deals/shelf",
  requireSignIn,
  perMinute(30),
  prices.dealsMine,
);
pricesRouter.get("/cheap-series", perMinute(60), prices.cheapSeries);
pricesRouter.get("/series-index", perMinute(60), prices.seriesIndex);
pricesRouter.get("/editions-index", perMinute(60), prices.editionsIndex);
pricesRouter.get("/series", pageData(40), prices.series);
// a look for its box sets at the free sources, when the saved answer is old
pricesRouter.get("/series-sets", pageData(20), prices.seriesSets);
// its omnibus and deluxe lines, for a reader collecting one
pricesRouter.get("/editions", pageData(40), prices.editions);
// pictures, not pages: Google counted 160 covers as pages it wouldn't
// index (or couldn't find, for one we have no picture of). Link previews
// still use them; only search results leave them out
pricesRouter.use("/cover", (_req, res, next) => {
  res.set("X-Robots-Tag", "noindex");
  next();
});
// covers: a series page loads 30+ at once
// (before /cover/:isbn, or "series" would be read as an ISBN)
pricesRouter.get("/cover/series", perMinute(600), prices.seriesCover);
// an anime's banner, for its After the anime page
pricesRouter.get("/cover/banner", perMinute(120), prices.animeBanner);
// a shared shelf's link-preview picture. Under /cover/ so Cloudflare keeps
// it like the covers
pricesRouter.get("/cover/shelf/:code", perMinute(60), prices.shelfCardImage);
pricesRouter.get("/cover/:isbn", perMinute(600), prices.cover);
// link previews; cheap database reads
pricesRouter.get("/summary/volume/:isbn", perMinute(300), prices.volumeSummary);
// a scanned barcode (Open Library at most, never a paid search)
pricesRouter.get("/scan/:isbn", perMinute(60), prices.scan);
pricesRouter.get("/summary/series", perMinute(300), prices.seriesSummary);
// last, so the names above aren't read as an ISBN. A volume page asks twice:
// its stored prices (?stored=1), then a live check, the only call that can
// spend a paid search. Each has its own allowance, so the first doesn't use
// up the second's
const storedVolume = pageData(30);
const liveVolume = pageData(30);
const volumeAllowance: RequestHandler = (req, res, next) =>
  (req.query.stored === "1" ? storedVolume : liveVolume)(req, res, next);
pricesRouter.get("/:isbn", volumeAllowance, prices.volume);
