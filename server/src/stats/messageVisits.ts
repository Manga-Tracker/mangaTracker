// What the emails and alerts bring: visits that arrived by one of their
// links ("?via=email", "?via=push-drop"), and the store links followed in
// those visits, by day and source. Never who, or to which book
import { prisma } from "../config/prisma.js";
import { statsDay } from "./visits.js";

// every source a link of ours carries (digest/digestEmail.ts, push/
// pushRules.ts, push/pushSender.ts); nothing else is counted, so made-up
// ones can't clutter the owner's stats. Kept in step with the client's
// lib/stats.ts and pages/Owner/MessageStats.tsx
export const SOURCES = [
  "email",
  "email-welcome",
  "email-start",
  "email-back",
  // the owner's own emails (owner/emailRouter.ts)
  "email-owner",
  "push-out",
  "push-soon",
  "push-drop",
  "push-target",
  "push-arrived",
  "push-today",
  "push-news",
] as const;
export const VIA = new RegExp(`^(${SOURCES.join("|")})$`);

export async function countMessageVisit(
  via: string,
  what: "visit" | "click",
  now = new Date(),
) {
  if (!VIA.test(via)) return;
  const day = statsDay(now);
  const visits = what === "visit" ? 1 : 0;
  const clicks = what === "click" ? 1 : 0;
  // in one statement, so two at once are both counted
  await prisma.$executeRaw`
    INSERT INTO message_visits (day, via, visits, store_clicks)
    VALUES (${day}::date, ${via}, ${visits}, ${clicks})
    ON CONFLICT (day, via) DO UPDATE SET
      visits = message_visits.visits + ${visits},
      store_clicks = message_visits.store_clicks + ${clicks}`;
}

// the last `days` days, by source, most visits first
export async function messageVisits(days = 30, now = new Date()) {
  const since = new Date(statsDay(now).getTime() - (days - 1) * 86_400_000);
  const rows = await prisma.messageVisit.groupBy({
    by: ["via"],
    where: { day: { gte: since } },
    _sum: { visits: true, storeClicks: true },
  });
  return rows
    .map((r) => ({
      via: r.via,
      visits: r._sum.visits ?? 0,
      storeClicks: r._sum.storeClicks ?? 0,
    }))
    .sort((a, b) => b.visits - a.visits || a.via.localeCompare(b.via));
}
