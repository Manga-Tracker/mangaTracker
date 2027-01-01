// Read-only mode, switched on in the owner area's Settings for maintenance:
// readers can look but not change anything. Signing in, the owner area and
// the stores' own notices (purchases, renewals) and the phone apps' passes
// still go through, and so does anyone with a role in the owner area
import type { NextFunction, Request, Response } from "express";
import { prisma } from "../config/prisma.js";
import { roleOf } from "./roles.js";
import { readOnly } from "./siteSettings.js";

const STILL_OPEN = [
  // signing in and out (Google and Apple too; a new account through them
  // is let through, as their sign-in can't tell first from again)
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/google",
  "/api/auth/apple",
  "/api/owner",
  "/api/apple",
  "/api/google",
  "/api/account/plan/",
  // the phone apps' passes, which their price lookups need
  "/api/app/",
  "/api/email/",
  "/api/stats/click",
  "/api/stats/step",
];

export async function readOnlyMode(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (
    !readOnly() ||
    req.method === "GET" ||
    req.method === "HEAD" ||
    req.method === "OPTIONS"
  )
    return next();
  if (STILL_OPEN.some((path) => req.path.startsWith(path))) return next();
  // the owner and their team still work everywhere (reviews, sales...)
  const userId = req.session?.userId;
  if (userId) {
    const account = await prisma.user
      .findUnique({
        where: { id: userId },
        select: { username: true, ownerAs: true, role: true },
      })
      .catch(() => null);
    if (account && roleOf(account)) return next();
  }
  res
    .status(503)
    .set("Retry-After", "600")
    .json({
      error: [
        {
          msg: "Manga Tracker is read-only for now while it's being looked after. Try again soon.",
        },
      ],
    });
}
