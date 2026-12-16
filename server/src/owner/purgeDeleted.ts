// Accounts the owner deleted (owner/peopleRouter.ts), erased for good once
// they've been closed 30 days: until then the log can undo it. Once a day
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
    await prisma.user.delete({ where: { id } });
    await prisma.$executeRaw`DELETE FROM session WHERE (sess->>'userId')::int = ${id}`;
  }
  if (gone.length) console.log(`Erased ${gone.length} deleted account(s)`);
  return gone.length;
}

export const startPurgeDeleted = () =>
  startEvery("Erasing deleted accounts", purgeDeleted, {
    everyMs: DAY_MS,
    firstAfterMs: 10 * 60 * 1000,
  });
