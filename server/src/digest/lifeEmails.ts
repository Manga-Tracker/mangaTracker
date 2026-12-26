// Sends the emails beside the weekly one (lifeRules.ts says which, and
// when): once an hour, to readers with the weekly email on and their
// address confirmed, in their own waking hours. At most one to a reader a
// run, and they share the weekly email's count of the day's mail
// (readerMailShare, DIGEST_PER_DAY), so the plan's limit holds for all of
// them together. Never within MAILS_APART_MS of the weekly email.
// Noted before it goes: a crash between the note and the send loses that
// one email rather than sending it twice
// Runs where the weekly email does (digestSwitchOn), and can be paused in
// Operations as "life emails".
import config from "../config/config.js";
import { prisma } from "../config/prisma.js";
import {
  DAY_MS,
  jobs,
  startEvery,
  triedLately,
} from "../collector/fillShared.js";
import { claimApiCall, releaseApiCall } from "../models/apiAllowance.js";
import { isShelfOnly, type Prefs } from "../models/userQueries.js";
import { isAwake, readerClock } from "../push/readerTime.js";
import { oneAtATime } from "../util/oneAtATime.js";
import sendEmail from "../util/email/sendEmail.js";
import { mailErrorCode } from "../util/email/mailError.js";
import { mailingAddress } from "../owner/siteSettings.js";
import { launchedAt } from "./launch.js";
import { shelfOf } from "./digestData.js";
import { dismissed, surelyOut } from "./digestRules.js";
import { withWorkingCovers } from "./emailCovers.js";
import { APP_SIGNS, hasApp } from "./hasApp.js";
import { welcomePicks } from "./welcomePicks.js";
import {
  backMail,
  saidName,
  startMail,
  welcomeMail,
  type Mail,
} from "./digestEmail.js";
import { digestSwitchOn } from "./digestSender.js";
import {
  AWAY_DAYS,
  BACK_AGAIN_DAYS,
  WEEKLY_LATELY_DAYS,
  backlogOf,
  lifeEmailFor,
  lifeKey,
  START_WITHIN_DAYS,
  MAILS_APART_MS,
  readerMailShare,
  WELCOME_AFTER_MS,
  WELCOME_ANY_HOUR_MS,
  WELCOME_WITHIN_DAYS,
  welcomeShelf,
  type LifeKind,
  type WelcomeShelf,
} from "./lifeRules.js";

const FROM = "updates@mangatracker.xyz";
const PAUSE_MS = 600;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

// An away reader whose shelf was read and had nothing out for them: noted
// (not a "life:" email, so nothing else waits on it), and left this long
// before it's read again. Kept in the database, so restarts and other
// servers don't read it again, and the next readers in line get their turn
// Saturday and Sunday, the weekly email's days (0 is Sunday)
const WEEKEND = new Set([6, 0]);
const BACK_CHECKED = "checked:back";
const BACK_CHECK_DAYS = 7;

// readers looked at and found with nothing due: left a day
const looked = triedLately(DAY_MS);
export const forgetLifeLooked = () => looked.clear();

