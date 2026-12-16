// Who gets into the owner area's routes (/api/owner), and how far.
// Anyone without a role is told there's nothing here (404), as before; a
// role short of what a route needs is told so (403). A change that's hard
// to take back also needs a sign-in in the last 30 minutes (freshSignIn):
// a session left open, or a stolen cookie, can see but not destroy
import type { NextFunction, Request, Response } from "express";
import { prisma } from "../config/prisma.js";
import { sendError } from "../middlewares/errorHandler.js";
import { reaches, roleOf, type OwnerRole } from "./roles.js";

export const FRESH_SIGN_IN_MS = 30 * 60 * 1000;

export const ownerArea =
  (needed: OwnerRole) =>
  async (req: Request, res: Response, next: NextFunction) => {
    const userId = req.session.userId;
    const account = userId
      ? await prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, username: true, ownerAs: true, role: true },
        })
      : null;
    const role = account ? roleOf(account) : null;
    if (!account || !role) return void sendError(res, 404, "Not found");
    if (!reaches(role, needed))
      return void sendError(
        res,
        403,
        "Your role in the owner area can't do that.",
      );
    res.locals.owner = { id: account.id, name: account.username, role };
    next();
  };

// when the session's sign-in stops counting as recent; null if it never did
// (a session from before sign-in times were kept)
export const freshUntil = (req: Request) =>
  req.session.signedInAt ? req.session.signedInAt + FRESH_SIGN_IN_MS : null;

export function freshSignIn(req: Request, res: Response, next: NextFunction) {
  const until = freshUntil(req);
  if (until && Date.now() < until) return next();
  res.status(403).json({
    error: [
      { msg: "For this, sign in again first. It keeps the owner area safe." },
    ],
    signInAgain: true,
  });
}
