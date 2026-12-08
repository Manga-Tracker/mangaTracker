// /api/collector/*: the shelf tools (collector.ts) and the stores' sales
// (storeSales.ts; the owner keeps them through salesRouter.ts).
// COLLECTOR_TOOLS=off answers 404 to all of them, as if they didn't exist
import { countryOf } from "../models/priceQueries.js";
import { Router, type RequestHandler } from "express";
import config from "../config/config.js";
import { requireSignIn } from "../middlewares/auth.js";
import { rateLimit } from "../middlewares/rateLimit.js";
import { getCalendar, getShelfTools } from "./collector.js";
import { dealLink } from "./deals.js";
import { salesRouter } from "./salesRouter.js";
import { runningSales } from "./storeSales.js";
import { isAffiliateUrl } from "../prices/stores/storeLinks.js";

const perMinute = (max: number) => rateLimit({ max, windowMs: 60_000 });
const switchedOn: RequestHandler = (_req, res, next) => {
  if (config.COLLECTOR_TOOLS === "off") {
    res.sendStatus(404);
    return;
  }
  next();
};

export const collectorRouter = Router();
collectorRouter.use(switchedOn);

// public: the price pages show them to everyone
collectorRouter.get("/deals", perMinute(120), async (_req, res) => {
  const sales = await runningSales();
  res.set("Cache-Control", "public, max-age=300");
  res.json({
    deals: sales.map((d) => {
      const url = dealLink(d.url);
      // whether it pays us, by the price pages' rule
      return { ...d, url, affiliate: isAffiliateUrl(url) };
    }),
  });
});

// the owner's own page for them
collectorRouter.use("/sales", perMinute(60), salesRouter);

// a shelf's own: signed in, and only ever their own
collectorRouter.get(
  "/shelf",
  requireSignIn,
  perMinute(30),
  async (req, res, next) => {
    try {
      res.json(
        await getShelfTools(req.session.userId!, countryOf(req.query.country)),
      );
    } catch (e) {
      next(e);
    }
  },
);
collectorRouter.get(
  "/calendar",
  requireSignIn,
  perMinute(30),
  async (req, res, next) => {
    try {
      res.json({ months: await getCalendar(req.session.userId!) });
    } catch (e) {
      next(e);
    }
  },
);
