// Sends the weekly email: on Saturday, from 9am their time (Sunday if
// Saturday was missed), once an hour it looks for readers who asked for it,
// confirmed their address and haven't had one this weekend, and mails each
// one who has news. No news, no email: they're looked at again tomorrow.
//
// Runs on the live site only, unless EMAIL_DIGEST=on (a laptop shares the
// site's mail keys); EMAIL_DIGEST=off stops it anywhere.
import { monthOf } from "../models/apiAllowance.js";
import { oneAtATime } from "../util/oneAtATime.js";
import config from "../config/config.js";
import { prisma } from "../config/prisma.js";
import { DAY_MS, startEvery, triedLately } from "../collector/fillShared.js";
import sendEmail from "../util/email/sendEmail.js";
import { mailErrorCode } from "../util/email/mailError.js";
import { digestFor } from "./digestData.js";
import { confirmMail, digestMail, type Mail } from "./digestEmail.js";
import type { Digest } from "./digestRules.js";
import { withWorkingCovers } from "./emailCovers.js";
import { APP_SIGNS, hasApp, type AppSigns } from "./hasApp.js";
import {
  editOf,
  hiddenOf,
  useUpEdit,
  withEdit,
  type WeeklyEdit,
} from "./weeklyEdits.js";
import {
  isEmpty,
  keysOf,
  MOST_PER_KIND,
  MOST_PRICES,
  shownOf,
} from "./digestRules.js";
import userQueries, { isShelfOnly, type Prefs } from "../models/userQueries.js";
import { isAwake, readerClock } from "../push/readerTime.js";
import { claimApiCall, releaseApiCall } from "../models/apiAllowance.js";
import { MAILS_APART_MS, OTHER_MAILS, readerMailShare } from "./lifeRules.js";

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

const FROM = "updates@mangatracker.xyz";
const HOUR_MS = 60 * 60_000;
// one a weekend: the last one more than this long ago
const SINCE_LAST_MS = 5 * DAY_MS;
// Saturday, and Sunday for one Saturday didn't reach (0 is Sunday)
const SEND_ON = new Set([6, 0]);
// between two emails: Resend takes about two a second
const PAUSE_MS = 600;

// whether this is when their weekly email goes: the weekend, in their
// waking hours, their time (push/readerTime.ts)
export const weeklyEmailHour = (timeZone: string | undefined, now: Date) =>
  SEND_ON.has(readerClock(timeZone, now).weekday) && isAwake(timeZone, now);

const send = (to: string, mail: Mail) => sendEmail({ from: FROM, to, ...mail });

type ConfirmReader = {
  username: string;
  recoveryEmail: string | null;
  emailCode: string | null;
  emailConfirmed: boolean;
  weeklyEmail: boolean;
};

// Confirm links one account may send one inbox in a day: enough for a slow
// inbox, never a flood into a stranger's (anyone can type any address).
// Counted per account too, so nobody else's tries can use up a reader's
// own (the place and account limits on saving an email, accountRouter.ts,
// keep many accounts from adding up). In memory: a restart forgets it
const CONFIRMS_PER_ADDRESS = 3;
const confirmsSent = new Map<string, number[]>();
// one inbox, however it's written: "Reader+x@Gmail.com" and "r.eader@gmail.com"
// reach reader@gmail.com, so they count as one
export function inboxOf(address: string) {
  const [name = "", domain = ""] = address.trim().toLowerCase().split("@");
  const plain = name.split("+")[0]!;
  const gmail = domain === "gmail.com" || domain === "googlemail.com";
  return `${gmail ? plain.replaceAll(".", "") : plain}@${gmail ? "gmail.com" : domain}`;
}

const sentToday = (key: string, now: number) =>
  (confirmsSent.get(key) ?? []).filter((t) => now - t < DAY_MS);

const keyOf = (userId: number, address: string) =>
  `${userId}:${inboxOf(address)}`;

// whether this account has sent that inbox its few for today (asked before
// saving or sending, so the reader is told to wait for tomorrow rather than
// that the mail failed)
export const confirmsUsedUp = (
  userId: number,
  address: string,
  now = Date.now(),
) => sentToday(keyOf(userId, address), now).length >= CONFIRMS_PER_ADDRESS;

