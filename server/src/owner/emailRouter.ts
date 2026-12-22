// /api/owner/email: an email the owner writes, to one reader, the readers of
// one series, the readers seen lately, or everyone the weekly email goes
// to. It keeps every rule the site's own emails keep:
//   - only to readers the weekly email goes to (theirs on, address
//     confirmed, never a closed or suspended account): that's their yes to
//     email, and turning it off stops this too
//   - never within 20 hours of another of our emails to them, either way
//     (lifeRules.ts MAILS_APART_MS: the weekly one and the others look for
//     these as "mail:<id>" too)
//   - the same day's share of the mail (lifeRules.ts readerMailShare,
//     DIGEST_PER_DAY), so password resets always have room. The rest go
//     the next day
//   - in their own morning to evening, never at night their time
//   - its unsubscribe link and header, and the postal address
// One to everyone (or everyone seen lately) stands for that week's weekly
// email: theirs is counted as sent, and its news waits a week. Replies go
// to the site's inbox (digestEmail.ts REPLY_TO).
// The owner's alone, after a recent sign-in. First a count, a preview as a
// reader would see it and a test to their own address; sending names the
// count, so nothing goes to more people than the owner saw. Logged; it
// can't be unsent. One at a time, a few minutes apart
import { Router, type Request, type Response } from "express";
import { body } from "express-validator";
import { prisma } from "../config/prisma.js";
import config from "../config/config.js";
import { AppError, NotFoundError } from "../errors/AppError.js";
import { rejectInvalid } from "../middlewares/validate.js";
import { freshSignIn, ownerArea } from "./ownerAccess.js";
import { ownerChange } from "./ownerLog.js";
import { reasonRule } from "./reasonRule.js";
import { exactly } from "../models/exactly.js";
import { startEvery } from "../collector/fillShared.js";
import { claimApiCall, releaseApiCall } from "../models/apiAllowance.js";
import {
  MAILS_APART_MS,
  OTHER_MAILS,
  readerMailShare,
} from "../digest/lifeRules.js";
import { ownerMail } from "../digest/digestEmail.js";
import { TooDeep } from "../digest/ownerHtml.js";
import { APP_SIGNS, hasApp } from "../digest/hasApp.js";
import { isAwake } from "../push/readerTime.js";
import type { Prefs } from "../models/userQueries.js";
import sendEmail from "../util/email/sendEmail.js";
import { mailErrorCode } from "../util/email/mailError.js";
import { fill, fillsFor } from "./ownerMailFills.js";

export const ownerEmailRouter = Router();

const FROM = "updates@mangatracker.xyz";
export const MAIL_AUDIENCES = [
  "everyone",
  "active",
  "series",
  "reader",
] as const;
type Audience = (typeof MAIL_AUDIENCES)[number];
// "seen lately": opened the site or app in this long
const ACTIVE_DAYS = 14;
const DAY_MS = 24 * 60 * 60_000;
// a page on this site, as the button opens it
const SAME_SITE = /^\/(?![/\\])[^\s\\]{0,199}$/;
const APART_MS = 3 * 60 * 1000;
// looked at again for a week: readers asleep now, or who had another of
// our emails in the last 20 hours, or past today's share, get it later. A
// big audience takes days (the share is DIGEST_PER_DAY, shared with the
// other emails): more than a week's worth is refused when it's sent
const SENDING_FOR_MS = 7 * DAY_MS;
// on a weekend the weekly email comes first: the owner's take at most a
// quarter of the day's share
const ownerShareToday = (now: Date) =>
  [0, 6].includes(now.getUTCDay())
    ? Math.floor(config.DIGEST_PER_DAY / 4)
    : config.DIGEST_PER_DAY;
// how many days an audience this big takes to reach, about
const daysFor = (readers: number) =>
  Math.max(
    1,
    Math.ceil(readers / Math.max(1, Math.floor(config.DIGEST_PER_DAY * 0.75))),
  );
// a little apart, as the weekly email's are (Resend takes a few a second)
const PAUSE_MS = 600;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

// how it's named in digest_items once it went to a reader
export const mailKey = (id: string | number) => `mail:${id}`;

