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
import { firstSteps, noteStep, STEPS, type Step } from "./firstSteps.js";
import { isLeftOut, siteUse } from "./siteUse.js";
import { waitingForOwner } from "./waiting.js";
import { countClick, storeOfLink } from "./storeClicks.js";
import { countMessageVisit, messageVisits, VIA } from "./messageVisits.js";

const perMinute = (max: number) => rateLimit({ max, windowMs: 60_000 });

// the owner or a tester trying the links isn't a reader going to a store
async function isNoReader(req: Request) {
  const { userId } = req.session;
  if (!userId) return false;
  if ((await userQueries.getAccount(userId))?.isSiteOwner) return true;
  return isLeftOut(userId);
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
  // the email or alert this visit came by, when it did
  body("via").optional().isString().matches(VIA),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { url, via } = matchedData(req);
    if (!isCrawler(req.get("user-agent")) && !(await isNoReader(req))) {
      await countClick(url);
      if (via && storeOfLink(url)) await countMessageVisit(via, "click");
    }
    res.status(204).end();
  },
);

// POST /arrived { via }  a visit that came by an email's or alert's link
statsRouter.post(
  "/arrived",
  perMinute(30),
  body("via").isString().matches(VIA),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { via } = matchedData(req);
    if (!isCrawler(req.get("user-agent")) && !(await isNoReader(req)))
      await countMessageVisit(via, "visit");
    res.status(204).end();
  },
);

// POST /step { step }  a new reader got this far towards their first series
// (firstSteps.ts). Signed in only; anyone it isn't kept for is told the same
statsRouter.post(
  "/step",
  perMinute(60),
  body("step").isIn(STEPS),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { userId } = req.session;
    if (userId) await noteStep(userId, matchedData(req).step as Step);
    res.status(204).end();
  },
);

// GET /steps  the owner's: how far new readers got, the last 30 days
statsRouter.get(
  "/steps",
  perMinute(30),
  requireOwnerOfSite,
  async (req: Request, res: Response) => {
    res
      .set("Cache-Control", "no-store")
      .json(await firstSteps(req.session.userId!));
  },
);

// GET /messages  the owner's: what each kind of email and alert brought,
// the last 30 days
statsRouter.get(
  "/messages",
  perMinute(30),
  requireOwnerOfSite,
  async (_req: Request, res: Response) => {
    res
      .set("Cache-Control", "no-store")
      .json({ sources: await messageVisits() });
  },
);
