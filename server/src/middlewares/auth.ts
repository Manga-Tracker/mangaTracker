import type { NextFunction, Request, Response } from "express";
import mangaQueries from "../models/mangaQueries.js";
import { sendError } from "./errorHandler.js";
import { ROW_ID } from "./validate.js";

const SIGN_IN = "Please sign in first.";
const NO_MANGA = "We couldn't find that manga.";

// only lets signed in users through
export function requireSignIn(req: Request, res: Response, next: NextFunction) {
  if (!req.session.userId) {
    sendError(res, 401, SIGN_IN);
    return;
  }
  next();
}

// Changes that would give someone a way back in later: a Google account
// linked, a first password, a new address for reset links. They need a
// sign-in from the last 15 minutes on this device (or the password, where
// asked), so a phone left unlocked or a copied cookie can't add one
const FRESH_SIGN_IN_MS = 15 * 60_000;
export const SIGN_IN_AGAIN =
  "Sign out and back in, then try this again. It keeps your account safe.";
export function signedInLately(req: Request, now = Date.now()) {
  const at = req.session.signedInAt;
  return typeof at === "number" && now - at < FRESH_SIGN_IN_MS;
}

// signed in AND the owner of the manga in :id. The manga is left on
// res.locals.manga so handlers don't load it again
export async function requireOwner(
  req: Request<{ id: string }>,
  res: Response,
  next: NextFunction,
) {
  const userId = req.session.userId;
  if (!userId) {
    sendError(res, 401, SIGN_IN);
    return;
  }
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < ROW_ID.min || id > ROW_ID.max) {
    sendError(res, 404, NO_MANGA);
    return;
  }
  const manga = await mangaQueries.getManga(id);
  if (!manga) {
    sendError(res, 404, NO_MANGA);
    return;
  }
  if (manga.userId !== userId) {
    sendError(res, 403, "That manga is on someone else's shelf.");
    return;
  }
  res.locals.manga = manga;
  next();
}
