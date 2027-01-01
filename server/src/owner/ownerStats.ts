// The owner area's Stats, from what's kept already (privacy policy: the
// days a signed-in reader opens it, their shelf's history, when accounts
// were made): readers active in a day, a week and a month, sign-ups, the
// weeks they come back after joining, and the most shelved series. Days
// are the owner's (Pacific), as the rest of the stats
import { prisma } from "../config/prisma.js";
import { ACTIVE, LEFT_OUT, dayIn, UNDATED } from "../stats/siteUse.js";
import { statsDay } from "../stats/visits.js";

const WEEKS = 6;

const day = (d: Date) => d.toISOString().slice(0, 10);
const minus = (d: Date, days: number) =>
  new Date(d.getTime() - days * 86_400_000);

// `ownerId`: left out of every count, as the rest of the page leaves them,
// and so are deleted, testers' and robots' accounts (LEFT_OUT; ACTIVE has none)
export async function readerStats(ownerId: number, now = new Date()) {
  const today = statsDay(now);
  const [active] = await prisma.$queryRaw<
    { day: number; week: number; month: number }[]
  >`
    SELECT
      COUNT(DISTINCT user_id) FILTER (WHERE day = ${today}::date)::int AS day,
      COUNT(DISTINCT user_id) FILTER (WHERE day > ${minus(today, 7)}::date)::int AS week,
      COUNT(DISTINCT user_id) FILTER (WHERE day > ${minus(today, 30)}::date)::int AS month
    FROM (${ACTIVE}) a
    WHERE day > ${minus(today, 30)}::date AND user_id <> ${ownerId}`;
  const [signups] = await prisma.$queryRaw<{ week: number; month: number }[]>`
    SELECT
      COUNT(*) FILTER (WHERE ${dayIn("created_at")} > ${minus(today, 7)}::date)::int AS week,
      COUNT(*) FILTER (WHERE ${dayIn("created_at")} > ${minus(today, 30)}::date)::int AS month
    FROM users
    WHERE created_at NOT IN (${UNDATED}) AND id <> ${ownerId}
      AND id NOT IN (${LEFT_OUT})`;

  // the weeks they joined, the last few, and of each the share active in
  // each week after (week 0: the week they joined)
  const firstWeek = minus(today, WEEKS * 7 - 1);
  const joined = await prisma.$queryRaw<{ id: number; joined: Date }[]>`
    SELECT id, ${dayIn("created_at")} AS joined FROM users
    WHERE ${dayIn("created_at")} >= ${firstWeek}::date
      AND created_at NOT IN (${UNDATED}) AND id <> ${ownerId}
      AND id NOT IN (${LEFT_OUT})`;
  // their active days, joined in the database (no list of ids sent)
  const activeDays = await prisma.$queryRaw<{ user_id: number; day: Date }[]>`
    SELECT DISTINCT a.user_id, a.day FROM (${ACTIVE}) a
    JOIN users u ON u.id = a.user_id
    WHERE ${dayIn("u.created_at")} >= ${firstWeek}::date
      AND u.created_at NOT IN (${UNDATED}) AND u.id <> ${ownerId}
      AND a.day >= ${firstWeek}::date`;
  const daysOf = new Map<number, Date[]>();
  for (const a of activeDays)
    daysOf.set(a.user_id, [...(daysOf.get(a.user_id) ?? []), a.day]);
  const weekOf = (d: Date) =>
    Math.floor((d.getTime() - firstWeek.getTime()) / (7 * 86_400_000));
  const cohorts = Array.from({ length: WEEKS }, (_, w) => {
    const members = joined.filter((j) => weekOf(j.joined) === w);
    const weeksSince = WEEKS - 1 - w;
    const back = Array.from({ length: weeksSince + 1 }, (_, k) => {
      if (!members.length) return null;
      const came = members.filter((m) =>
        (daysOf.get(m.id) ?? []).some((d) => weekOf(d) - w === k),
      ).length;
      return Math.round((came / members.length) * 100);
    });
    return {
      week: day(minus(firstWeek, -7 * w)),
      size: members.length,
      back,
    };
  }).reverse();

  const shelved = await prisma.$queryRaw<{ name: string; readers: number }[]>`
    SELECT MIN(name) AS name, COUNT(DISTINCT user_id)::int AS readers
    FROM manga WHERE user_id IS NOT NULL AND user_id <> ${ownerId}
      AND user_id NOT IN (${LEFT_OUT})
    GROUP BY lower(name)
    ORDER BY readers DESC, name
    LIMIT 10`;

  return {
    active: active ?? { day: 0, week: 0, month: 0 },
    // how many of the month's come on a given day
    stickiness:
      active && active.month
        ? Math.round((active.day / active.month) * 100)
        : null,
    signups: signups ?? { week: 0, month: 0 },
    cohorts,
    shelved,
  };
}
