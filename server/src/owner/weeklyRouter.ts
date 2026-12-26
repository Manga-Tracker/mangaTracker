// /api/owner/people/:id/weekly: one reader's next weekly email, as it would
// go now, and the owner's changes to it (digest/weeklyEdits.ts): a note of
// their own on top, lines taken out, the email skipped, or sent now. The
// owner's alone: it reads what a reader would be mailed.
//   GET    /          the email as it stands: why it would or wouldn't go,
//                     its lines (taken-out ones too, to put back), the
//                     changes made, and the email itself (html)
//   PUT    /          { note?, hidden?, skip? }  the changes, all at once
//   DELETE /          the changes, undone
//   POST   /send      it goes now, whatever the day: every other rule holds.
//                     { force: true }: whatever the hour too, and however
//                     lately they had an email of ours (never to a reader
//                     who hasn't said yes to email, or past the day's mail)
import { Router, type Request, type Response } from "express";
import { body, param } from "express-validator";
import { prisma } from "../config/prisma.js";
import { AppError, NotFoundError } from "../errors/AppError.js";
import { rejectInvalid } from "../middlewares/validate.js";
import { freshSignIn, ownerArea } from "./ownerAccess.js";
import { ownerChange } from "./ownerLog.js";
import { reasonRule } from "./reasonRule.js";
import { isAwake } from "../push/readerTime.js";
import type { Prefs } from "../models/userQueries.js";
import { digestFor } from "../digest/digestData.js";
import { saidName } from "../digest/digestEmail.js";
import { isEmpty, type Digest } from "../digest/digestRules.js";
import {
  digestSwitchOn,
  sendDueDigests,
  weeklyMailOf,
} from "../digest/digestSender.js";
import { APP_SIGNS } from "../digest/hasApp.js";
import { MAILS_APART_MS, OTHER_MAILS } from "../digest/lifeRules.js";
import { mailingAddress } from "./siteSettings.js";
import { editOf, NOTE_MOST, withEdit } from "../digest/weeklyEdits.js";

export const ownerWeeklyRouter = Router({ mergeParams: true });

const idParam = param("id").isInt({ min: 1, max: 2_147_483_647 }).toInt();
// a week since the last weekly email before another (digestSender.ts)
const WEEK_MS = 5 * 24 * 60 * 60_000;

async function readerOf(req: Request) {
  const user = await prisma.user.findUnique({
    where: { id: Number(req.params.id) },
    select: {
      id: true,
      username: true,
      prefs: true,
      emailCode: true,
      recoveryEmail: true,
      emailConfirmed: true,
      weeklyEmail: true,
      deletingAt: true,
      suspendedUntil: true,
      digestSentAt: true,
      ...APP_SIGNS,
    },
  });
  if (!user) throw new NotFoundError("No such reader.");
  return user;
}

// why it can't go to them at all, in the owner's words (digestSender.ts's
// list: their yes to email, at a confirmed address, on an open account)
const blockedWhy = (user: Awaited<ReturnType<typeof readerOf>>, now: Date) =>
  !user.recoveryEmail
    ? "They have no email address."
    : !user.emailConfirmed
      ? "Their email address isn't confirmed yet."
      : // (an account from before the links had codes: none of our emails
        // can carry its unsubscribe link, so none goes)
        !user.emailCode
        ? "Their account has no code for its email links (an old account), so no email of ours can go to it."
        : !user.weeklyEmail
          ? "Their weekly email is off."
          : user.deletingAt
            ? "Their account is being deleted."
            : user.suspendedUntil && user.suspendedUntil > now
              ? "Their account is suspended."
              : null;

// what an email of ours is called, from its name in digest_items
const mailName = (item: string) =>
  item === "life:welcome"
    ? "their welcome email"
    : item === "life:start"
      ? "the day-3 nudge"
      : item === "life:back"
        ? "the away-a-month email"
        : "an email you wrote";
const whenSaid = (at: Date) =>
  `${at.toISOString().slice(0, 16).replace("T", " ")} UTC`;

