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
import { countAnnouncement, sendAnnouncement } from "../push/pushSender.js";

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

// the readers an audience names (null: everyone)
async function readersOf(req: Request): Promise<number[] | null> {
  const audience = req.body.audience as Audience;
  if (audience === "everyone") return null;
  if (audience === "premium") {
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
  if (audience === "series") {
    const rows = await prisma.manga.findMany({
      where: {
        name: { equals: String(req.body.series).trim(), mode: "insensitive" },
      },
      select: { userId: true },
      distinct: ["userId"],
    });
    return rows.flatMap((r) => (r.userId === null ? [] : [r.userId]));
  }
  const one = await prisma.user.findFirst({
    where: {
      username: {
        equals: String(req.body.username).trim(),
        mode: "insensitive",
      },
    },
    select: { id: true },
  });
  if (!one) throw new NotFoundError("No reader by that username.");
  return [one.id];
}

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
    const userIds = await readersOf(req);
    const { readers } = await countAnnouncement(userIds);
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
        after: { ...message, audience: req.body.audience, readers },
      },
      async (tx) => {
        // one at a time, a few minutes apart: a double press, or two tabs,
        // never send it twice (the lock first, so a second waits and then
        // sees the first's line)
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(424242)`;
        const lately = await tx.ownerAction.findFirst({
          where: {
            action: "push.send",
            at: { gt: new Date(Date.now() - APART_MS) },
          },
        });
        if (lately)
          throw new AppError(
            "An alert went out in the last few minutes. Wait a moment.",
            429,
          );
        return null;
      },
    );
    res.status(202).json({ readers });
    // and how it went, in the server's log
    sendAnnouncement(userIds, message)
      .then((sent) =>
        console.log(
          `owner alert sent: ${sent.readers} readers reached, ${sent.failed} failed`,
        ),
      )
      .catch((e: Error) => console.error("owner alert:", e.message));
  },
);