function mayMailConfirm(userId: number, address: string, now = Date.now()) {
  const key = keyOf(userId, address);
  const today = sentToday(key, now);
  if (today.length >= CONFIRMS_PER_ADDRESS) return false;
  confirmsSent.set(key, [...today, now]);
  // forget the quiet ones now and then so the map doesn't grow forever
  if (confirmsSent.size > 5000)
    for (const [k, times] of confirmsSent)
      if (times.every((t) => now - t >= DAY_MS)) confirmsSent.delete(k);
  return true;
}

// the most confirm links a day, all accounts together: the plan takes 100
// emails a day in all, and one person asking over and over used them up
const CONFIRMS_PER_DAY = 40;

// a fresh start for the day's counts (each test begins with none sent)
export const forgetConfirmsSent = () => confirmsSent.clear();

// Mails the account's confirm link, if its address still needs one. False
// when the mail didn't go, so the page can say the link wasn't sent and
// nobody waits for it. Past the day's few for that address it isn't sent,
// and says so: a new code may have replaced the links already sent
async function sendConfirmLink(userId: number, user: ConfirmReader | null) {
  if (!user?.recoveryEmail || !user.emailCode || user.emailConfirmed)
    return true;
  if (!mayMailConfirm(userId, user.recoveryEmail)) return false;
  // everyone's together, a day: past it, what's left of the day's emails is
  // for reset links. (A count that can't be read stops no one)
  const day = new Date().toISOString().slice(0, 10);
  const room = await claimApiCall(
    `mail-confirm:${day}`,
    CONFIRMS_PER_DAY,
    monthOf(day),
  ).catch(() => true);
  if (!room) {
    console.error("confirm emails: the day's are used up");
    return false;
  }
  const mail = confirmMail({
    username: user.username,
    code: user.emailCode,
    weekly: user.weeklyEmail,
  });
  return send(user.recoveryEmail, mail)
    .then(() => true)
    .catch((e: Error) => {
      console.error(`confirm email failed: ${mailErrorCode(e)}`);
      return false;
    });
}

// Switches the weekly email on for an account and mails its confirm link,
// if its address still needs one (the weekly email's switch in Settings).
// The setting is saved even when the mail fails
export async function mailConfirmLink(userId: number) {
  return sendConfirmLink(
    userId,
    await userQueries.setWeeklyEmail(userId, true),
  );
}

// Mails the confirm link of a new address, leaving the weekly email as it
// is: sign-up, an address saved in Settings, and "send it again". An
// address only counts (signing in with it, reset links) once confirmed
export async function mailAddressConfirm(userId: number) {
  return sendConfirmLink(userId, await userQueries.confirmLinkFor(userId));
}

export const digestSwitchOn = () =>
  config.EMAIL_DIGEST !== "off" &&
  Boolean(config.SMTP_USER) &&
  (config.EMAIL_DIGEST === "on" || config.ENV === "PROD");

// readers with nothing to say, or whose mail failed: left alone for a day
const looked = triedLately(DAY_MS);

// One reader's weekly email as it would go now, with the owner's changes
// (weeklyEdits.ts), its covers looked at: what the sender sends, and what
// the owner area shows for a reader. `raw`: before the changes. No `mail`:
// nothing worth an email
export async function weeklyMailOf(
  user: {
    id: number;
    username: string;
    emailCode: string | null;
    prefs: unknown;
  } & AppSigns,
  now = new Date(),
  edit: WeeklyEdit | null = null,
): Promise<{ raw: Digest; digest: Digest; mail: Mail | null }> {
  const raw = await digestFor(user, now);
  const digest = withEdit(raw, edit);
  if (isEmpty(digest)) return { raw, digest, mail: null };
  const targets = digest.targets ?? [];
  const [outShown, soonShown, targetsShown, dropsShown] = await Promise.all([
    withWorkingCovers(digest.out.slice(0, MOST_PER_KIND)),
    withWorkingCovers(digest.soon.slice(0, MOST_PER_KIND)),
    // a price's book is pictured too, beside its tag (one at their price
    // leads the email with its cover when there's no other news)
    withWorkingCovers(targets.slice(0, MOST_PRICES)),
    withWorkingCovers(digest.drops.slice(0, MOST_PRICES)),
  ]);
  const mail = digestMail(
    {
      username: user.username,
      code: user.emailCode ?? "preview",
      country: (user.prefs as Prefs | null)?.country === "ca" ? "ca" : "us",
      hasApp: hasApp(user),
      shelfOnly: isShelfOnly(user.prefs),
    },
    {
      ...digest,
      out: [...outShown, ...digest.out.slice(MOST_PER_KIND)],
      soon: [...soonShown, ...digest.soon.slice(MOST_PER_KIND)],
      targets: [...targetsShown, ...targets.slice(targetsShown.length)],
      drops: [...dropsShown, ...digest.drops.slice(dropsShown.length)],
    },
  );
  return { raw, digest, mail };
}