// Why "send it now" found nothing to send: which rule about when, and
// until when. What counts as their weekly email isn't only one that went:
// an email of yours to everyone stands for it, and so does a skipped week
async function notYetWhy(userId: number, now: Date) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { digestSentAt: true },
  });
  const last = user?.digestSentAt ?? null;
  if (last && now.getTime() - last.getTime() < WEEK_MS)
    return `Not yet: their week was marked done on ${whenSaid(last)} (a weekly email, an email of yours to everyone, or a skipped week), and the next can't go until ${whenSaid(new Date(last.getTime() + WEEK_MS))}. "Send it anyway" goes past this.`;
  const other = await prisma.digestItem.findFirst({
    where: {
      userId,
      sentAt: { gte: new Date(now.getTime() - MAILS_APART_MS) },
      OR: OTHER_MAILS.map((p) => ({ item: { startsWith: p } })),
    },
    orderBy: { sentAt: "desc" },
    select: { item: true, sentAt: true },
  });
  if (other)
    return `Not yet: ${mailName(other.item)} went on ${whenSaid(other.sentAt)}, and nothing else of ours goes until ${whenSaid(new Date(other.sentAt.getTime() + MAILS_APART_MS))}. "Send it anyway" goes past this.`;
  return "It didn't go: something about their account changed as it was sent. Reload and try again.";
}

// each line of it, in the words the owner sees it by
function linesOf(digest: Digest) {
  return [
    ...digest.out.map((i) => ({
      key: i.key,
      kind: "New",
      label: `${saidName(i)} ${i.book}`,
    })),
    ...digest.soon.map((i) => ({
      key: i.key,
      kind: "Coming up",
      label: `${saidName(i)} ${i.book}`,
    })),
    ...(digest.targets ?? []).map((i) => ({
      key: i.key,
      kind: "At their price",
      label: i.title,
    })),
    ...digest.drops.map((i) => ({
      key: i.key,
      kind: "Cheaper than usual",
      label: i.title,
    })),
  ];
}

// GET /
ownerWeeklyRouter.get(
  "/",
  ownerArea("owner"),
  idParam,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const user = await readerOf(req);
    const now = new Date();
    const edit = await editOf(user.id);
    const blocked = blockedWhy(user, now);
    const raw = await digestFor(user, now);
    const edited = withEdit(raw, edit);
    const built =
      blocked || edit?.skip ? null : await weeklyMailOf(user, now, edit);
    const lastSent = user.digestSentAt;
    // when it can go next: a week after the last, and 20 hours from any of
    // our other emails
    const since = new Date(now.getTime() - MAILS_APART_MS);
    const otherLately = await prisma.digestItem.findFirst({
      where: {
        userId: user.id,
        sentAt: { gte: since },
        OR: OTHER_MAILS.map((p) => ({ item: { startsWith: p } })),
      },
      orderBy: { sentAt: "desc" },
      select: { sentAt: true },
    });
    const weekAfter = lastSent ? new Date(lastSent.getTime() + WEEK_MS) : null;
    const gapAfter = otherLately
      ? new Date(otherLately.sentAt.getTime() + MAILS_APART_MS)
      : null;
    const readyAt = [weekAfter, gapAfter]
      .filter((d): d is Date => d !== null && d > now)
      .sort((a, b) => b.getTime() - a.getTime())[0];
    res.set("Cache-Control", "no-store").json({
      blocked,
      // nothing worth an email this week (without a note): it doesn't go
      empty: isEmpty(edited),
      skip: Boolean(edit?.skip),
      prices: Boolean(mailingAddress()),
      lastSent,
      // not before then, even sent now
      readyAt: readyAt ?? null,
      edit: edit ?? { note: null, hidden: [], skip: false },
      lines: linesOf(raw).map((l) => ({
        ...l,
        hidden: edit?.hidden.includes(l.key) ?? false,
      })),
      subject: built?.mail?.subject ?? null,
      html: built?.mail?.html ?? null,
    });
  },
);