type Who = { audience: Audience; series?: string; userId?: number };
type Words = {
  subject: string;
  body: string;
  button?: { label: string; path: string };
  // `body` is the owner's own HTML (digestEmail.ts ownerHtmlMail)
  html?: boolean;
};
// how long the words may be: plain, or a whole designed email (Gmail cuts
// one past 102 KB short, so the composer warns well before this)
const PLAIN_MOST = 5000;
const HTML_MOST = 95_000;
// the email as it goes, foot included: under where Gmail cuts one short
// (102 KB, and the unsubscribe line with it)
const MAIL_MOST_BYTES = 98 * 1024;

// the readers our emails may go to at all (digestSender.ts's list)
const reachable = (now: Date) => ({
  weeklyEmail: true,
  emailConfirmed: true,
  recoveryEmail: { not: null },
  emailCode: { not: null },
  deletingAt: null,
  OR: [{ suspendedUntil: null }, { suspendedUntil: { lt: now } }],
});

// `joinedBy`: only readers who had joined by then (a line's own time: the
// people the owner counted, never a reader who signed up during its week)
async function readersOf(who: Who, now = new Date(), joinedBy?: Date) {
  const narrowed =
    who.audience === "reader"
      ? { id: who.userId ?? -1 }
      : who.audience === "series"
        ? { manga: { some: { name: exactly(String(who.series)) } } }
        : who.audience === "active"
          ? {
              visits: {
                some: {
                  day: { gte: new Date(now.getTime() - ACTIVE_DAYS * DAY_MS) },
                },
              },
            }
          : {};
  return prisma.user.findMany({
    where: {
      AND: [
        reachable(now),
        narrowed,
        ...(joinedBy ? [{ createdAt: { lte: joinedBy } }] : []),
      ],
    },
    orderBy: { id: "asc" },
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
}
type Reader = Awaited<ReturnType<typeof readersOf>>[number];

// had one of our emails in the last 20 hours: theirs waits
async function mailedLately(userIds: number[], now: Date) {
  const since = new Date(now.getTime() - MAILS_APART_MS);
  const [items, weekly] = await Promise.all([
    prisma.digestItem.findMany({
      where: {
        userId: { in: userIds },
        sentAt: { gte: since },
        OR: OTHER_MAILS.map((p) => ({ item: { startsWith: p } })),
      },
      select: { userId: true },
    }),
    prisma.user.findMany({
      where: { id: { in: userIds }, digestSentAt: { gte: since } },
      select: { id: true },
    }),
  ]);
  return new Set([...items.map((r) => r.userId), ...weekly.map((r) => r.id)]);
}

// one reader's email: null when the words ask for something they have none
// of (a next volume)
async function mailFor(reader: Reader, words: Words, now = new Date()) {
  const fills = await fillsFor(reader, `${words.subject}\n${words.body}`, now);
  const subject = fill(words.subject, fills);
  const text = fill(words.body, fills, Boolean(words.html));
  if (subject === null || text === null) return null;
  return ownerMail(
    {
      username: reader.username,
      code: reader.emailCode!,
      hasApp: hasApp(reader),
    },
    {
      subject,
      body: text,
      ...(words.html ? { html: true } : { button: words.button }),
    },
  );
}

// ---------- the owner's requests ----------

const audienceRules = [
  body("audience").isIn(MAIL_AUDIENCES),
  body("series")
    .if(body("audience").equals("series"))
    .isString()
    .trim()
    .isLength({ min: 1, max: 200 }),
  body("username")
    .if(body("audience").equals("reader"))
    .isString()
    .trim()
    .isLength({ min: 1, max: 40 }),
];
const wordsRules = [
  body("subject").isString().trim().isLength({ min: 1, max: 120 }),
  body("html").optional().isBoolean(),
  body("body")
    .isString()
    .trim()
    .custom((value: string, { req }) => {
      const most = req.body.html === true ? HTML_MOST : PLAIN_MOST;
      if (value.length < 1 || value.length > most)
        throw new Error(`Write a message of up to ${most} characters.`);
      return true;
    }),
  body("buttonLabel")
    .optional({ values: "falsy" })
    .isString()
    .trim()
    .isLength({ max: 40 }),
  body("buttonPath")
    .optional({ values: "falsy" })
    .isString()
    .trim()
    .matches(SAME_SITE)
    .withMessage('A page on this site, like "/deals".'),
];

async function whoOf(req: Request): Promise<Who> {
  const audience = req.body.audience as Audience;
  if (audience === "series")
    return { audience, series: String(req.body.series).trim() };
  if (audience !== "reader") return { audience };
  const one = await prisma.user.findFirst({
    where: { username: exactly(String(req.body.username).trim()) },
    select: { id: true },
  });
  if (!one) throw new NotFoundError("No reader by that username.");
  return { audience, userId: one.id };
}
const wordsOf = (req: Request): Words => ({
  subject: String(req.body.subject).trim(),
  body: String(req.body.body).trim(),
  ...(req.body.html === true ? { html: true } : {}),
  ...(req.body.html !== true && req.body.buttonPath
    ? {
        button: {
          label: String(req.body.buttonLabel || "Open Manga Tracker").trim(),
          path: String(req.body.buttonPath).trim(),
        },
      }
    : {}),
});

// An email of the owner's own HTML that can't go as written: refused with
// why, before it's counted, previewed or sent (ownerHtml.ts TooDeep, or too
// big for Gmail). Its fill-ins are tried with a long stand-in name
function checkWords(words: Words) {
  if (!words.html) return;
  let mail;
  try {
    mail = ownerMail(
      { username: "x".repeat(40), code: "x".repeat(32) },
      {
        subject: words.subject,
        body: words.body
          .replaceAll("{name}", "x".repeat(15))
          .replaceAll("{next volume}", "x".repeat(80))
          .replaceAll("{next price}", "x".repeat(30)),
        html: true,
      },
    );
  } catch (e) {
    if (e instanceof TooDeep) throw new AppError(e.message, 400);
    throw e;
  }
  const size = Buffer.byteLength(mail.html);
  if (size > MAIL_MOST_BYTES)
    throw new AppError(
      `It's ${Math.round(size / 1024)} KB with its unsubscribe line: Gmail cuts emails off past 102 KB, and hides the rest. Make it shorter, or use fewer inline styles.`,
      400,
    );
}

// how many would get it: all of them, how many of those must wait (another
// of our emails lately), and how many the words leave out (no next volume)
async function countOf(who: Who, words: Words | null, now = new Date()) {
  let readers = await readersOf(who, now);
  const all = readers.length;
  if (
    words &&
    /\{next (volume|price)\}/.test(`${words.subject}${words.body}`)
  ) {
    const kept: Reader[] = [];
    for (const reader of readers)
      if (await mailFor(reader, words, now)) kept.push(reader);
    readers = kept;
  }
  // (of those it goes to: the ones left out never wait)
  const waiting = await mailedLately(
    readers.map((r) => r.id),
    now,
  );
  return {
    readers: readers.length,
    waiting: waiting.size,
    leftOut: all - readers.length,
    // the most of our emails a day, all kinds together, and about how many
    // days this one takes to reach them all
    perDay: config.DIGEST_PER_DAY,
    days: daysFor(readers.length),
  };
}

// POST /count { audience, series?, username?, subject?, body? }
ownerEmailRouter.post(
  "/count",
  ownerArea("owner"),
  ...audienceRules,
  rejectInvalid,
  async (req: Request, res: Response) => {
    // (with words, it can say who their fill-ins leave out)
    const words: Words | null =
      typeof req.body.body === "string" && req.body.body.trim()
        ? {
            subject: String(req.body.subject ?? ""),
            body: String(req.body.body),
            ...(req.body.html === true ? { html: true } : {}),
          }
        : null;
    if (words) checkWords(words);
    res.json(await countOf(await whoOf(req), words));
  },
);

// POST /preview { audience, series?, username?, subject, body, buttonLabel?,
// buttonPath? }  the email as its first reader (or the one named) would get it
ownerEmailRouter.post(
  "/preview",
  ownerArea("owner"),
  ...audienceRules,
  ...wordsRules,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const words = wordsOf(req);
    checkWords(words);
    for (const reader of await readersOf(await whoOf(req))) {
      const mail = await mailFor(reader, words);
      if (mail)
        return res.json({
          reader: reader.username,
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
        });
    }
    throw new AppError("Nobody it would go to has what it asks for.", 404);
  },
);

// POST /test { subject, body, buttonLabel?, buttonPath? }  to the owner's
// own address, filled in from their own shelf
ownerEmailRouter.post(
  "/test",
  ownerArea("owner"),
  ...wordsRules,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const me = await prisma.user.findUniqueOrThrow({
      where: { id: res.locals.owner.id },
      select: {
        id: true,
        username: true,
        recoveryEmail: true,
        emailConfirmed: true,
        emailCode: true,
        prefs: true,
        digestSentAt: true,
        ...APP_SIGNS,
      },
    });
    if (!me.recoveryEmail || !me.emailConfirmed)
      throw new AppError(
        "Your account has no confirmed email to send it to.",
        409,
      );
    const mail = await mailFor(
      { ...me, emailCode: me.emailCode ?? "test" },
      (() => {
        const words = wordsOf(req);
        checkWords(words);
        return words;
      })(),
    );
    if (!mail)
      throw new AppError("Your own shelf has nothing for its fill-ins.", 409);
    await sendEmail({
      from: FROM,
      to: me.recoveryEmail,
      subject: `[Test] ${mail.subject}`,
      html: mail.html,
      text: mail.text,
      headers: mail.headers,
    });
    res.json({ to: me.recoveryEmail });
  },
);

