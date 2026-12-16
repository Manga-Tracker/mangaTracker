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
import { oneAtATime } from "../util/oneAtATime.js";
import sendEmail from "../util/email/sendEmail.js";
import { shelfOf } from "./digestData.js";
import { backMail, startMail, welcomeMail, type Mail } from "./digestEmail.js";
import { digestSwitchOn } from "./digestSender.js";
import {
  AWAY_DAYS,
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
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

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
  const newSince = new Date(
    now.getTime() - Math.max(WELCOME_WITHIN_DAYS, START_WITHIN_DAYS) * DAY_MS,
  );
  const awaySince = new Date(now.getTime() - AWAY_DAYS * DAY_MS);
  // readers away a month: their last visit before then
  const away = await prisma.userVisit.groupBy({
    by: ["userId"],
    _max: { day: true },
    having: { day: { _max: { lt: awaySince } } },
  });
  const lastVisitOf = new Map(away.map((a) => [a.userId, a._max.day]));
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
  const share = `weekly-email:${day}`;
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
      const lastVisit = lastVisitOf.get(user.id) ?? null;
      // the backlog only for a reader away: it reads their whole shelf
      const backlog = lastVisit
        ? backlogOf(await shelfOf(user.id, prefs.trackBy), day)
        : [];
      const kind = lifeEmailFor(
        {
          createdAt: user.createdAt,
          sent: new Map(told.map((t) => [t.item, t.sentAt])),
          lastVisit,
          digestSentAt: user.digestSentAt,
          series,
          toBuy,
          backlog,
        },
        now,
      );
      if (!kind) {
        looked.mark(key, now.getTime());
        quiet++;
        continue;
      }
      if (!(await claimApiCall(share, config.DIGEST_PER_DAY, month))) break;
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
        await send(user.recoveryEmail!, mailOf(kind, reader, series, backlog));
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
      console.error(`life email for user ${user.id} failed:`, e);
    }
  }
  return { due: due.length, sent, quiet, failed };
}

function mailOf(
  kind: LifeKind,
  reader: { username: string; code: string },
  series: number,
  backlog: ReturnType<typeof backlogOf>,
) {
  if (kind === "welcome") return welcomeMail(reader);
  if (kind === "start") return startMail(reader, series ? "prices" : "shelf");
  return backMail(reader, backlog);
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
      if (result.due)
        console.log(
          `life emails: ${result.sent} sent, ${result.failed} failed, ${result.quiet} with none due`,
        );
    },
    { everyMs: HOUR_MS, firstAfterMs: 20 * 60_000 },
  );
}
