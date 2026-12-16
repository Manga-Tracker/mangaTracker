// What the emails and alerts bring: visits that arrived by one of their
// links ("?via=email", "?via=push-drop"), and the store links followed in
// those visits, by day and source. Never who, or to which book
import { prisma } from "../config/prisma.js";
import { statsDay } from "./visits.js";

// "email", "email-welcome", "push-out", "push-drop", "push-news"...
export const VIA = /^(email|push)(-[a-z]{2,12})?$/;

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
