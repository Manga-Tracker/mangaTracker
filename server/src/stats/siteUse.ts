// How the site is used, for the owner's stats page (/owner/stats): who joined, who
// came back, what they did, and which stores they went to. Read from the
// database each time: only the owner asks. The owner's own account is in the
// list of readers, marked, and left out of every count. Accounts the owner
// deleted are left out everywhere, though they're kept 30 days to undo it,
// and so are testers' and Google's robots' (LEFT_OUT).
//
// A reader is "active" on a day they opened the site or app signed in
// (user_visits) or their shelf changed (shelf_events, which goes back
// further). Days are Pacific (visits.ts STATS_ZONE)
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../config/prisma.js";
import { STATS_ZONE, statsDay } from "./visits.js";

export const CHART_DAYS = 30;
const READERS_LISTED = 200;

// "YYYY-MM-DD" throughout
type Day = string;

export type SiteUse = {
  today: Day;
  // the first visit and store click kept; null before there is one
  visitsSince: Day | null;
  clicksSince: Day | null;
  people: {
    total: number;
    joinedToday: number;
    // the last 7 days, today included, and the 7 before them
    joinedWeek: number;
    joinedWeekBefore: number;
    activeToday: number;
    activeWeek: number;
    // null until visits have been kept for both weeks: before that only
    // shelf changes are known, and the two can't be compared
    activeWeekBefore: number | null;
  };
  // how far everyone who joined has got
  steps: { joined: number; added: number; cameBack: number; week: number };
  days: { day: Day; joined: number; active: number }[];
  clicks: {
    week: number;
    // the last 30 days, most followed first
    stores: { store: string; clicks: number; paid: number }[];
  };
  // what readers keep here, and how many readers do
  kept: {
    books: Kept;
    bought: Kept;
    toBuy: Kept;
    priceAlerts: Kept;
    reviews: Kept;
    phoneAlerts: Kept;
  };
  plans: { paying: number; early: number; free: number };
  // visitors without an account whose price search went out to the stores
  guestsThisMonth: number;
  readers: Reader[];
};
type Kept = { total: number; readers: number };
export type Reader = {
  id: number;
  name: string;
  isOwner: boolean;
  joined: Day;
  // made before join dates were kept: `joined` is the day that began
  joinedEarlier: boolean;
  // null: not since either was kept
  lastActive: Day | null;
  // in the last 30 days
  activeDays: number;
  changes: number;
  series: number;
  books: number;
  bought: number;
  toBuy: number;
  reviews: number;
};

const dayText = (date: Date) => date.toISOString().slice(0, 10);
const daysBefore = (day: Date, n: number) =>
  new Date(day.getTime() - n * 86_400_000);

// a moment's day on the owner's clock
export const dayIn = (column: string) =>
  Prisma.raw(`(${column} AT TIME ZONE '${STATS_ZONE}')::date`);

// Google Play tries each new version of the app with robots that sign up
// with addresses of its own
export const ROBOT_EMAIL = "%@cloudtestlabaccounts.com";
// Still on People, but in none of the numbers: deleted by the owner and
// waiting to be erased (owner/purgeDeleted.ts), marked as not a reader by
// the owner (a tester), or one of Google's robots
export const LEFT_OUT = Prisma.sql`
  SELECT id FROM users WHERE deleting_at IS NOT NULL OR not_counted
    OR recovery_email LIKE ${ROBOT_EMAIL}`;
export async function isLeftOut(userId: number) {
  const found = await prisma.$queryRaw<unknown[]>`
    SELECT 1 FROM (${LEFT_OUT}) x WHERE x.id = ${userId}`;
  return found.length > 0;
}
export const ACTIVE = Prisma.sql`
  SELECT user_id, day FROM user_visits WHERE user_id NOT IN (${LEFT_OUT})
  UNION
  SELECT user_id, ${dayIn("at")} AS day FROM shelf_events
  WHERE user_id NOT IN (${LEFT_OUT})`;
// Accounts made before join dates were kept all carry the one moment the
// column was added (migration 20261214000000): no two real ones share theirs
export const UNDATED = Prisma.sql`
  SELECT created_at FROM users GROUP BY created_at HAVING COUNT(*) > 1`;

