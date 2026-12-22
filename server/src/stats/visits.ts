// The days each reader opened the site or app signed in, for the owner's
// stats page (siteUse.ts). Sessions can't say: they're renewed, signed out
// of and cleared away
import { prisma } from "../config/prisma.js";
import { clockIn } from "../push/readerTime.js";

// the owner's clock: every day on the stats page is a Pacific one
export const STATS_ZONE = "America/Los_Angeles";
export const statsDay = (now = new Date()) =>
  new Date(`${clockIn(STATS_ZONE, now).day}T00:00:00Z`);

// Asked each time the site or app opens (authController.ts me): the first of
// the day is kept, the rest change nothing. Signing in never fails over it
// `fromApp`: opened in the phone app. Noted on the account too, at most once
// a day, so emails don't offer the app to someone who has it (digest/hasApp.ts)
export async function noteVisit(
  userId: number,
  now = new Date(),
  fromApp = false,
) {
  try {
    await prisma.userVisit.createMany({
      data: [{ userId, day: statsDay(now) }],
      skipDuplicates: true,
    });
    if (fromApp)
      await prisma.user.updateMany({
        where: {
          id: userId,
          OR: [
            { appSeenAt: null },
            { appSeenAt: { lt: new Date(now.getTime() - 24 * 60 * 60_000) } },
          ],
        },
        data: { appSeenAt: now },
      });
  } catch (e) {
    console.error("A visit wasn't kept:", e instanceof Error ? e.message : e);
  }
}