// One run: up to `most` emails. `send` is the mail's way out (the tests
// keep what would go)
export async function sendDueLifeEmails(
  now = new Date(),
  most = config.DIGEST_PER_RUN,
  send: (to: string, mail: Mail) => Promise<unknown> = (to, mail) =>
    sendEmail({ from: FROM, to, ...mail }),
  // one reader only, now: just signed up or confirmed their address, so on
  // the site this minute (welcomeNow). Their waking hours aren't waited for
  only?: number,
  // and only this kind (the welcome): the others keep to the hourly run
  onlyKind?: LifeKind,
) {
  const newSince = new Date(
    now.getTime() - Math.max(WELCOME_WITHIN_DAYS, START_WITHIN_DAYS) * DAY_MS,
  );
  const awaySince = new Date(now.getTime() - AWAY_DAYS * DAY_MS);
  const backSince = new Date(now.getTime() - BACK_AGAIN_DAYS * DAY_MS);
  const weeklyLately = new Date(now.getTime() - WEEKLY_LATELY_DAYS * DAY_MS);
  const checkedSince = new Date(now.getTime() - BACK_CHECK_DAYS * DAY_MS);
  // readers away a month who could hear "back": one query, every filter
  // before the cap, the most lately gone first (the cap keeps it in reason)
  // (not wanted for a welcome sent at once: welcomeNow)
  const away = onlyKind
    ? []
    : await prisma.$queryRaw<{ user_id: number; last: Date }[]>`
    SELECT v.user_id, max(v.day) AS last
    FROM user_visits v JOIN users u ON u.id = v.user_id
    WHERE u.weekly_email AND u.email_confirmed AND u.deleting_at IS NULL
      AND u.recovery_email IS NOT NULL AND u.email_code IS NOT NULL
      AND (u.suspended_until IS NULL OR u.suspended_until < ${now})
      AND (u.digest_sent_at IS NULL OR u.digest_sent_at < ${weeklyLately})
      AND NOT EXISTS (
        SELECT 1 FROM digest_items d
        WHERE d.user_id = u.id
          AND ((d.item = ${lifeKey("back")} AND d.sent_at >= ${backSince})
            OR (d.item = ${BACK_CHECKED} AND d.sent_at >= ${checkedSince})))
    GROUP BY v.user_id
    HAVING max(v.day) < ${awaySince}
    ORDER BY last DESC
    LIMIT 2000`;
  const lastVisitOf = new Map<number, Date | null>(
    away.map((a) => [a.user_id, a.last]),
  );
  // Visits have only been counted since visit counting began (the first
  // day on record). A reader with none since: their shelf's last change, or
  // that first day, whichever is later. So nobody is "away" by this until
  // counting has run a month
  const countingSince = onlyKind
    ? now
    : ((await prisma.userVisit.aggregate({ _min: { day: true } }))._min.day ??
      now);
  const noVisitsYet = countingSince < awaySince;
  const mayComeBack = {
    digestItems: {
      none: {
        OR: [
          { item: lifeKey("back"), sentAt: { gte: backSince } },
          { item: BACK_CHECKED, sentAt: { gte: checkedSince } },
        ],
      },
    },
    OR: [{ digestSentAt: null }, { digestSentAt: { lt: weeklyLately } }],
  };
  const due = await prisma.user.findMany({
    where: {
      ...(only !== undefined ? { id: only } : {}),
      weeklyEmail: true,
      emailConfirmed: true,
      recoveryEmail: { not: null },
      emailCode: { not: null },
      deletingAt: null,
      AND: [
        // Too new for anything yet: left out here, not only by the rules, as
        // a reader looked at and found early would be left a whole day
        {
          createdAt: { lte: new Date(now.getTime() - WELCOME_AFTER_MS) },
        },
        { OR: [{ suspendedUntil: null }, { suspendedUntil: { lt: now } }] },
        // not too soon after their weekly email
        {
          OR: [
            { digestSentAt: null },
            { digestSentAt: { lt: new Date(now.getTime() - MAILS_APART_MS) } },
          ],
        },
        // nor one of the owner's own (owner/emailRouter.ts)
        {
          digestItems: {
            none: {
              item: { startsWith: "mail:" },
              sentAt: { gte: new Date(now.getTime() - MAILS_APART_MS) },
            },
          },
        },
        {
          OR: [
            { createdAt: { gte: newSince } },
            { id: { in: [...lastVisitOf.keys()] } },
            // no visit on record: judged by their shelf (lastSeenWithout)
            ...(noVisitsYet
              ? [
                  {
                    createdAt: { lt: awaySince },
                    visits: { none: {} },
                    ...mayComeBack,
                  },
                ]
              : []),
          ],
        },
      ],
    },
    // the newest first (the welcome waits least), and so many a run: the
    // rest are looked at in the next runs
    orderBy: { createdAt: "desc" },
    take: 2000,
    select: {
      id: true,
      username: true,
      recoveryEmail: true,
      emailCode: true,
      prefs: true,
      createdAt: true,
      digestSentAt: true,
      ...APP_SIGNS,
    },
  });
  let sent = 0;
  let quiet = 0;
  let failed = 0;
  const since = (await launchedAt()) ?? undefined;
  const day = now.toISOString().slice(0, 10);
  // the day's mail, counted with the weekly email's (lifeRules.ts)
  const share = readerMailShare(day);
  const month = `${day.slice(0, 7)}-01`;
  for (const user of due) {
    if (sent >= most) break;
    const prefs = (user.prefs ?? {}) as Prefs;
    // never at night their time, but for someone who joined in the last
    // two hours: they're up, and the welcome reaches them while they're here
    const justJoined =
      now.getTime() - user.createdAt.getTime() < WELCOME_ANY_HOUR_MS;
    if (only === undefined && !justJoined && !isAwake(prefs.timeZone, now))
      continue;
    const key = String(user.id);
    // what's out is by their own day, as the app and the weekly email have
    // it (`day`, the server's, only counts the day's mail)
    const today = readerClock(prefs.timeZone, now).day;
    // (one just joined is looked at each run of their first hours: their
    // shelf is still filling)
    if (only === undefined && !justJoined && !looked.isDue(key, now.getTime()))
      continue;
    let unspent = false;
    // takes back the note that it went, until it has
    let undo: (() => Promise<void>) | null = null;
    try {
      const [told, series, toBuy] = await Promise.all([
        prisma.digestItem.findMany({
          where: { userId: user.id, item: { startsWith: "life:" } },
          select: { item: true, sentAt: true },
        }),
        prisma.manga.count({ where: { userId: user.id } }),
        prisma.toBuy.count({ where: { userId: user.id } }),
      ]);
      const lastVisit = lastVisitOf.has(user.id)
        ? (lastVisitOf.get(user.id) ?? null)
        : user.createdAt < awaySince
          ? await lastSeenWithout(user.id, user.createdAt, countingSince)
          : null;
      const facts = {
        since,
        createdAt: user.createdAt,
        sent: new Map(told.map((t) => [t.item, t.sentAt])),
        lastVisit,
        digestSentAt: user.digestSentAt,
        series,
        toBuy,
        backlog: [] as ReturnType<typeof backlogOf>,
      };
      // the cheap rules first; their shelf is read only when it's needed:
      // "back" still possible (something out for them), or the nudge to
      // watch a price (it names their next volume)
      let kind = lifeEmailFor(facts, now);
      // the welcome promises release news: none with release checks off
      if (kind === "welcome" && prefs.releaseChecks === "off") kind = null;
      // sent at once (welcomeNow): only that kind, the rest wait for the run
      if (onlyKind && kind !== onlyKind) {
        quiet++;
        continue;
      }
      // the nudge to name a price points to the app: it sells, so only with
      // a postal address in Settings. Without one, only "add a series" goes
      // (decided before their shelf is read for it)
      // (shelf-only mode: no price nudge either; they have a shelf already)
      if (
        kind === "start" &&
        series > 0 &&
        (!mailingAddress() || isShelfOnly(prefs))
      )
        kind = null;
      let shelf: Awaited<ReturnType<typeof shelfOf>> = [];
      const isAway =
        !kind &&
        lifeEmailFor({ ...facts, backlog: [PLACEHOLDER_LINE] }, now) === "back";
      // (release checks switched off in settings: no release news here either)
      const couldComeBack = isAway && prefs.releaseChecks !== "off";
      if (couldComeBack || (kind === "start" && series > 0))
        shelf = await shelfOf(user.id, prefs.trackBy);
      if (couldComeBack) {
        facts.backlog = backlogOf(shelf, today);
        kind = lifeEmailFor(facts, now);
      }
      if (!kind) {
        looked.mark(key, now.getTime());
        // (noted with release checks off too, so they leave the list)
        if (isAway)
          await prisma.digestItem.upsert({
            where: { userId_item: { userId: user.id, item: BACK_CHECKED } },
            create: { userId: user.id, item: BACK_CHECKED, sentAt: now },
            update: { sentAt: now },
          });
        quiet++;
        continue;
      }
      // the nudge and the away email wait out their weekend: one then would
      // take that week's weekly email's place (never two of ours within
      // MAILS_APART_MS, and the weekly one only goes on Saturday or Sunday).
      // The welcome goes whatever the day: it's for someone who just joined
      if (
        only === undefined &&
        kind !== "welcome" &&
        WEEKEND.has(readerClock(prefs.timeZone, now).weekday)
      ) {
        looked.mark(key, now.getTime());
        quiet++;
        continue;
      }
      // the away emails, many at once when they come due together: a
      // quarter of the day's mail at most, so the weekly email keeps its
      // weekend
      const backShare = `life-back:${day}`;
      const backMost = Math.ceil(config.DIGEST_PER_DAY / 4);
      if (
        kind === "back" &&
        !(await claimApiCall(backShare, backMost, month))
      ) {
        looked.mark(key, now.getTime());
        continue;
      }
      if (!(await claimApiCall(share, config.DIGEST_PER_DAY, month))) {
        if (kind === "back") await releaseApiCall(backShare, month);
        break;
      }
      unspent = true;
      // noted first, only if no other server noted it in the meantime: an
      // email that went is never sent twice
      const item = lifeKey(kind);
      const before = told.find((t) => t.item === item)?.sentAt ?? null;
      const mine = before
        ? (
            await prisma.digestItem.updateMany({
              where: { userId: user.id, item, sentAt: before },
              data: { sentAt: now },
            })
          ).count
        : (
            await prisma.digestItem.createMany({
              data: [{ userId: user.id, item, sentAt: now }],
              skipDuplicates: true,
            })
          ).count;
      if (!mine) {
        await releaseApiCall(share, month);
        if (kind === "back") await releaseApiCall(backShare, month);
        unspent = false;
        continue;
      }
      undo = async () => {
        await unNote(user.id, item, now, before).catch(() => {});
        if (kind === "back")
          await releaseApiCall(backShare, month).catch(() => {});
      };
      // the covers it will show, looked at only now its place is claimed (a
      // look can spend the day's cover lookups; it never throws)
      if (kind === "back")
        facts.backlog = await withWorkingCovers(facts.backlog);
      // Their weekly email may have gone since this run's list was read (its
      // own job runs beside this one). Checked after the note: the weekly
      // job won't go once it sees the note, and if it went first, it shows
      // here and the note is taken back. So it is if they've unsubscribed or
      // changed their address since
      const weeklyApart = await prisma.user.count({
        where: {
          id: user.id,
          weeklyEmail: true,
          emailConfirmed: true,
          deletingAt: null,
          recoveryEmail: user.recoveryEmail,
          emailCode: user.emailCode,
          OR: [
            { digestSentAt: null },
            { digestSentAt: { lt: new Date(now.getTime() - MAILS_APART_MS) } },
          ],
          digestItems: {
            none: {
              item: { startsWith: "mail:" },
              sentAt: { gte: new Date(now.getTime() - MAILS_APART_MS) },
            },
          },
        },
      });
      if (!weeklyApart) {
        await undo();
        undo = null;
        await releaseApiCall(share, month);
        unspent = false;
        quiet++;
        continue;
      }
      const welcome =
        kind === "welcome"
          ? await welcomeShelfOf(user.id, series, prefs.trackBy)
          : null;
      // a shelf with volumes marked: the welcome names their own books
      const picks =
        welcome?.kind === "ready"
          ? await welcomePicks(user).catch((e: unknown) => {
              console.error(`welcome picks for user ${user.id}:`, e);
              return undefined;
            })
          : undefined;
      if (sent > 0) await pause(PAUSE_MS);
      const reader = {
        username: user.username,
        code: user.emailCode!,
        hasApp: hasApp(user),
        shelfOnly: isShelfOnly(user.prefs),
      };
      await send(
        user.recoveryEmail!,
        welcome
          ? welcomeMail(reader, welcome, picks)
          : mailOf(
              kind,
              reader,
              series,
              facts.backlog,
              nextToBuy(shelf, today),
            ),
      );
      undo = null;
      unspent = false;
      sent++;
      looked.mark(key, now.getTime());
    } catch (e) {
      // not sent: as it was, so it's tried again tomorrow
      if (undo) await undo();
      if (unspent) await releaseApiCall(share, month).catch(() => {});
      looked.mark(key, now.getTime());
      failed++;
      console.error(
        `life email for user ${user.id} failed: ${mailErrorCode(e)}`,
      );
    }
  }
  return { due: due.length, sent, quiet, failed };
}

