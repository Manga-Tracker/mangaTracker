// Sends the emails beside the weekly one (lifeRules.ts says which, and
// when): once an hour, to readers with the weekly email on and their
// address confirmed, in their own waking hours. At most one to a reader a
// run, and they share the weekly email's share of the day's mail
// (DIGEST_PER_DAY), so the plan's limit holds for all of them together.
// Runs where the weekly email does (digestSwitchOn), and can be paused in
// Operations as "life emails".
import config from "../config/config.js";
import { prisma } from "../config/prisma.js";
import { DAY_MS, startEvery, triedLately } from "../collector/fillShared.js";
import { claimApiCall, releaseApiCall } from "../models/apiAllowance.js";
import type { Prefs } from "../models/userQueries.js";
import { isAwake } from "../push/readerTime.js";
import { mailingAddress } from "../owner/siteSettings.js";
import { oneAtATime } from "../util/oneAtATime.js";
import sendEmail from "../util/email/sendEmail.js";
import { mailErrorCode } from "../util/email/mailError.js";
import { shelfOf } from "./digestData.js";
import { backMail, startMail, welcomeMail, type Mail } from "./digestEmail.js";
import { digestSwitchOn } from "./digestSender.js";
import {
  AWAY_DAYS,
  BACK_AGAIN_DAYS,
  WEEKLY_LATELY_DAYS,
  backlogOf,
  lifeEmailFor,
  lifeKey,
  START_WITHIN_DAYS,
  WELCOME_WITHIN_DAYS,
  type LifeKind,
} from "./lifeRules.js";

const FROM = "updates@mangatracker.xyz";
const HOUR_MS = 60 * 60_000;
const PAUSE_MS = 600;
// the most of these a day (UTC), all readers together
export const LIFE_PER_DAY = 15;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

// said once a process, not every hour: the emails wait for an address
const saidWaiting = { life: false };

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
) {
  // as the weekly email: no postal address in Settings, nothing goes
  if (!mailingAddress()) {
    if (!saidWaiting.life) {
      saidWaiting.life = true;
      console.log("life emails: waiting for a mailing address in Settings");
    }
    return { due: 0, sent: 0, quiet: 0, failed: 0 };
  }
  const newSince = new Date(
    now.getTime() - Math.max(WELCOME_WITHIN_DAYS, START_WITHIN_DAYS) * DAY_MS,
  );
  const awaySince = new Date(now.getTime() - AWAY_DAYS * DAY_MS);
  const backSince = new Date(now.getTime() - BACK_AGAIN_DAYS * DAY_MS);
  const weeklyLately = new Date(now.getTime() - WEEKLY_LATELY_DAYS * DAY_MS);
  // readers away a month who could hear "back": one query, every filter
  // before the cap, the most lately gone first (the cap keeps it in reason)
  const away = await prisma.$queryRaw<{ user_id: number; last: Date }[]>`
    SELECT v.user_id, max(v.day) AS last
    FROM user_visits v JOIN users u ON u.id = v.user_id
    WHERE u.weekly_email AND u.email_confirmed AND u.deleting_at IS NULL
      AND (u.digest_sent_at IS NULL OR u.digest_sent_at < ${weeklyLately})
      AND NOT EXISTS (
        SELECT 1 FROM digest_items d
        WHERE d.user_id = u.id AND d.item = ${lifeKey("back")}
          AND d.sent_at >= ${backSince})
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
  const countingSince =
    (await prisma.userVisit.aggregate({ _min: { day: true } }))._min.day ?? now;
  const noVisitsYet = countingSince < awaySince;
  const mayComeBack = {
    digestItems: {
      none: { item: lifeKey("back"), sentAt: { gte: backSince } },
    },
    OR: [{ digestSentAt: null }, { digestSentAt: { lt: weeklyLately } }],
  };
  const due = await prisma.user.findMany({
    where: {
      weeklyEmail: true,
      emailConfirmed: true,
      recoveryEmail: { not: null },
      emailCode: { not: null },
      deletingAt: null,
      AND: [
        { OR: [{ suspendedUntil: null }, { suspendedUntil: { lt: now } }] },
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
    orderBy: { id: "asc" },
    select: {
      id: true,
      username: true,
      recoveryEmail: true,
      emailCode: true,
      prefs: true,
      createdAt: true,
      digestSentAt: true,
    },
  });
  let sent = 0;
  let quiet = 0;
  let failed = 0;
  const day = now.toISOString().slice(0, 10);
  // their own share of the day's mail, small: Resend's free plan takes 100
  // a day in all, and the weekly email (DIGEST_PER_DAY) and confirm links
  // have theirs, so room is left for password resets
  const share = `life-email:${day}`;
  const month = `${day.slice(0, 7)}-01`;
  for (const user of due) {
    if (sent >= most) break;
    const prefs = (user.prefs ?? {}) as Prefs;
    if (!isAwake(prefs.timeZone, now)) continue;
    const key = String(user.id);
    if (!looked.isDue(key, now.getTime())) continue;
    let unspent = false;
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
      let shelf: Awaited<ReturnType<typeof shelfOf>> = [];
      const couldComeBack =
        !kind &&
        lifeEmailFor({ ...facts, backlog: [PLACEHOLDER_LINE] }, now) === "back";
      if (couldComeBack || (kind === "start" && series > 0))
        shelf = await shelfOf(user.id, prefs.trackBy);
      if (couldComeBack) {
        facts.backlog = backlogOf(shelf, day);
        kind = lifeEmailFor(facts, now);
      }
      if (!kind) {
        looked.mark(key, now.getTime());
        quiet++;
        continue;
      }
      if (!(await claimApiCall(share, LIFE_PER_DAY, month))) break;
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
        unspent = false;
        continue;
      }
      if (sent > 0) await pause(PAUSE_MS);
      const reader = { username: user.username, code: user.emailCode! };
      try {
        await send(
          user.recoveryEmail!,
          mailOf(kind, reader, series, facts.backlog, nextToBuy(shelf, day)),
        );
      } catch (e) {
        // not sent: as it was, so it's tried again tomorrow
        await (
          before
            ? prisma.digestItem.updateMany({
                where: { userId: user.id, item, sentAt: now },
                data: { sentAt: before },
              })
            : prisma.digestItem.deleteMany({
                where: { userId: user.id, item, sentAt: now },
              })
        ).catch(() => {});
        throw e;
      }
      unspent = false;
      sent++;
      looked.mark(key, now.getTime());
    } catch (e) {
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

function mailOf(
  kind: LifeKind,
  reader: { username: string; code: string },
  series: number,
  backlog: ReturnType<typeof backlogOf>,
  next: { name: string; isbn13: string } | null,
) {
  if (kind === "welcome") return welcomeMail(reader, series);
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
    if (isbn13 && next?.published && next.published.slice(0, 10) <= today)
      return { name: `${series.name} Vol. ${furthest + 1}`, isbn13 };
  }
  return null;
}

export function startLifeEmails() {
  if (!digestSwitchOn()) return;
  startEvery(
    "life emails",
    async () => {
      const result = await oneAtATime(
        "life-emails",
        () => sendDueLifeEmails(),
        50 * 60_000,
      );
      if (result === "locked") return;
      if (result.sent + result.failed + result.quiet)
        console.log(
          `life emails: ${result.sent} sent, ${result.failed} failed, ${result.quiet} with none due`,
        );
    },
    { everyMs: HOUR_MS, firstAfterMs: 20 * 60_000 },
  );
}
