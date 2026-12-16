// Accounts the owner deleted (owner/peopleRouter.ts), erased for good once
// they've been closed 30 days: until then the log can undo it. Once a day
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../config/prisma.js";
import { startEvery } from "../collector/fillShared.js";

const DAY_MS = 24 * 60 * 60 * 1000;
export const KEEP_DELETED_DAYS = 30;

export async function purgeDeleted(now = new Date()) {
  const cutoff = new Date(now.getTime() - KEEP_DELETED_DAYS * DAY_MS);
  const gone = await prisma.user.findMany({
    where: { deletingAt: { lte: cutoff } },
    select: { id: true },
  });
  for (const { id } of gone) {
    // (another server erasing the same one first, or any one failing,
    // leaves the rest to go on)
    try {
      await prisma.$transaction(async (tx) => {
        // their privacy requests stay, as the record they were answered, with
        // nothing left that points to them (how they asked, what they said)
        await tx.privacyRequest.updateMany({
          where: { userId: id },
          data: { contact: "(erased)", details: null },
        });
        await tx.user.delete({ where: { id } });
        await tx.$executeRaw`DELETE FROM session WHERE (sess->>'userId')::int = ${id}`;
        // "erased for good" holds for the log too: what it kept of them goes,
        // the lines themselves (who did what, and why) stay
        await tx.ownerAction.updateMany({
          where: { targetUserId: id },
          data: { before: Prisma.DbNull, after: Prisma.DbNull },
        });
        await tx.ownerAction.create({
          data: {
            actorName: "site",
            action: "user.erase",
            targetUserId: id,
            reason: `Deleted ${KEEP_DELETED_DAYS} days ago`,
          },
        });
      });
    } catch (e) {
      console.error(`erasing account ${id}:`, (e as Error).message);
    }
  }
  if (gone.length) console.log(`Erased ${gone.length} deleted account(s)`);
  return gone.length;
}

export const startPurgeDeleted = () =>
  startEvery("Erasing deleted accounts", purgeDeleted, {
    everyMs: DAY_MS,
    firstAfterMs: 10 * 60 * 1000,
  });
