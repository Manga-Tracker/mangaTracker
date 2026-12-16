// /api/owner/privacy: privacy requests the owner receives, by email or
// otherwise: a reader asks for their data, for it to be deleted or
// corrected, or for it to stop being used. Each is kept with when it's due
// (30 days from when it came) and what was done, as the record that it
// was answered. The work itself is on the reader's page (download their
// data, delete the account). The owner's alone; every change is logged
import { Router, type Request, type Response } from "express";
import { body, param } from "express-validator";
import { prisma } from "../config/prisma.js";
import { AppError, NotFoundError } from "../errors/AppError.js";
import { rejectInvalid } from "../middlewares/validate.js";
import { exactly } from "../models/exactly.js";
import { ownerArea } from "./ownerAccess.js";
import { changedSince, ownerChange, registerUndo } from "./ownerLog.js";
import { reasonRule } from "./reasonRule.js";
import { endOfPacificDay } from "./pacificDay.js";

export const privacyRouter = Router();

export const KINDS = ["export", "delete", "correct", "stop", "other"] as const;
const STATUSES = ["open", "done", "refused"] as const;
const DUE_DAYS = 30;
const actor = (res: Response) =>
  res.locals.owner as { id: number; name: string };

// GET /  the open ones first, the soonest due first; then the last closed
privacyRouter.get("/", ownerArea("owner"), async (_req, res: Response) => {
  const [open, closed] = await Promise.all([
    prisma.privacyRequest.findMany({
      where: { status: "open" },
      orderBy: { dueAt: "asc" },
      include: { user: { select: { id: true, username: true } } },
    }),
    prisma.privacyRequest.findMany({
      where: { status: { not: "open" } },
      orderBy: { doneAt: "desc" },
      take: 50,
      include: { user: { select: { id: true, username: true } } },
    }),
  ]);
  res.set("Cache-Control", "no-store").json({ open, closed });
});

// POST / { kind, username?, contact, details?, receivedOn?, reason }
privacyRouter.post(
  "/",
  ownerArea("owner"),
  body("kind").isIn(KINDS),
  body("username")
    .optional({ values: "falsy" })
    .isString()
    .trim()
    .isLength({ max: 40 }),
  body("contact").isString().trim().isLength({ min: 3, max: 200 }),
  body("details")
    .optional({ values: "falsy" })
    .isString()
    .trim()
    .isLength({ max: 2000 }),
  body("receivedOn")
    .optional({ values: "falsy" })
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .withMessage("A day like 2026-12-15."),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    let userId: number | null = null;
    if (req.body.username) {
      const user = await prisma.user.findFirst({
        where: { username: exactly(req.body.username) },
        select: { id: true },
      });
      if (!user) throw new NotFoundError("No reader by that username.");
      userId = user.id;
    }
    // a day on the owner's clock (Pacific): one that exists, not to come,
    // and within the last year
    let receivedAt = new Date();
    if (req.body.receivedOn) {
      const end = endOfPacificDay(req.body.receivedOn);
      if (!end) throw new AppError("That day doesn't exist.", 400);
      const today = new Date().toLocaleDateString("en-CA", {
        timeZone: "America/Los_Angeles",
      });
      if (req.body.receivedOn > today)
        throw new AppError("That day hasn't come yet.", 400);
      if (end.getTime() < Date.now() - 366 * 86_400_000)
        throw new AppError("That's over a year ago.", 400);
      receivedAt = req.body.receivedOn === today ? new Date() : end;
    }
    const made = await ownerChange(
      actor(res),
      {
        action: "privacy.add",
        reason: req.body.reason,
        targetUserId: userId,
        target: `privacy:${req.body.kind}`,
      },
      async (tx, line) => {
        const row = await tx.privacyRequest.create({
          data: {
            kind: req.body.kind,
            userId,
            contact: req.body.contact,
            details: req.body.details || null,
            receivedAt,
            dueAt: new Date(receivedAt.getTime() + DUE_DAYS * 86_400_000),
          },
        });
        line.after = { id: row.id, status: "open" };
        return row;
      },
    );
    res.status(201).json({ id: made.id });
  },
);

// PUT /:id { status, outcome?, reason }  done (what was done), refused
// (why), or open again
privacyRouter.put(
  "/:id",
  ownerArea("owner"),
  param("id").isInt({ min: 1, max: 2_147_483_647 }).toInt(),
  body("status").isIn(STATUSES),
  body("outcome")
    .optional({ values: "falsy" })
    .isString()
    .trim()
    .isLength({ max: 1000 }),
  // a refusal says why: it's the record
  body("outcome")
    .if(body("status").equals("refused"))
    .isString()
    .trim()
    .isLength({ min: 3 })
    .withMessage("Say why it was refused."),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    await ownerChange(
      actor(res),
      { action: "privacy.status", reason: req.body.reason },
      async (tx, line) => {
        const had = await tx.privacyRequest.findUnique({ where: { id } });
        if (!had) throw new NotFoundError("No such request.");
        if (had.status === req.body.status)
          throw new AppError(`It's ${had.status} already.`, 409);
        line.targetUserId = had.userId;
        line.target = `privacy:${had.kind}`;
        const closing = req.body.status !== "open";
        const next = {
          status: req.body.status as string,
          outcome: closing ? req.body.outcome || null : had.outcome,
          doneAt: closing ? new Date() : null,
          doneBy: closing ? actor(res).name : null,
        };
        line.before = {
          id,
          status: had.status,
          outcome: had.outcome,
          doneAt: had.doneAt?.toISOString() ?? null,
          doneBy: had.doneBy,
        };
        line.after = {
          id,
          ...next,
          doneAt: next.doneAt?.toISOString() ?? null,
        };
        await tx.privacyRequest.update({ where: { id }, data: next });
      },
    );
    res.sendStatus(204);
  },
);

registerUndo("privacy.status", async (tx, line) => {
  const before = line.before as {
    id: number;
    status: string;
    outcome: string | null;
    doneAt: string | null;
    doneBy: string | null;
  };
  const after = line.after as { status: string; doneAt: string | null };
  const now = await tx.privacyRequest.findUnique({ where: { id: before.id } });
  // the same status from the same moment: nothing has changed it since
  if (
    !now ||
    now.status !== after.status ||
    (now.doneAt?.toISOString() ?? null) !== after.doneAt
  )
    throw changedSince();
  await tx.privacyRequest.update({
    where: { id: before.id },
    data: {
      status: before.status,
      outcome: before.outcome,
      doneAt: before.doneAt && new Date(before.doneAt),
      doneBy: before.doneBy,
    },
  });
});
