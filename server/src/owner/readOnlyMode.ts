// Read-only mode, switched on in the owner area's Settings for maintenance:
// readers can look but not change anything. Signing in, the owner area and
// the stores' own notices (purchases, renewals) still go through
import type { NextFunction, Request, Response } from "express";
import { readOnly } from "./siteSettings.js";

const STILL_OPEN = [
  "/api/auth/",
  "/api/owner",
  "/api/apple",
  "/api/google",
  "/api/email/",
  "/api/stats/click",
];

export function readOnlyMode(req: Request, res: Response, next: NextFunction) {
  if (
    !readOnly() ||
    req.method === "GET" ||
    req.method === "HEAD" ||
    req.method === "OPTIONS"
  )
    return next();
  if (STILL_OPEN.some((path) => req.path.startsWith(path))) return next();
  res
    .status(503)
    .set("Retry-After", "600")
    .json({
      error: [
        {
          msg: "Manga Tracker is read-only for a few minutes while it's being looked after. Try again soon.",
        },
      ],
    });
}
