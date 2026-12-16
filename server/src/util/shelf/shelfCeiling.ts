// The most series one shelf can hold, whatever the plan: far past any
// collection (the largest seen is a few hundred), so it never stops a
// reader, only a script filling a shelf to make every read of it heavy.
// Imports and undo aren't held to the free plan's limit (plan/planRules.ts);
// they are held to this
import { prisma } from "../../config/prisma.js";

export const MOST_SERIES = 5000;
export const CEILING_MESSAGE = `A shelf holds at most ${MOST_SERIES} series.`;

export async function roomOnShelf(userId: number, adding: number) {
  const has = await prisma.manga.count({ where: { userId } });
  return has + adding <= MOST_SERIES;
}