export async function siteUse(
  ownerId: number,
  now = new Date(),
): Promise<SiteUse> {
  const today = statsDay(now);
  const week = daysBefore(today, 6);
  const weekBefore = daysBefore(today, 13);
  const chartStart = daysBefore(today, CHART_DAYS - 1);
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  const [people, days, since, stores, weekClicks, kept, readers, guests] =
    await Promise.all([
      prisma.$queryRaw<Record<string, number>[]>`
        WITH active AS (${ACTIVE}),
        one AS (
          SELECT u.id,
            CASE WHEN u.created_at IN (${UNDATED}) THEN NULL
              ELSE ${dayIn("u.created_at")} END AS joined,
            ${dayIn("u.created_at")} AS known_from,
            u.manga_count, u.plan, u.plan_until,
            (u.apple_subscription IS NOT NULL
              OR u.google_purchase_token IS NOT NULL) AS subscribed,
            EXISTS (SELECT 1 FROM shelf_events e WHERE e.user_id = u.id)
              AS changed
          FROM users u
          WHERE u.id <> ${ownerId} AND u.id NOT IN (${LEFT_OUT})
        )
        SELECT
          COUNT(*)::int AS "total",
          COUNT(*) FILTER (WHERE joined = ${today}::date)::int AS "joinedToday",
          COUNT(*) FILTER (WHERE joined >= ${week}::date)::int AS "joinedWeek",
          COUNT(*) FILTER (WHERE joined >= ${weekBefore}::date
            AND joined < ${week}::date)::int AS "joinedWeekBefore",
          COUNT(*) FILTER (WHERE id IN (SELECT user_id FROM active
            WHERE day = ${today}::date))::int AS "activeToday",
          COUNT(*) FILTER (WHERE id IN (SELECT user_id FROM active
            WHERE day >= ${week}::date))::int AS "activeWeek",
          COUNT(*) FILTER (WHERE id IN (SELECT user_id FROM active
            WHERE day >= ${weekBefore}::date AND day < ${week}::date))::int
            AS "activeWeekBefore",
          COUNT(*) FILTER (WHERE manga_count > 0 OR changed)::int AS "added",
          COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM active a
            WHERE a.user_id = one.id AND a.day > one.known_from))::int
            AS "cameBack",
          COUNT(*) FILTER (WHERE plan = 'collector' AND subscribed
            AND (plan_until IS NULL OR plan_until > ${now}))::int AS "paying",
          COUNT(*) FILTER (WHERE plan = 'early')::int AS "early"
        FROM one`,
      prisma.$queryRaw<{ day: Date; joined: number; active: number }[]>`
        WITH active AS (${ACTIVE})
        SELECT d::date AS day,
          (SELECT COUNT(*) FROM users u WHERE u.id <> ${ownerId}
            AND u.id NOT IN (${LEFT_OUT})
            AND ${dayIn("u.created_at")} = d::date
            AND u.created_at NOT IN (${UNDATED}))::int AS joined,
          (SELECT COUNT(*) FROM active a WHERE a.user_id <> ${ownerId}
            AND a.day = d::date)::int AS active
        FROM generate_series(${chartStart}::date, ${today}::date, '1 day') d
        ORDER BY d`,
      prisma.$queryRaw<{ visits: Date | null; clicks: Date | null }[]>`
        SELECT (SELECT MIN(day) FROM user_visits) AS visits,
          (SELECT MIN(day) FROM store_clicks) AS clicks`,
      prisma.$queryRaw<{ store: string; clicks: number; paid: number }[]>`
        SELECT store, SUM(clicks)::int AS clicks,
          COALESCE(SUM(clicks) FILTER (WHERE affiliate), 0)::int AS paid
        FROM store_clicks WHERE day >= ${chartStart}::date
        GROUP BY store ORDER BY clicks DESC, store`,
      prisma.storeClick.aggregate({
        where: { day: { gte: week } },
        _sum: { clicks: true },
      }),
      prisma.$queryRaw<(Kept & { what: keyof SiteUse["kept"] })[]>`
        WITH books AS (
          SELECT m.user_id, b.bought_on, b.paid_cents
          FROM owned_books b JOIN manga m ON m.id = b.manga_id
        ),
        kept AS (
          SELECT 'books' AS what, user_id FROM books
          UNION ALL SELECT 'bought', user_id FROM books
            WHERE bought_on IS NOT NULL OR paid_cents IS NOT NULL
          UNION ALL SELECT 'toBuy', user_id FROM to_buy
          UNION ALL SELECT 'priceAlerts', user_id FROM to_buy
            WHERE alert_cents IS NOT NULL
          UNION ALL SELECT 'reviews', user_id FROM volume_reviews
          UNION ALL SELECT 'phoneAlerts', user_id FROM push_subscriptions
        )
        SELECT what, COUNT(*)::int AS total,
          COUNT(DISTINCT user_id)::int AS readers
        FROM kept
        WHERE user_id <> ${ownerId} AND user_id NOT IN (${LEFT_OUT})
        GROUP BY what`,
      prisma.$queryRaw<
        (Omit<Reader, "joined" | "lastActive" | "isOwner"> & {
          joined: Date;
          lastActive: Date | null;
        })[]
      >`
        WITH active AS (
          SELECT user_id, MAX(day) AS last,
            COUNT(*) FILTER (WHERE day >= ${chartStart}::date)::int AS days
          FROM (${ACTIVE}) every_day GROUP BY user_id
        ),
        changed AS (
          SELECT user_id, COUNT(*)::int AS n FROM shelf_events
          WHERE ${dayIn("at")} >= ${chartStart}::date GROUP BY user_id
        ),
        books AS (
          SELECT m.user_id, COUNT(*)::int AS n,
            COUNT(*) FILTER (WHERE b.bought_on IS NOT NULL
              OR b.paid_cents IS NOT NULL)::int AS bought
          FROM owned_books b JOIN manga m ON m.id = b.manga_id
          GROUP BY m.user_id
        )
        SELECT u.id, u.username AS name,
          ${dayIn("u.created_at")} AS joined,
          u.created_at IN (${UNDATED}) AS "joinedEarlier",
          active.last AS "lastActive",
          COALESCE(active.days, 0) AS "activeDays",
          COALESCE(changed.n, 0) AS changes,
          u.manga_count AS series,
          COALESCE(books.n, 0) AS books,
          COALESCE(books.bought, 0) AS bought,
          (SELECT COUNT(*) FROM to_buy t WHERE t.user_id = u.id)::int
            AS "toBuy",
          (SELECT COUNT(*) FROM volume_reviews r WHERE r.user_id = u.id)::int
            AS reviews
        FROM users u
        LEFT JOIN active ON active.user_id = u.id
        LEFT JOIN changed ON changed.user_id = u.id
        LEFT JOIN books ON books.user_id = u.id
        WHERE u.id NOT IN (${LEFT_OUT})
        ORDER BY active.last DESC NULLS LAST, "activeDays" DESC,
          changes DESC, u.created_at DESC, u.id DESC
        LIMIT ${READERS_LISTED}`,
      prisma.guestSearch.count({ where: { month } }),
    ]);

  const count = (name: string) => people[0]?.[name] ?? 0;
  const keptOf = (what: keyof SiteUse["kept"]): Kept => {
    const found = kept.find((one) => one.what === what);
    return { total: found?.total ?? 0, readers: found?.readers ?? 0 };
  };
  const visits = since[0]?.visits ?? null;
  const clicks = since[0]?.clicks ?? null;

  return {
    today: dayText(today),
    visitsSince: visits && dayText(visits),
    clicksSince: clicks && dayText(clicks),
    people: {
      total: count("total"),
      joinedToday: count("joinedToday"),
      joinedWeek: count("joinedWeek"),
      joinedWeekBefore: count("joinedWeekBefore"),
      activeToday: count("activeToday"),
      activeWeek: count("activeWeek"),
      activeWeekBefore:
        visits && visits <= weekBefore ? count("activeWeekBefore") : null,
    },
    steps: {
      joined: count("total"),
      added: count("added"),
      cameBack: count("cameBack"),
      week: count("activeWeek"),
    },
    days: days.map((one) => ({ ...one, day: dayText(one.day) })),
    clicks: { week: weekClicks._sum.clicks ?? 0, stores },
    kept: {
      books: keptOf("books"),
      bought: keptOf("bought"),
      toBuy: keptOf("toBuy"),
      priceAlerts: keptOf("priceAlerts"),
      reviews: keptOf("reviews"),
      phoneAlerts: keptOf("phoneAlerts"),
    },
    plans: {
      paying: count("paying"),
      early: count("early"),
      free: count("total") - count("paying") - count("early"),
    },
    guestsThisMonth: guests,
    readers: readers.map((one) => ({
      ...one,
      isOwner: one.id === ownerId,
      joined: dayText(one.joined),
      lastActive: one.lastActive && dayText(one.lastActive),
    })),
  };
}
