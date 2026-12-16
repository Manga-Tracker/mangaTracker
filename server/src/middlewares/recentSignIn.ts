// For changes that could hand the account to someone else (a sign-in way
// added, an email to reset the password with, deleting it), when there's
// no password to ask for: the session must have signed in lately. A
// session left open on a shared or stolen device can't do them
import type { NextFunction, Request, Response } from "express";

export const RECENT_SIGN_IN_MS = 30 * 60 * 1000;

export const signedInLately = (req: Request) =>
  Date.now() - (req.session.signedInAt ?? 0) < RECENT_SIGN_IN_MS;

export const SIGN_IN_AGAIN =
  "For your account's safety, sign out and sign in again, then try this.";

export function recentSignIn(req: Request, res: Response, next: NextFunction) {
  if (signedInLately(req)) return next();
  res.status(403).json({ error: [{ msg: SIGN_IN_AGAIN }], signInAgain: true });
}