// One run: up to `most` emails. What happened comes back, for the log and
// the tests
export async function sendDueDigests(
  now = new Date(),
  most = config.DIGEST_PER_RUN,
  // one reader, now, whatever the day (the owner's "send it now"): every
  // other rule holds (theirs on, a week since the last, 20 hours from our
  // other emails, the day's share, their daytime)
  only?: number,
  // the owner's "send it anyway", for that one reader: the rules about
  // when don't hold (night their time, a weekly email in the last 5 days,
  // another of our emails in the last 20 hours). The rest do: their weekly
  // email on and their address confirmed (their yes to email), the account
  // open, and the day's share of the mail
  force = false,
) {
  const timed = !(force && only !== undefined);
  const due = await prisma.user.findMany({
    where: {
      ...(only !== undefined ? { id: only } : {}),
      weeklyEmail: true,
      emailConfirmed: true,
      recoveryEmail: { not: null },
      emailCode: { not: null },
      // never to an account the owner closed or suspended
      deletingAt: null,
      AND: [
        {
          OR: [{ suspendedUntil: null }, { suspendedUntil: { lt: now } }],
        },
      ],
      ...(timed && {
        OR: [
          { digestSentAt: null },
          { digestSentAt: { lt: new Date(now.getTime() - SINCE_LAST_MS) } },
        ],
        // not too soon after one of the other emails (lifeRules.ts
        // MAILS_APART_MS): one on Saturday morning still leaves Sunday
        digestItems: {
          none: {
            OR: OTHER_MAILS.map((prefix) => ({
              item: { startsWith: prefix },
            })),
            sentAt: { gte: new Date(now.getTime() - MAILS_APART_MS) },
          },
        },
      }),
    },
    // whoever has waited longest first
    orderBy: [{ digestSentAt: { sort: "asc", nulls: "first" } }, { id: "asc" }],
    select: {
      id: true,
      username: true,
      recoveryEmail: true,
      emailCode: true,
      prefs: true,
      digestSentAt: true,
      ...APP_SIGNS,
    },
  });
  let sent = 0;
  let quiet = 0;
  let failed = 0;
  // asleep: one reader's, sent now, at night their time. capped: the day's
  // share of the mail used up
  let asleep = 0;
  let capped = false;
  for (const user of due) {
    if (sent >= most) break;
    const timeZone = (user.prefs as Prefs | null)?.timeZone;
    // not their Saturday (or Sunday) morning to evening yet (sent now: any
    // day, still never at night)
    if (
      timed &&
      (only === undefined
        ? !weeklyEmailHour(timeZone, now)
        : !isAwake(timeZone, now))
    ) {
      if (only !== undefined) asleep++;
      continue;
    }
    const key = String(user.id);
    if (only === undefined && !looked.isDue(key, now.getTime())) continue;
    // today's share of Resend's mail (DIGEST_PER_DAY), counted per UTC day
    const day = now.toISOString().slice(0, 10);
    const share = readerMailShare(day);
    const month = `${day.slice(0, 7)}-01`;
    // a place taken in the share, not yet spent on a mail that went
    let unspent = false;
    // their week marked as sent before the mail goes, put back if it fails
    let marked = false;
    try {
      const edit = await editOf(user.id);
      // the owner skipped this one: their week counts as done, and the
      // changes are used up
      if (edit?.skip) {
        // (marked as if it went 20 hours ago: this weekend is done, and no
        // other email of ours waits on one that never went)
        const { count } = await prisma.user.updateMany({
          where: { id: user.id, digestSentAt: user.digestSentAt },
          data: {
            digestSentAt: new Date(now.getTime() - MAILS_APART_MS - 60_000),
          },
        });
        if (count) await useUpEdit(user.id, edit);
        quiet++;
        continue;
      }
      const { raw, digest, mail } = await weeklyMailOf(user, now, edit);
      if (!mail) {
        // the owner took every line out: those are told, and the changes
        // used up, so they don't hold the next weeks back
        if (edit && !isEmpty(raw)) {
          await told(user.id, hiddenOf(raw, edit), now).catch(() => {});
          await useUpEdit(user.id, edit).catch(() => {});
        }
        looked.mark(key, now.getTime());
        quiet++;
        continue;
      }
      // the share used up: the rest wait for tomorrow (Sunday's catch-up,
      // or next weekend first in line)
      if (!(await claimApiCall(share, config.DIGEST_PER_DAY, month))) {
        capped = true;
        break;
      }
      unspent = true;
      // Marked sent first: a mail that went is never sent again (Sunday's
      // catch-up) because a later write failed. Only if no other server
      // marked it in the meantime
      // (and not if one of the other emails went since this run's list was
      // read: their job runs beside this one, lifeRules.ts MAILS_APART_MS)
      const { count: mine } = await prisma.user.updateMany({
        where: {
          id: user.id,
          digestSentAt: user.digestSentAt,
          // still wanted, at this address: the list was read when the run
          // began, and they may have unsubscribed since
          weeklyEmail: true,
          emailConfirmed: true,
          deletingAt: null,
          recoveryEmail: user.recoveryEmail,
          emailCode: user.emailCode,
          // (nor one of the other emails, or one of the owner's own)
          ...(timed && {
            digestItems: {
              none: {
                OR: OTHER_MAILS.map((prefix) => ({
                  item: { startsWith: prefix },
                })),
                sentAt: { gte: new Date(now.getTime() - MAILS_APART_MS) },
              },
            },
          }),
        },
        data: { digestSentAt: now },
      });
      if (!mine) {
        await releaseApiCall(share, month);
        unspent = false;
        continue;
      }
      marked = true;
      if (sent > 0) await pause(PAUSE_MS);
      await send(user.recoveryEmail!, mail);
      unspent = false;
      marked = false;
      sent++;
      // the owner's changes were for this one
      if (edit) await useUpEdit(user.id, edit).catch(() => {});
      // told: none of it is mailed again, nor the lines the owner took out
      // (a failure here is only logged: the mail went, and their week is
      // already marked)
      await told(
        user.id,
        {
          ...shownOf(digest),
          ...(edit ? merged(shownOf(digest), hiddenOf(raw, edit)) : {}),
        },
        now,
      ).catch((e) =>
        console.error(`weekly email for user ${user.id}: not noted:`, e),
      );
    } catch (e) {
      // a mail that didn't go gives its place back, and their week is as it was
      if (unspent) await releaseApiCall(share, month).catch(() => {});
      // (only if it's still this run's mark: never another server's)
      if (marked)
        await prisma.user
          .updateMany({
            where: { id: user.id, digestSentAt: now },
            data: { digestSentAt: user.digestSentAt },
          })
          .catch(() => {});
      looked.mark(key, now.getTime());
      failed++;
      console.error(
        `weekly email for user ${user.id} failed: ${mailErrorCode(e)}`,
      );
    }
  }
  return { due: due.length, sent, quiet, failed, asleep, capped };
}

