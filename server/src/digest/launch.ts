// When this server's emails (the welcome, the day-3 nudge, a new account's
// weekly email going on by itself) began: the moment the migration that
// shipped with them was applied, as the new code first started. Accounts
// made before are left as they were. Read once; null when it can't be
// (lifeRules.ts LIFE_EMAILS_SINCE stands in)
import { prisma } from "../config/prisma.js";

const SHIPPED_WITH = "20261231620000_message_visits";
let launched: Date | null | undefined;

export async function launchedAt(): Promise<Date | null> {
  if (launched !== undefined) return launched;
  const rows = await prisma.$queryRaw<{ finished_at: Date | null }[]>`
    SELECT finished_at FROM _prisma_migrations
    WHERE migration_name = ${SHIPPED_WITH} AND finished_at IS NOT NULL
    LIMIT 1`.catch(() => []);
  launched = rows[0]?.finished_at ?? null;
  return launched;
}
