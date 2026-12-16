import type { NextFunction, Request, Response } from "express";
import userQueries from "../models/userQueries.js";
import { prisma } from "../config/prisma.js";
import { ownerArea } from "../owner/ownerAccess.js";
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

// The review queues (reported reviews, anime fixes, missing edition books):
// the owner, or a moderator they've given the role to (owner/roles.ts)
export const requireModerator = ownerArea("moderator");

// a queue decision, in the owner area's log with who made it. A decision
// carries no reason of its own: its kind is what it says
export const noteDecision = (
  res: Response,
  action: string,
  target: string,
  after: unknown,
) =>
  prisma.ownerAction
    .create({
      data: {
        actorId: res.locals.owner.id,
        actorName: res.locals.owner.name,
        action,
        target: target.slice(0, 300),
        reason: "Decided from the review queue",
        after: JSON.parse(JSON.stringify(after)),
      },
    })
    .catch((e: Error) => console.error("logging a decision:", e.message));
