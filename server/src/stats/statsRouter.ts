// /api/stats/*
//   GET  /        how the site is used (siteUse.ts): the owner only; anyone
//                 else is told there's nothing here
//   GET  /waiting  how many of readers' reports and fixes wait for the owner
//                 (waiting.ts); the owner only
//   POST /click   { url }  a store link was followed (storeClicks.ts). Public:
//                 most readers of the price pages aren't signed in
import { Router, type Request, type Response } from "express";
import { body, matchedData } from "express-validator";
import {
  requireModerator,
  requireOwnerOfSite,
} from "../middlewares/ownerOfSite.js";
import { rateLimit } from "../middlewares/rateLimit.js";
import { rejectInvalid } from "../middlewares/validate.js";
import userQueries from "../models/userQueries.js";
import { isCrawler } from "../prices/crawlers.js";
import { siteUse } from "./siteUse.js";
import { waitingForOwner } from "./waiting.js";
import { countClick } from "./storeClicks.js";

const perMinute = (max: number) => rateLimit({ max, windowMs: 60_000 });

// the owner trying their own links isn't a reader going to a store
async function isTheOwner(req: Request) {
  const { userId } = req.session;
  if (!userId) return false;
  return Boolean((await userQueries.getAccount(userId))?.isSiteOwner);
}

export const statsRouter = Router();

statsRouter.get(
  "/",
  perMinute(20),
  requireOwnerOfSite,
  async (req: Request, res: Response) => {
    res
      .set("Cache-Control", "no-store")
      .json(await siteUse(req.session.userId!));
  },
);

statsRouter.get(
  "/waiting",
  perMinute(60),
  requireModerator,
  async (_req: Request, res: Response) => {
    res.set("Cache-Control", "no-store").json(await waitingForOwner());
  },
);

statsRouter.post(
  "/click",
  perMinute(30),
  body("url").isString().isLength({ min: 1, max: 2000 }),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { url } = matchedData(req);
    if (!isCrawler(req.get("user-agent")) && !(await isTheOwner(req)))
      await countClick(url);
    res.status(204).end();
  },
);