// The welcome, at once, for a reader who joined over half an hour ago: when
// their weekly email goes on (their place known: emailConsent.ts) or their
// address is confirmed. A newer one waits for the hourly run, with time to
// add their series first (lifeRules.ts WELCOME_AFTER_MS).
// Only what the hourly run would send them (lifeRules.ts), with the same
// checks; nothing when the weekly email isn't sent from this server.
// Never throws: the hourly run tries again
export async function welcomeNow(userId: number) {
  if (!digestSwitchOn()) return;
  // paused in Operations (either of our emails' jobs): nothing at once either
  if (jobs.get("life emails")?.paused || jobs.get("weekly email")?.paused)
    return;
  await sendDueLifeEmails(new Date(), 1, undefined, userId, "welcome").catch(
    (e: unknown) =>
      console.error(`welcome for user ${userId} failed: ${mailErrorCode(e)}`),
  );
}

// the same, for the reader whose confirm link this was
export async function welcomeByCode(code: string) {
  try {
    const user = await prisma.user.findUnique({
      where: { emailCode: code },
      select: { id: true },
    });
    if (user) await welcomeNow(user.id);
  } catch (e) {
    console.error(`welcome after a confirm link: ${mailErrorCode(e)}`);
  }
}

// a note of an email taken back: as it was before this run
const unNote = (
  userId: number,
  item: string,
  now: Date,
  before: Date | null,
) =>
  before
    ? prisma.digestItem.updateMany({
        where: { userId, item, sentAt: now },
        data: { sentAt: before },
      })
    : prisma.digestItem.deleteMany({ where: { userId, item, sentAt: now } });