// these lines told to them now: none is mailed again before its time
function told(userId: number, digest: Digest, now: Date) {
  const items = keysOf(digest);
  return prisma.$transaction([
    prisma.digestItem.deleteMany({ where: { userId, item: { in: items } } }),
    prisma.digestItem.createMany({
      data: items.map((item) => ({ userId, item, sentAt: now })),
    }),
  ]);
}
const merged = (a: Digest, b: Digest): Digest => ({
  ...a,
  out: [...a.out, ...b.out],
  soon: [...a.soon, ...b.soon],
  drops: [...a.drops, ...b.drops],
  targets: [...(a.targets ?? []), ...(b.targets ?? [])],
});

// for the tests: forgets who was looked at
export const forgetLooked = () => looked.clear();

export function startDigestSender() {
  if (!digestSwitchOn()) return;
  startEvery(
    "weekly email",
    async () => {
      // (each reader on their own weekend morning: weeklyEmailHour)
      // one server at a time: two would mail the same readers twice
      const result = await oneAtATime(
        "weekly-email",
        () => sendDueDigests(),
        // as long as a run may take (each sends at most so many), well
        // under the hour between runs, so two never overlap
        50 * 60_000,
      );
      if (result === "locked") return;
      // every run that looked at anyone: "no news" is worth seeing too
      if (result.sent + result.failed + result.quiet)
        console.log(
          `weekly email: ${result.sent} sent, ${result.failed} failed, ${result.quiet} with no news`,
        );
    },
    { everyMs: HOUR_MS, firstAfterMs: 10 * 60_000 },
  );
}
