// /api/reviews/*  readers' reviews of a volume. Reading is public; writing
// and flagging need a sign-in (and are limited again per account, in
// reviews/reviews.ts)
import { Router } from "express";
import reviews from "../controllers/reviewsController.js";
import { peopleAndCrawlers, rateLimit } from "../middlewares/rateLimit.js";

const perMinute = (max: number) => rateLimit({ max, windowMs: 60_000 });
// read as a page opens: a search engine rendering pages quickly gets its own,
// bigger allowance (routes/pricesRouter.ts pageData)
const pageData = (max: number) =>
  peopleAndCrawlers(perMinute(max), perMinute(600));

export const reviewsRouter = Router();

reviewsRouter.get("/volume/:isbn", pageData(60), reviews.ofVolume);
// A rating is one tap on a star, and another to change or take it back, so
// these get room for someone tapping through their volumes. Words are held
// to a few volumes an hour per reader (reviews/reviewRules.ts)
reviewsRouter.put("/volume/:isbn", perMinute(60), reviews.write);
reviewsRouter.delete("/volume/:isbn", perMinute(60), reviews.remove);
// asked by every series page someone opens, so it gets more room
reviewsRouter.get("/shelf", pageData(120), reviews.onShelf);
// one tap on a star, like the two above
reviewsRouter.put("/shelf/:manga/:volume", perMinute(60), reviews.writeOnShelf);
reviewsRouter.delete(
  "/shelf/:manga/:volume",
  perMinute(60),
  reviews.removeOnShelf,
);
reviewsRouter.get("/reported", perMinute(60), reviews.reported);
// the owner's page's site numbers: counts over whole tables, so a few a minute
reviewsRouter.get("/stats", perMinute(10), reviews.stats);
reviewsRouter.post("/:id/flag", perMinute(20), reviews.flag);
reviewsRouter.post("/:id/decide", perMinute(60), reviews.decide);
