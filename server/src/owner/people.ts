// The owner area's People: every reader, found and filtered, and one
// reader's whole page (their shelf, reviews, to-buy, follows, what they've
// done and what's been done to them). Read only; changes are in
// peopleActions.ts. Days are Pacific, as the stats page has them
import {
  cameFromSaid,
  cameFromShort,
  type CameFrom,
} from "../stats/cameFrom.js";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../config/prisma.js";
import { dayIn, LEFT_OUT, ROBOT_EMAIL, UNDATED } from "../stats/siteUse.js";
import { statsDay } from "../stats/visits.js";
import { roleOf, type OwnerRole } from "./roles.js";

export const FILTERS = [
  "all",
  "new",
  "active",
  "never",
  "big",
  "reviewers",
  "unreviewed",
  "premium",
  "team",
  "sharing",
  "suspended",
  "deleting",
] as const;
export type PeopleFilter = (typeof FILTERS)[number];
export const SORTS = ["newest", "active", "series", "name"] as const;
// where readers came from, grouped (stats/cameFrom.ts keeps it): the People
// page counts each and shows its readers
export const CAME_FROM_GROUPS = [
  "Google",
  "Reddit",
  "Other search",
  "Social",
  "Other sites",
  "iPhone app",
  "Android app",
  "Google Play app",
  "Direct",
] as const;
export type CameFromGroup = (typeof CAME_FROM_GROUPS)[number];
// a reader's group, from what was kept: the app first, then a link's tag or
// the linking site (a tag says what the site hides: Reddit's app sends none)
const GROUP_SQL = Prisma.sql`(CASE
  WHEN u.came_from IS NULL THEN NULL
  WHEN u.came_from->>'via' = 'ios' THEN 'iPhone app'
  WHEN u.came_from->>'via' = 'android' THEN 'Android app'
  WHEN u.came_from->>'via' = 'play' THEN 'Google Play app'
  WHEN lower(COALESCE(u.came_from->>'source', '') || ' ' || COALESCE(u.came_from->>'site', ''))
    ~ 'reddit' THEN 'Reddit'
  WHEN lower(COALESCE(u.came_from->>'source', '')) = 'google'
    OR lower(COALESCE(u.came_from->>'site', '')) ~ '(^|\\.)google\\.' THEN 'Google'
  WHEN lower(COALESCE(u.came_from->>'site', '')) ~ '(bing\\.com|duckduckgo|yahoo\\.|ecosia|search\\.brave|kagi\\.com|yandex)'
    THEN 'Other search'
  WHEN lower(COALESCE(u.came_from->>'source', '') || ' ' || COALESCE(u.came_from->>'site', ''))
    ~ '(tiktok|youtube|youtu\\.be|instagram|facebook|twitter|(^| )x\\.com|(^| )t\\.co|discord|threads|bsky|tumblr|pinterest)'
    THEN 'Social'
  WHEN u.came_from->>'site' IS NOT NULL OR u.came_from->>'source' IS NOT NULL
    THEN 'Other sites'
  ELSE 'Direct' END)`;
export type PeopleSort = (typeof SORTS)[number];

export type Person = {
  id: number;
  name: string;
  joined: string;
  joinedEarlier: boolean;
  signIn: "google" | "apple" | "password";
  plan: string;
  premiumUntil: string | null;
  role: OwnerRole | null;
  series: number;
  volumes: number;
  reviews: number;
  toBuy: number;
  lastActive: string | null;
  // finished volumes, for "finished but never reviewed"
  finished: number;
  suspendedUntil: string | null;
  deletingAt: string | null;
  sharing: boolean;
  // where they first came from (stats/cameFrom.ts): a few words, and the
  // whole of it; null before it was kept
  cameFrom: string | null;
  cameFromFull: string | null;
};

type Row = Omit<
  Person,
  | "joined"
  | "lastActive"
  | "role"
  | "premiumUntil"
  | "suspendedUntil"
  | "deletingAt"
  | "cameFrom"
  | "cameFromFull"
> & {
  cameFrom: CameFrom | null;
  joined: Date;
  lastActive: Date | null;
  premiumUntil: Date | null;
  suspendedUntil: Date | null;
  deletingAt: Date | null;
  username: string;
  ownerAs: string | null;
  roleName: string | null;
};

const BIG_SHELF = 50;
const PAGE = 100;

const iso = (d: Date | null) => d?.toISOString() ?? null;
const dayText = (d: Date) => d.toISOString().slice(0, 10);

