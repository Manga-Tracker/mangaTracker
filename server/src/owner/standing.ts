// Whether an account may sign in: not while the owner has it suspended, nor
// once it's being deleted (owner/peopleActions.ts). Asked by every way of
// signing in (authController startSession); their sessions were already
// ended when it happened
import type { NextFunction, Request, Response } from "express";
import { prisma } from "../config/prisma.js";

const dateText = (d: Date) =>
  d.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "America/Los_Angeles",
  });

// what they're told, or null to let them in
export async function signInRefusal(userId: number, now = new Date()) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { suspendedUntil: true, suspendedReason: true, deletingAt: true },
  });
  if (!user) return null;
  if (user.deletingAt)
    return "This account has been closed. If that's a mistake, write to us within 30 days from the About page.";
  if (user.suspendedUntil && user.suspendedUntil > now)
    return `This account is suspended until ${dateText(user.suspendedUntil)}.${
      user.suspendedReason ? ` ${user.suspendedReason}` : ""
    } If you think it's a mistake, write to us from the About page.`;
  return null;
}

// Every signed-in request, not only signing in: a session that outlived a
// suspension or a closing (one restored by a request already in flight, or
// an undone unsuspend) is ended here, and the request goes on signed out.
// Kept a short while per account, so this isn't a database read per
// request; the owner's change forgets it at once (forgetStanding)
const STANDING_MS = 30_000;
const known = new Map<number, { at: number; refused: boolean }>();
// bumped when the owner changes an account's standing: a read that began
// before isn't kept after
const generation = new Map<number, number>();
export const forgetStanding = (userId: number) => {
  known.delete(userId);
  generation.set(userId, (generation.get(userId) ?? 0) + 1);
};

export async function enforceStanding(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  const userId = req.session?.userId;
  if (!userId) return next();
  let found = known.get(userId);
  if (!found || Date.now() - found.at > STANDING_MS) {
    const asked = generation.get(userId) ?? 0;
    try {
      found = { at: Date.now(), refused: Boolean(await signInRefusal(userId)) };
    } catch {
      // the database didn't answer: let the request decide on its own
      return next();
    }
    if (known.size > 10_000) known.clear();
    if ((generation.get(userId) ?? 0) === asked) known.set(userId, found);
  }
  if (!found.refused) return next();
  // a fresh, empty session in its place: the request goes on signed out
  req.session.regenerate(() => next());
}
