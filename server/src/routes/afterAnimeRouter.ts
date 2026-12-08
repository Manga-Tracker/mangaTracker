// /api/after-anime/*  where a series' anime leaves its manga. Reading is
// public; so is suggesting a correction, a few at a time
import { Router } from "express";
import afterAnime from "../controllers/afterAnimeController.js";
import { peopleAndCrawlers, rateLimit } from "../middlewares/rateLimit.js";

const perMinute = (max: number) => rateLimit({ max, windowMs: 60_000 });

export const afterAnimeRouter = Router();

// a crawler gets only what's stored (the controller's mayAsk), so search
// engines reading every guide aren't cut off at a reader's 40 a minute
afterAnimeRouter.get(
  "/",
  peopleAndCrawlers(perMinute(40), perMinute(600)),
  afterAnime.show,
);
afterAnimeRouter.get("/index", perMinute(60), afterAnime.index);
afterAnimeRouter.get("/buy", perMinute(60), afterAnime.buy);
afterAnimeRouter.post(
  "/fix",
  rateLimit({ max: 5, windowMs: 10 * 60_000 }),
  afterAnime.suggest,
);
afterAnimeRouter.get("/fixes", perMinute(60), afterAnime.review);
afterAnimeRouter.post("/fixes/:id", perMinute(60), afterAnime.decide);
