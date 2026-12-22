// /api/owner/push: a phone and browser alert from the owner to readers:
// everyone, Premium readers, the readers of one series, or one reader.
// It goes the way alerts do (push/pushSender.ts sendAnnouncement): only to
// readers who left release alerts on, on devices that show them, never to
// a closed or suspended account. The owner's alone, after a recent
// sign-in; first a count of who'd get it, and sending names that count, so
// nothing goes to more people than the owner saw. Logged; it can't be
// unsent, so there's no undo. One at a time, a few minutes apart
import { Router, type Request, type Response } from "express";
import { body } from "express-validator";
import { prisma } from "../config/prisma.js";
import { AppError, NotFoundError } from "../errors/AppError.js";
import { rejectInvalid } from "../middlewares/validate.js";
import { freshSignIn, ownerArea } from "./ownerAccess.js";
import { ownerChange } from "./ownerLog.js";
import { reasonRule } from "./reasonRule.js";
import {
  countAnnouncement,
  pushSwitchOn,
  sendAnnouncement,
} from "../push/pushSender.js";
import { exactly } from "../models/exactly.js";
import { startEvery } from "../collector/fillShared.js";

export const ownerPushRouter = Router();

export const AUDIENCES = ["everyone", "premium", "series", "reader"] as const;
type Audience = (typeof AUDIENCES)[number];
// a page on this site, as the alert opens it
const SAME_SITE = /^\/(?![/\\])[^\s\\]{0,199}$/;
const APART_MS = 3 * 60 * 1000;

