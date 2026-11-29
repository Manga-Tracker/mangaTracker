// A job only one server runs at a time: the run holds a database lock while
// it works, and another server's run skips its turn ("locked"). The lock is
// the run's transaction's, so it's let go when the run ends, even if the
// server dies mid-run (the price sweep does the same, collector/sweep.ts)
import { prisma } from "../config/prisma.js";

export function oneAtATime<T>(
  key: string,
  run: () => Promise<T>,
  // the longest a run may take, with room to spare
  mostMs: number,
): Promise<T | "locked"> {
  return prisma.$transaction(
    async (tx) => {
      const [lock] = await tx.$queryRaw<{ got: boolean }[]>`
        SELECT pg_try_advisory_xact_lock(hashtext(${key})) AS got`;
      if (!lock?.got) return "locked" as const;
      return run();
    },
    { timeout: mostMs, maxWait: 10_000 },
  );
}
