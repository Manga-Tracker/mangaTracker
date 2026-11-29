// /api/history/year: the reader's year in manga (yearOf.ts), from their own
// shelf only. Signed in
import { Router } from "express";
import { requireSignIn } from "../middlewares/auth.js";
import { rateLimit } from "../middlewares/rateLimit.js";
import { yearAsked, yearOf } from "./yearOf.js";

export const historyRouter = Router();

historyRouter.get(
  "/year",
  requireSignIn,
  rateLimit({ max: 30, windowMs: 60_000 }),
  async (req, res, next) => {
    try {
      res.json(await yearOf(req.session.userId!, yearAsked(req.query.year)));
    } catch (e) {
      next(e);
    }
  },
);