// the readers a filter keeps, as a condition on the query's columns
function filterSql(filter: PeopleFilter, today: string) {
  const weekAgo = Prisma.sql`(${today}::date - 6)`;
  switch (filter) {
    case "new":
      return Prisma.sql`${dayIn("u.created_at")} >= ${weekAgo}`;
    case "active":
      return Prisma.sql`active.last >= ${weekAgo}`;
    case "never":
      return Prisma.sql`u.manga_count = 0`;
    case "big":
      return Prisma.sql`u.manga_count >= ${BIG_SHELF}`;
    case "reviewers":
      return Prisma.sql`COALESCE(rv.n, 0) > 0`;
    case "unreviewed":
      return Prisma.sql`COALESCE(fin.n, 0) > 0 AND COALESCE(rv.n, 0) = 0`;
    case "premium":
      return Prisma.sql`u.plan = 'collector'
        AND (u.plan_until IS NULL OR u.plan_until > now())`;
    case "team":
      return Prisma.sql`u.role IS NOT NULL`;
    case "sharing":
      return Prisma.sql`u.share_enabled`;
    case "suspended":
      return Prisma.sql`u.suspended_until > now()`;
    case "deleting":
      return Prisma.sql`u.deleting_at IS NOT NULL`;
    default:
      return Prisma.sql`TRUE`;
  }
}

const ORDER: Record<PeopleSort, Prisma.Sql> = {
  newest: Prisma.sql`u.created_at DESC, u.id DESC`,
  active: Prisma.sql`active.last DESC NULLS LAST, u.created_at DESC, u.id DESC`,
  series: Prisma.sql`u.manga_count DESC, u.id DESC`,
  name: Prisma.sql`lower(u.username), u.id`,
};

// the last day each reader was active: a visit, or a shelf change. UNION
// ALL, as only the latest is wanted (no need to sort out repeats)
const LAST_ACTIVE = Prisma.sql`
  SELECT user_id, MAX(day) AS last FROM (
    SELECT user_id, day FROM user_visits
    UNION ALL
    SELECT user_id, MAX(${dayIn("at")}) AS day FROM shelf_events GROUP BY user_id
  ) d GROUP BY user_id`;

const FROM = Prisma.sql`
  FROM users u
  LEFT JOIN (${LAST_ACTIVE}) active ON active.user_id = u.id
  LEFT JOIN (SELECT user_id, COUNT(*)::int AS n FROM volume_reviews GROUP BY user_id)
    rv ON rv.user_id = u.id
  LEFT JOIN (SELECT user_id, COUNT(*)::int AS n FROM shelf_events
             WHERE kind = 'finished' GROUP BY user_id)
    fin ON fin.user_id = u.id`;

// `q`: part of a username, a share code, or a whole email address
function searchSql(q: string | undefined, byEmail: boolean) {
  const words = q?.trim();
  if (!words) return Prisma.sql`TRUE`;
  const like = `%${words.replace(/[\\%_]/g, "\\$&")}%`;
  return byEmail
    ? Prisma.sql`(u.username ILIKE ${like} OR u.share_code = ${words}
        OR lower(u.recovery_email) = lower(${words}))`
    : Prisma.sql`(u.username ILIKE ${like})`;
}

