// A search engine's visit: it gets what's saved and never sets off a
// catalog lookup (AniList, Google Books, Open Library). Applebot read 240
// series pages in an hour, and each asked the catalogs to rebuild its list:
// AniList turned us away 130 times and Google's day of lookups ran out,
// leaving visitors' series pages without new volumes for 6 hours. A
// crawler's page loses nothing: the sitemap only lists series whose list is
// saved, and the background filler keeps those lists fresh
import { noteCrawler } from "../owner/health.js";
import { AsyncLocalStorage } from "node:async_hooks";
import type { NextFunction, Request, Response } from "express";
import { isCrawler } from "./crawlers.js";

const visit = new AsyncLocalStorage<true>();

export const inCrawlerVisit = () => visit.getStore() === true;

// runs `run` as a crawler's visit (tests, and the middleware below)
export const asCrawlerVisit = <T>(run: () => T) => visit.run(true, run);

export function markCrawlerVisits(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  if (isCrawler(req.get("user-agent"))) {
    // counted by name for the owner area's Health page
    noteCrawler(req.get("user-agent"));
    asCrawlerVisit(next);
  } else next();
}