// POST /send { audience, series?, username?, subject, body, buttonLabel?,
// buttonPath?, expectReaders, reason }  goes out in the background
ownerEmailRouter.post(
  "/send",
  ownerArea("owner"),
  freshSignIn,
  ...audienceRules,
  ...wordsRules,
  body("expectReaders").isInt({ min: 0 }).toInt(),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    if (!emailSwitchOn())
      throw new AppError(
        "Emails are switched off on this server (EMAIL_DIGEST).",
        409,
      );
    const who = await whoOf(req);
    const words = wordsOf(req);
    checkWords(words);
    const { readers, days } = await countOf(who, words);
    if (readers === 0) throw new AppError("Nobody would get it.", 400);
    if (days > 6)
      throw new AppError(
        `That's more readers than a week of sending reaches (about ${config.DIGEST_PER_DAY} emails a day). Choose readers seen lately, or one series.`,
        409,
      );
    if (readers !== req.body.expectReaders)
      throw new AppError(
        `It would reach ${readers} readers now, not ${req.body.expectReaders}. Check the count again.`,
        409,
      );
    // to everyone: it's their week's email
    const replacesWeekly =
      who.audience === "everyone" || who.audience === "active";
    await ownerChange(
      res.locals.owner,
      {
        action: "email.send",
        reason: req.body.reason,
        target: `audience:${who.audience}`.slice(0, 300),
        // one reader's: theirs, so erasing their account clears it too
        targetUserId: who.audience === "reader" ? (who.userId ?? null) : null,
        after: { ...words, who, readers, replacesWeekly, reached: 0 },
      },
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(424243)`;
        const lately = await tx.ownerAction.findFirst({
          where: {
            action: "email.send",
            at: { gt: new Date(Date.now() - APART_MS) },
          },
        });
        if (lately || sending)
          throw new AppError(
            "An email went out in the last few minutes. Wait a moment.",
            429,
          );
        return null;
      },
    );
    res.status(202).json({ readers });
    sendOwnerMails().catch(() => {});
  },
);

// ---------- going out ----------

const emailSwitchOn = () =>
  config.EMAIL_DIGEST !== "off" &&
  (config.EMAIL_DIGEST === "on" || config.ENV === "PROD");

type Line = Words & { who: Who; replacesWeekly?: boolean; reached?: number };
let sending = false;
// pretend sender, for tests only: nothing leaves
let sendForTests:
  ((to: string, mail: { subject: string }) => Promise<void>) | null = null;
export const useMailSenderForTests = (send: typeof sendForTests) => {
  sendForTests = send;
};

// each reader once, claimed before it goes (a second server or run never
// sends it twice), given back if it fails
async function claimFor(userId: number, item: string, now: Date) {
  const won = await prisma.$executeRaw`
    INSERT INTO digest_items (user_id, item, sent_at)
    VALUES (${userId}, ${item}, ${now})
    ON CONFLICT (user_id, item) DO NOTHING`;
  return won > 0;
}
const unclaim = (userId: number, item: string, now: Date) =>
  prisma.digestItem.deleteMany({ where: { userId, item, sentAt: now } });
// claimed, and still theirs to get: the list was read when the run began,
// and the weekly and other emails' jobs run beside this one. Still wanted at
// that address, and none of our other emails in the last 20 hours (theirs
// look for this one's claim the same way: lifeEmails.ts, digestSender.ts)
async function stillTheirs(reader: Reader, item: string, now: Date) {
  const since = new Date(now.getTime() - MAILS_APART_MS);
  const ok = await prisma.user.count({
    where: {
      id: reader.id,
      ...reachable(now),
      recoveryEmail: reader.recoveryEmail,
      emailCode: reader.emailCode,
      AND: [
        { OR: [{ digestSentAt: null }, { digestSentAt: { lt: since } }] },
        {
          digestItems: {
            none: {
              item: { not: item },
              sentAt: { gte: since },
              OR: OTHER_MAILS.map((p) => ({ item: { startsWith: p } })),
            },
          },
        },
      ],
    },
  });
  return ok > 0;
}

let running: Promise<void> | null = null;
export async function sendOwnerMails(now = new Date()): Promise<void> {
  while (running) await running;
  running = runOwnerMails(now).finally(() => {
    running = null;
  });
  return running;
}

async function runOwnerMails(now: Date) {
  if (!emailSwitchOn() && !sendForTests) return;
  sending = true;
  try {
    const lines = await prisma.ownerAction.findMany({
      where: {
        action: "email.send",
        undoneAt: null,
        at: { gt: new Date(now.getTime() - SENDING_FOR_MS) },
      },
      orderBy: { id: "asc" },
    });
    const day = now.toISOString().slice(0, 10);
    const share = readerMailShare(day);
    const month = `${day.slice(0, 7)}-01`;
    for (const line of lines) {
      const after = line.after as Line | null;
      if (!after?.who) continue;
      const item = mailKey(line.id.toString());
      const readers = await readersOf(after.who, now, line.at);
      const already = new Set(
        (
          await prisma.digestItem.findMany({
            where: { item, userId: { in: readers.map((r) => r.id) } },
            select: { userId: true },
          })
        ).map((r) => r.userId),
      );
      const lately = await mailedLately(
        readers.map((r) => r.id),
        now,
      );
      let reached = 0;
      let full = false;
      for (const reader of readers) {
        if (already.has(reader.id) || lately.has(reader.id)) continue;
        if (!isAwake((reader.prefs as Prefs | null)?.timeZone, now)) continue;
        const mail = await mailFor(reader, after, now);
        // nothing for its fill-ins: never theirs
        if (!mail) continue;
        // today's share used up: the rest tomorrow
        if (!(await claimApiCall(share, ownerShareToday(now), month))) {
          full = true;
          break;
        }
        if (!(await claimFor(reader.id, item, now))) {
          await releaseApiCall(share, month);
          continue;
        }
        if (!(await stillTheirs(reader, item, now))) {
          await unclaim(reader.id, item, now).catch(() => {});
          await releaseApiCall(share, month).catch(() => {});
          continue;
        }
        if (reached > 0) await pause(sendForTests ? 0 : PAUSE_MS);
        try {
          if (sendForTests) await sendForTests(reader.recoveryEmail!, mail);
          else
            await sendEmail({
              from: FROM,
              to: reader.recoveryEmail!,
              subject: mail.subject,
              html: mail.html,
              text: mail.text,
              headers: mail.headers,
            });
        } catch (e) {
          // it didn't go: their place back, to try again next run
          await unclaim(reader.id, item, now).catch(() => {});
          await releaseApiCall(share, month).catch(() => {});
          console.error(
            `owner email to user ${reader.id}: ${mailErrorCode(e)}`,
          );
          continue;
        }
        reached++;
        // it went: what follows is only noted, never undone (it would send
        // it again)
        if (after.replacesWeekly)
          await Promise.all([
            // it was their week's email
            prisma.user.update({
              where: { id: reader.id },
              data: { digestSentAt: now },
            }),
            // and a skip the owner set for that week is done with
            prisma.weeklyEdit.updateMany({
              where: { userId: reader.id, skip: true },
              data: { skip: false },
            }),
          ]).catch((e) =>
            console.error(`owner email to user ${reader.id}: not noted:`, e),
          );
      }
      if (reached)
        await prisma.$executeRaw`
          UPDATE owner_actions
          SET after = jsonb_set(after, '{reached}',
            to_jsonb(COALESCE((after->>'reached')::int, 0) + ${reached}))
          WHERE id = ${line.id}`;
      // the day's share is used up: every other line waits too
      if (full) break;
    }
  } finally {
    sending = false;
  }
}

export function startOwnerMails() {
  startEvery("Owner emails", sendOwnerMails, {
    everyMs: 15 * 60 * 1000,
    firstAfterMs: 90 * 1000,
  });
}