// their shelf, for which welcome to send. Not read: the one that does no
// harm whatever they've marked
async function welcomeShelfOf(
  userId: number,
  series: number,
  trackBy: unknown,
): Promise<WelcomeShelf> {
  if (!series) return { kind: "empty" };
  try {
    const rows = await prisma.manga.findMany({
      where: { userId },
      select: {
        id: true,
        volumesOwned: true,
        ownedList: true,
        readVolume: true,
        byVolume: true,
        bookmark: true,
      },
    });
    return welcomeShelf(rows, trackBy);
  } catch {
    return { kind: "no-volumes" };
  }
}

function mailOf(
  kind: LifeKind,
  reader: { username: string; code: string; hasApp: boolean },
  series: number,
  backlog: ReturnType<typeof backlogOf>,
  next: { name: string; isbn13: string } | null,
) {
  if (kind === "start")
    return startMail(reader, series ? "prices" : "shelf", next);
  return backMail(reader, backlog);
}

// a stand-in "something out", to ask whether "back" could be due before
// their shelf is read
const PLACEHOLDER_LINE = { mangaId: 0, series: "", from: 1, to: 1 };

// when a reader with no visit on record was last here, as near as can be
// told: the latest of their shelf's last change, when they joined, and
// when visits began to be counted (they may have come any day before it)
async function lastSeenWithout(
  userId: number,
  joined: Date,
  countingSince: Date,
) {
  const latest = await prisma.manga.aggregate({
    where: { userId },
    _max: { updatedAt: true },
  });
  return new Date(
    Math.max(
      joined.getTime(),
      countingSince.getTime(),
      latest._max.updatedAt?.getTime() ?? 0,
    ),
  );
}

