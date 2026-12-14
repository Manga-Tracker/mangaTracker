import type { NextFunction, Request, Response } from "express";
import config from "../config/config.js";
import userQueries from "../models/userQueries.js";
import { sendError } from "./errorHandler.js";

// the owner is the account named in ADMIN_USERNAME
export const isOwnersName = (username: string | undefined) =>
  Boolean(config.ADMIN_USERNAME) && username === config.ADMIN_USERNAME;

// only the site's owner: the account named in ADMIN_USERNAME. Anyone else
// is told there's nothing here. For the owner's review pages (readers'
// anime fixes, reported reviews)
export async function requireOwnerOfSite(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const userId = req.session.userId;
  const account = userId ? await userQueries.getAccount(userId) : null;
  if (!isOwnersName(account?.username))
    return void sendError(res, 404, "Not found");
  next();
}