// PUT / { note?, hidden?, skip? }
ownerWeeklyRouter.put(
  "/",
  ownerArea("owner"),
  idParam,
  body("note")
    .optional({ values: "null" })
    .isString()
    .isLength({ max: NOTE_MOST })
    .withMessage(`A note of up to ${NOTE_MOST} letters.`),
  body("hidden").optional().isArray({ max: 200 }),
  body("hidden.*").isString().isLength({ max: 200 }),
  body("skip").optional().isBoolean(),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const user = await readerOf(req);
    const before = await editOf(user.id);
    const next = {
      note:
        req.body.note === undefined
          ? (before?.note ?? null)
          : String(req.body.note ?? "").trim() || null,
      hidden: Array.isArray(req.body.hidden)
        ? [...new Set(req.body.hidden as string[])]
        : (before?.hidden ?? []),
      skip:
        req.body.skip === undefined
          ? (before?.skip ?? false)
          : Boolean(req.body.skip),
    };
    // in the Log, as every change of the owner's is: what their email
    // will say, and what it was
    await ownerChange(
      res.locals.owner,
      {
        action: "weekly.edit",
        reason: "Their next weekly email",
        targetUserId: user.id,
        before: before
          ? { note: before.note, hidden: before.hidden, skip: before.skip }
          : null,
        after: next,
      },
      async (tx) => {
        // nothing left changed: no row at all
        if (!next.note && !next.hidden.length && !next.skip)
          await tx.weeklyEdit.deleteMany({ where: { userId: user.id } });
        else
          await tx.weeklyEdit.upsert({
            where: { userId: user.id },
            create: { userId: user.id, ...next },
            update: next,
          });
      },
    );
    res.sendStatus(204);
  },
);

// DELETE /
ownerWeeklyRouter.delete(
  "/",
  ownerArea("owner"),
  idParam,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const user = await readerOf(req);
    const before = await editOf(user.id);
    if (!before) return void res.sendStatus(204);
    await ownerChange(
      res.locals.owner,
      {
        action: "weekly.edit",
        reason: "Their next weekly email: back as it was",
        targetUserId: user.id,
        before: { note: before.note, hidden: before.hidden, skip: before.skip },
        after: null,
      },
      (tx) => tx.weeklyEdit.deleteMany({ where: { userId: user.id } }),
    );
    res.sendStatus(204);
  },
);

// POST /send { reason }  now: refused, with why, when a rule says not yet.
// It can't be unsent: after a recent sign-in, and in the Log
ownerWeeklyRouter.post(
  "/send",
  ownerArea("owner"),
  freshSignIn,
  idParam,
  reasonRule,
  body("force").optional().isBoolean({ strict: true }),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const user = await readerOf(req);
    const now = new Date();
    const force = req.body.force === true;
    // only where the weekly email itself runs: a copy of the site on
    // someone's own computer never mails a real reader
    if (!digestSwitchOn())
      throw new AppError("Emails are switched off on this server.", 409);
    // (said here, by name: the sender would only find nobody to send to)
    const blocked = blockedWhy(user, now);
    if (blocked) throw new AppError(`It can't go to them. ${blocked}`, 409);
    const edit = await editOf(user.id);
    if (edit?.skip)
      throw new AppError("It's set to skip. Turn skipping off first.", 409);
    if (!force && !isAwake((user.prefs as Prefs | null)?.timeZone, now))
      throw new AppError(
        "It's night where they are. Press it again in their morning, or let it go on the weekend.",
        409,
      );
    if (!(await weeklyMailOf(user, now, edit)).mail)
      throw new AppError(
        "There's nothing in it this week. Add a note, and it will go.",
        409,
      );
    const result = await sendDueDigests(now, 1, user.id, force);
    if (result.sent) {
      await ownerChange(
        res.locals.owner,
        {
          action: "weekly.send",
          reason: req.body.reason,
          targetUserId: user.id,
          after: {
            note: edit?.note ?? null,
            hidden: edit?.hidden ?? [],
            ...(force && { forced: true }),
          },
        },
        async () => null,
      );
      return void res.json({ sent: true });
    }
    if (result.failed)
      throw new AppError("It couldn't be sent. Try again in a while.", 502);
    if (result.capped)
      throw new AppError(
        "Today's sending limit is used up. It goes tomorrow, or on the weekend.",
        409,
      );
    if (result.asleep)
      throw new AppError(
        "It's night where they are. Press it again in their morning.",
        409,
      );
    // (a forced one finds the same: only the rules that always hold are left)
    throw new AppError(await notYetWhy(user.id, now), 409);
  },
);