const audienceRules = [
  body("audience").isIn(AUDIENCES),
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

type Who = { audience: Audience; series?: string; userId?: number };

// the readers an audience names (null: everyone), worked out again each
// time it's sent (a reader who joined Premium since, or added the series)
async function readersOfWho(who: Who): Promise<number[] | null> {
  if (who.audience === "everyone") return null;
  if (who.audience === "premium") {
    const rows = await prisma.user.findMany({
      where: {
        OR: [
          { plan: "early" },
          {
            plan: "collector",
            OR: [{ planUntil: null }, { planUntil: { gt: new Date() } }],
          },
        ],
      },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }
  if (who.audience === "series") {
    // the name exactly, in any capitals (exactly: "_" and "%" are letters)
    const rows = await prisma.manga.findMany({
      where: { name: exactly(String(who.series)) },
      select: { userId: true },
      distinct: ["userId"],
    });
    return rows.flatMap((r) => (r.userId === null ? [] : [r.userId]));
  }
  return who.userId ? [who.userId] : [];
}

// what was asked, with a named reader found by their username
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
const readersOf = async (req: Request) => readersOfWho(await whoOf(req));

// POST /count { audience, series?, username? }  how many would get it
ownerPushRouter.post(
  "/count",
  ownerArea("owner"),
  ...audienceRules,
  rejectInvalid,
  async (req: Request, res: Response) => {
    res.json(await countAnnouncement(await readersOf(req)));
  },
);

// POST /send { audience, series?, username?, title, body, url?,
// expectReaders, reason }  sent now, in the background; answers at once
ownerPushRouter.post(
  "/send",
  ownerArea("owner"),
  freshSignIn,
  ...audienceRules,
  body("title").isString().trim().isLength({ min: 1, max: 65 }),
  body("body").isString().trim().isLength({ min: 1, max: 240 }),
  body("url")
    .optional({ values: "falsy" })
    .isString()
    .trim()
    .matches(SAME_SITE)
    .withMessage('A page on this site, like "/deals".'),
  body("expectReaders").isInt({ min: 0 }).toInt(),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    if (!pushSwitchOn())
      throw new AppError(
        "Alerts are switched off on this server (Settings, PUSH_ALERTS).",
        409,
      );
    const who = await whoOf(req);
    const { readers } = await countAnnouncement(await readersOfWho(who));
    if (readers === 0) throw new AppError("Nobody would get it.", 400);
    // who'd get it changed since the owner looked: they look again
    if (readers !== req.body.expectReaders)
      throw new AppError(
        `It would reach ${readers} readers now, not ${req.body.expectReaders}. Check the count again.`,
        409,
      );
    const message = {
      title: req.body.title,
      body: req.body.body,
      url: req.body.url || "/",
      tag: `announcement-${Date.now()}`,
    };
    await ownerChange(
      res.locals.owner,
      {
        action: "push.send",
        reason: req.body.reason,
        target: `audience:${req.body.audience}`.slice(0, 300),
        after: { ...message, who, readers, reached: 0 },
      },
      async (tx) => {
        // one at a time, a few minutes apart, and never while one is still
        // going out here: a double press, or two tabs, never send twice
        // (the lock first, so a second waits and then sees the first's line)
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(424242)`;
        const lately = await tx.ownerAction.findFirst({
          where: {
            action: "push.send",
            at: { gt: new Date(Date.now() - APART_MS) },
          },
        });
        if (lately || sending)
          throw new AppError(
            "An alert went out in the last few minutes. Wait a moment.",
            429,
          );
        return null;
      },
    );
    res.status(202).json({ readers });
    // now, to the readers awake; the rest as their morning comes
    sendAnnouncements().catch(() => {});
  },
);

// ---------- going out ----------

// looked at again for two days: a reader asleep now, or who had an alert
// today already (one buzz a day: push/pushSender.ts), gets it tomorrow
const SENDING_FOR_MS = 48 * 60 * 60 * 1000;
let sending = false;
// pretend senders, for tests only: nothing leaves
type Senders = NonNullable<Parameters<typeof sendAnnouncement>[3]>;
let sendersForTests: Senders = {};
export const useSendersForTests = (senders: Senders) => {
  sendersForTests = senders;
};

// Every announcement of the last day, to its readers who haven't had it and
// are awake now: at once after sending, then every 15 minutes (a reader
// asleep gets it in their morning; a send a restart cut short goes on).
// Each reader is claimed before their alert goes (pushSender.ts), so none
// is sent one twice. How many it reached is kept on its log line
// (a run asked for while one is going waits for it, then goes too: what
// the first missed, the second finds)
let running: Promise<void> | null = null;
export async function sendAnnouncements(now = new Date()): Promise<void> {
  while (running) await running;
  running = runAnnouncements(now).finally(() => {
    running = null;
  });
  return running;
}
async function runAnnouncements(now: Date) {
  sending = true;
  try {
    const lines = await prisma.ownerAction.findMany({
      where: {
        action: "push.send",
        undoneAt: null,
        at: { gt: new Date(now.getTime() - SENDING_FOR_MS) },
      },
      orderBy: { id: "asc" },
    });
    for (const line of lines) {
      const after = line.after as {
        title: string;
        body: string;
        url: string;
        tag: string;
        who: Who;
        reached?: number;
      } | null;
      if (!after?.who) continue;
      const sent = await sendAnnouncement(
        line.id.toString(),
        await readersOfWho(after.who),
        {
          title: after.title,
          body: after.body,
          url: after.url,
          tag: after.tag,
        },
        { ...sendersForTests, now },
      );
      // added in the database, so two servers' counts both land
      if (sent.readers)
        await prisma.$executeRaw`
          UPDATE owner_actions
          SET after = jsonb_set(after, '{reached}',
            to_jsonb(COALESCE((after->>'reached')::int, 0) + ${sent.readers}))
          WHERE id = ${line.id}`;
    }
  } catch (e) {
    console.error("owner alerts:", (e as Error).message);
    // (and on the job, for Health and Settings)
    throw e;
  } finally {
    sending = false;
  }
}

export function startOwnerAlerts() {
  startEvery("Owner alerts", sendAnnouncements, {
    everyMs: 15 * 60 * 1000,
    firstAfterMs: 60 * 1000,
  });
}