export async function findPeople({
  q,
  from,
  filter = "all",
  sort = "newest",
  page = 0,
  byEmail = false,
  now = new Date(),
}: {
  byEmail?: boolean;
  q?: string;
  from?: CameFromGroup;
  filter?: PeopleFilter;
  sort?: PeopleSort;
  page?: number;
  now?: Date;
}) {
  const today = statsDay(now).toISOString().slice(0, 10);
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT u.id, u.username, u.username AS name, u.owner_as AS "ownerAs",
      u.role AS "roleName",
      ${dayIn("u.created_at")} AS joined,
      u.created_at IN (${UNDATED}) AS "joinedEarlier",
      CASE WHEN u.google_id IS NOT NULL THEN 'google'
           WHEN u.apple_id IS NOT NULL THEN 'apple' ELSE 'password' END
        AS "signIn",
      u.plan, u.plan_until AS "premiumUntil",
      u.manga_count AS series,
      (SELECT COALESCE(SUM(GREATEST(COALESCE(m.volumes_owned, 0),
          cardinality(m.owned_list))), 0)::int
        FROM manga m WHERE m.user_id = u.id) AS volumes,
      COALESCE(rv.n, 0) AS reviews,
      (SELECT COUNT(*) FROM to_buy t WHERE t.user_id = u.id)::int AS "toBuy",
      active.last AS "lastActive",
      COALESCE(fin.n, 0) AS finished,
      u.suspended_until AS "suspendedUntil", u.deleting_at AS "deletingAt",
      u.share_enabled AS sharing, u.came_from AS "cameFrom"
    ${FROM}
    WHERE ${filterSql(filter, today)} AND ${searchSql(q, byEmail)}
      AND ${from ? Prisma.sql`${GROUP_SQL} = ${from} AND u.id NOT IN (${LEFT_OUT})` : Prisma.sql`TRUE`}
    ORDER BY ${ORDER[sort]}
    LIMIT ${PAGE + 1} OFFSET ${page * PAGE}`;
  return {
    more: rows.length > PAGE,
    people: rows.slice(0, PAGE).map((r): Person => ({
      id: r.id,
      name: r.name,
      joined: dayText(r.joined),
      joinedEarlier: r.joinedEarlier,
      cameFrom: cameFromShort(r.cameFrom),
      cameFromFull: cameFromSaid(r.cameFrom),
      signIn: r.signIn,
      plan: r.plan,
      premiumUntil: iso(r.premiumUntil),
      role: roleOf({
        username: r.username,
        ownerAs: r.ownerAs,
        role: r.roleName,
      }),
      series: r.series,
      volumes: r.volumes,
      reviews: r.reviews,
      toBuy: r.toBuy,
      lastActive: r.lastActive && dayText(r.lastActive),
      finished: r.finished,
      suspendedUntil: iso(r.suspendedUntil),
      deletingAt: iso(r.deletingAt),
      sharing: r.sharing,
    })),
  };
}

// how many readers each filter keeps, for its button: one query, every
// filter a FILTER of it, kept a minute (the list asks on every page)
let countsKept: { at: number; counts: Record<PeopleFilter, number> } | null =
  null;
const COUNTS_MS = 60_000;
export const forgetCounts = () => {
  countsKept = null;
};

export async function filterCounts(now = new Date()) {
  if (countsKept && now.getTime() - countsKept.at < COUNTS_MS)
    return countsKept.counts;
  const today = statsDay(now).toISOString().slice(0, 10);
  const columns = Prisma.join(
    FILTERS.map(
      (filter) =>
        Prisma.sql`(COUNT(*) FILTER (WHERE ${filterSql(filter, today)}))::int`,
    ),
  );
  const [row] = await prisma.$queryRaw<{ counts: number[] }[]>`
    SELECT ARRAY[${columns}] AS counts ${FROM}`;
  const counts = Object.fromEntries(
    FILTERS.map((filter, i) => [filter, row!.counts[i] ?? 0]),
  ) as Record<PeopleFilter, number>;
  countsKept = { at: now.getTime(), counts };
  return counts;
}

// how many readers came from each group, and how many of them went on to
// add a series and to come back on a later day; and how many joined before
// it was kept
export type CameFromCount = {
  group: CameFromGroup;
  readers: number;
  withShelf: number;
  cameBack: number;
};
export async function cameFromCounts(): Promise<{
  groups: CameFromCount[];
  notKept: number;
}> {
  const rows = await prisma.$queryRaw<
    {
      group: CameFromGroup | null;
      readers: number;
      withShelf: number;
      cameBack: number;
    }[]
  >`
    SELECT ${GROUP_SQL} AS "group", COUNT(*)::int AS readers,
      (COUNT(*) FILTER (WHERE u.manga_count > 0))::int AS "withShelf",
      (COUNT(*) FILTER (WHERE active.last > ${dayIn("u.created_at")}))::int
        AS "cameBack"
    FROM users u
    LEFT JOIN (${LAST_ACTIVE}) active ON active.user_id = u.id
    WHERE u.role IS NULL AND u.id NOT IN (${LEFT_OUT})
    GROUP BY 1`;
  return {
    groups: rows
      .filter((r): r is CameFromCount => r.group !== null)
      .sort((a, b) => b.readers - a.readers),
    notKept: rows.find((r) => r.group === null)?.readers ?? 0,
  };
}

// one reader's whole page; null for no such account
export async function personPage(id: number) {
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      username: true,
      ownerAs: true,
      role: true,
      createdAt: true,
      cameFrom: true,
      googleId: true,
      appleId: true,
      password: true,
      recoveryEmail: true,
      emailConfirmed: true,
      weeklyEmail: true,
      plan: true,
      planUntil: true,
      planRenews: true,
      appleProduct: true,
      googleProduct: true,
      collectorSince: true,
      scansUsed: true,
      shareEnabled: true,
      shareCode: true,
      suspendedUntil: true,
      suspendedReason: true,
      deletingAt: true,
      ownerNote: true,
      notCounted: true,
      firstSteps: { select: { step: true, at: true }, orderBy: { at: "asc" } },
      serpapiSearches: true,
    },
  });
  if (!user) return null;
  const [
    shelf,
    reviews,
    toBuy,
    following,
    followers,
    blocking,
    blockedBy,
    events,
    visits,
    sessions,
    phones,
  ] = await Promise.all([
    prisma.manga.findMany({
      where: { userId: id },
      select: {
        id: true,
        name: true,
        image: true,
        lightNovel: true,
        edition: true,
        volumesOwned: true,
        ownedList: true,
        orderedList: true,
        readVolume: true,
        rating: true,
        updatedAt: true,
        // where they are with it: finished, on their To read list, or reading
        status: true,
        planned: true,
        bookmark: true,
        byVolume: true,
      },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.volumeReview.findMany({
      where: { userId: id },
      select: {
        id: true,
        isbn13: true,
        seriesSlug: true,
        volume: true,
        rating: true,
        body: true,
        spoiler: true,
        status: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.toBuy.findMany({
      where: { userId: id },
      select: { isbn13: true, addedAt: true, alertCents: true, note: true },
      orderBy: { addedAt: "desc" },
    }),
    prisma.shelfFollow.findMany({
      where: { followerId: id },
      select: { owner: { select: { id: true, username: true } } },
    }),
    prisma.shelfFollow.findMany({
      where: { ownerId: id },
      select: { follower: { select: { id: true, username: true } } },
    }),
    prisma.userBlock.count({ where: { blockerId: id } }),
    prisma.userBlock.count({ where: { blockedId: id } }),
    prisma.shelfEvent.findMany({
      where: { userId: id },
      select: {
        at: true,
        kind: true,
        series: true,
        volume: true,
        amount: true,
      },
      orderBy: { at: "desc" },
      take: 300,
    }),
    prisma.userVisit.findMany({
      where: { userId: id },
      select: { day: true },
      orderBy: { day: "desc" },
      take: 90,
    }),
    prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n FROM session
      WHERE (sess->>'userId')::int = ${id} AND expire > now()`,
    prisma.pushSubscription.count({ where: { userId: id } }),
  ]);
  const titles = new Map(
    (
      await prisma.book.findMany({
        where: {
          isbn13: {
            in: [...reviews, ...toBuy]
              .map((r) => r.isbn13)
              .filter((isbn): isbn is string => Boolean(isbn)),
          },
        },
        select: { isbn13: true, title: true },
      })
    ).map((b) => [b.isbn13, b.title]),
  );
  return {
    id: user.id,
    name: user.username,
    role: roleOf(user),
    joined: user.createdAt.toISOString(),
    // where they first came from (stats/cameFrom.ts): null before it was kept
    cameFrom: cameFromSaid(user.cameFrom as CameFrom | null),
    signIn: {
      google: Boolean(user.googleId),
      apple: Boolean(user.appleId),
      password: Boolean(user.password),
    },
    email: user.recoveryEmail,
    emailConfirmed: user.emailConfirmed,
    weeklyEmail: user.weeklyEmail,
    plan: {
      plan: user.plan,
      until: iso(user.planUntil),
      renews: user.planRenews,
      store: user.appleProduct ? "apple" : user.googleProduct ? "google" : null,
      since: iso(user.collectorSince),
      scansUsed: user.scansUsed,
    },
    sharing: { on: user.shareEnabled, code: user.shareCode },
    suspended: user.suspendedUntil && {
      until: user.suspendedUntil.toISOString(),
      reason: user.suspendedReason,
    },
    deletingAt: iso(user.deletingAt),
    note: user.ownerNote ?? "",
    // left out of the stats: by the owner, or as one of Google's robots
    notCounted: user.notCounted,
    robot: Boolean(user.recoveryEmail?.endsWith(ROBOT_EMAIL.slice(1))),
    firstSteps: user.firstSteps.map((s) => ({
      step: s.step,
      at: s.at.toISOString(),
    })),
    paidSearches: user.serpapiSearches,
    sessions: sessions[0]?.n ?? 0,
    phones,
    shelf: shelf.map(({ status, planned, ...m }) => ({
      ...m,
      reading: status
        ? ("finished" as const)
        : planned
          ? ("toRead" as const)
          : ("reading" as const),
      owned: Math.max(m.volumesOwned ?? 0, m.ownedList.length),
      updatedAt: m.updatedAt.toISOString(),
    })),
    reviews: reviews.map((r) => ({
      ...r,
      title: (r.isbn13 && titles.get(r.isbn13)) ?? null,
      createdAt: r.createdAt.toISOString(),
    })),
    toBuy: toBuy.map((t) => ({
      ...t,
      title: titles.get(t.isbn13) ?? null,
      addedAt: t.addedAt.toISOString(),
    })),
    following: following.map((f) => ({
      id: f.owner.id,
      name: f.owner.username,
    })),
    followers: followers.map((f) => ({
      id: f.follower.id,
      name: f.follower.username,
    })),
    blocks: { blocking, blockedBy },
    events: events.map((e) => ({ ...e, at: e.at.toISOString() })),
    visitDays: visits.map((v) => dayText(v.day)),
  };
}
export type PersonPage = NonNullable<Awaited<ReturnType<typeof personPage>>>;