// the next volume to buy on their shelf: the first series whose next single
// volume is out, with its ISBN (the day-3 nudge to watch a price names it)
function nextToBuy(shelf: Awaited<ReturnType<typeof shelfOf>>, today: string) {
  for (const series of shelf) {
    if (series.line) continue;
    const whole = series.owned.filter((v) => Number.isInteger(v) && v >= 1);
    const furthest = Math.max(0, series.readVolume ?? 0, ...whole);
    if (furthest < 1) continue;
    const next = series.volumes.find((v) => v.volume === furthest + 1);
    const isbn13 = next?.isbn13?.trim();
    if (
      isbn13 &&
      surelyOut(next?.published, today) &&
      !dismissed(series, furthest + 1)
    )
      return {
        name: `${saidName({ series: series.name, novel: series.novel })} Vol. ${furthest + 1}`,
        isbn13,
      };
  }
  return null;
}

export function startLifeEmails() {
  if (!digestSwitchOn()) return;
  const report = (
    result: Awaited<ReturnType<typeof sendDueLifeEmails>> | "locked",
    what: string,
  ) => {
    if (result === "locked") return;
    if (result.sent + result.failed)
      console.log(
        `${what}: ${result.sent} sent, ${result.failed} failed, ${result.quiet} with none due`,
      );
  };
  // every email of these, each hour
  startEvery(
    "life emails",
    async () =>
      report(
        await oneAtATime("life-emails", () => sendDueLifeEmails(), 50 * 60_000),
        "life emails",
      ),
    { everyMs: 60 * 60_000, firstAfterMs: 20 * 60_000 },
  );
  // and the welcome alone each quarter hour, so it reaches someone 30 to
  // 45 minutes after they join (a light run: none of the away readers'
  // looking up). The same lock: never beside the hourly one
  startEvery(
    "welcome emails",
    async () =>
      report(
        await oneAtATime(
          "life-emails",
          () =>
            sendDueLifeEmails(
              new Date(),
              config.DIGEST_PER_RUN,
              undefined,
              undefined,
              "welcome",
            ),
          10 * 60_000,
        ),
        "welcome emails",
      ),
    { everyMs: 15 * 60_000, firstAfterMs: 5 * 60_000 },
  );
}
