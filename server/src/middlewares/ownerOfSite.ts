import type { NextFunction, Request, Response } from "express";
import userQueries from "../models/userQueries.js";
import { sendError } from "./errorHandler.js";

// only the site's owner: see util/siteOwner.ts. Anyone else
// is told there's nothing here. For the owner's review pages (readers'
// anime fixes, reported reviews)
export async function requireOwnerOfSite(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const userId = req.session.userId;
  const account = userId ? await userQueries.getAccount(userId) : null;
  if (!account?.isSiteOwner) return void sendError(res, 404, "Not found");
  next();
}
