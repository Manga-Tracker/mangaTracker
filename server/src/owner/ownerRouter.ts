// /api/owner  The owner area's own routes: who you are in it, its log, and
// who helps run the site. Each change goes through ownerChange (ownerLog.ts)
// and so into the log. The older owner routes (stats, sales, reviews) stay
// where they are
import { reviewsRouter } from "./reviewsRouter.js";
import { Router, type Request, type Response } from "express";
import { body, param, query } from "express-validator";
import { prisma } from "../config/prisma.js";
import { rejectInvalid } from "../middlewares/validate.js";
import { sendError } from "../middlewares/errorHandler.js";
import { exactly } from "../models/exactly.js";
import { freshSignIn, freshUntil, ownerArea } from "./ownerAccess.js";
import {
  ownerChange,
  readLog,
  registerUndo,
  undoChange,
  UndoRefused,
  changedSince,
} from "./ownerLog.js";
import type { Actor } from "./ownerLog.js";
import { GIVEN_ROLES, roleOf } from "./roles.js";
import { peopleRouter } from "./peopleRouter.js";
import { operationsRouter } from "./operationsRouter.js";
import { catalogRouter } from "./catalogRouter.js";
import { ownerPricesRouter } from "./pricesRouter.js";
import { ownerPushRouter } from "./pushRouter.js";
import { ownerEmailRouter } from "./emailRouter.js";
import { ownerWeeklyRouter } from "./weeklyRouter.js";
import { ownerToBuyRouter } from "./toBuyRouter.js";
import { healthNow } from "./health.js";
import { privacyRouter } from "./privacyRouter.js";
import { readerStats } from "./ownerStats.js";
import { reasonRule } from "./reasonRule.js";

export const ownerRouter = Router();

// a change's answer says which log line it wrote, and whether that line can
// be undone, for the page's "Done · Undo" note (ownerLog.ts Actor.wrote).
// Set as the headers go out: the change has been written by then
ownerRouter.use((_req: Request, res: Response, next) => {
  const writeHead = res.writeHead.bind(res) as typeof res.writeHead;
  res.writeHead = ((...args: Parameters<typeof res.writeHead>) => {
    const wrote = (res.locals.owner as Actor | undefined)?.wrote;
    if (wrote && !res.headersSent)
      res.setHeader(
        "X-Owner-Line",
        `${wrote.id}${wrote.undoable ? ";undo" : ""}`,
      );
    return writeHead(...args);
  }) as typeof res.writeHead;
  next();
});

// GET /me  your role, and until when your sign-in counts as recent
ownerRouter.get("/me", ownerArea("viewer"), (req: Request, res: Response) => {
  const until = freshUntil(req);
  res.json({
    name: res.locals.owner.name,
    role: res.locals.owner.role,
    freshUntil:
      until && until > Date.now() ? new Date(until).toISOString() : null,
  });
});

// GET /log?before=&userId=&q=  newest first, 50 at a time
ownerRouter.get(
  "/log",
  ownerArea("viewer"),
  query("before").optional().isInt({ min: 1 }),
  query("userId").optional().isInt({ min: 1 }).toInt(),
  query("q").optional().isString().isLength({ max: 100 }),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { before, userId, q } = req.query as Record<string, string>;
    res.json(
      await readLog({
        before: before ? BigInt(before) : undefined,
        userId: userId ? Number(userId) : undefined,
        q,
      }),
    );
  },
);

// POST /log/:id/undo  { reason }
ownerRouter.post(
  "/log/:id/undo",
  ownerArea("owner"),
  freshSignIn,
  param("id").isInt({ min: 1 }),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    try {
      await undoChange(
        res.locals.owner,
        BigInt(req.params.id as string),
        req.body.reason,
      );
    } catch (e) {
      if (e instanceof UndoRefused) return void sendError(res, 409, e.message);
      throw e;
    }
    res.sendStatus(204);
  },
);

// GET /team  who helps run the site
ownerRouter.get("/team", ownerArea("viewer"), async (_req, res: Response) => {
  const helpers = await prisma.user.findMany({
    where: { role: { not: null } },
    select: { id: true, username: true, ownerAs: true, role: true },
    orderBy: { username: "asc" },
  });
  res.json({
    team: helpers
      .map((u) => ({ id: u.id, name: u.username, role: roleOf(u) }))
      .filter((u) => u.role && u.role !== "owner"),
  });
});

// PUT /team  { username, role: "moderator" | "viewer" | null, reason }
// gives a reader a role, changes it, or takes it away (null)
ownerRouter.put(
  "/team",
  ownerArea("owner"),
  freshSignIn,
  body("username").isString().trim().isLength({ min: 1, max: 40 }),
  body("role")
    .custom(
      (role) =>
        role === null || (GIVEN_ROLES as readonly string[]).includes(role),
    )
    .withMessage("A role is moderator, viewer, or none."),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { username, role, reason } = req.body as {
      username: string;
      role: string | null;
      reason: string;
    };
    const user = await prisma.user.findFirst({
      where: { username: exactly(username.trim()) },
      select: { id: true, username: true, ownerAs: true, role: true },
    });
    if (!user) return void sendError(res, 404, "No reader has that username.");
    if (roleOf(user) === "owner")
      return void sendError(
        res,
        409,
        "The owner's role can't be changed here.",
      );
    if ((user.role ?? null) === role) return void res.sendStatus(204);
    await ownerChange(
      res.locals.owner,
      {
        action: "user.role",
        reason,
        targetUserId: user.id,
        before: { role: user.role },
        after: { role },
      },
      (tx) => tx.user.update({ where: { id: user.id }, data: { role } }),
    );
    res.sendStatus(204);
  },
);

registerUndo("user.role", async (tx, line) => {
  const before = line.before as { role: string | null } | null;
  if (line.targetUserId === null) return;
  const now = await tx.user.findUnique({ where: { id: line.targetUserId } });
  if (!now) throw new UndoRefused("That account has been erased since.");
  if ((now.role ?? null) !== (line.after as { role: string | null }).role)
    throw changedSince();
  await tx.user.updateMany({
    where: { id: line.targetUserId },
    data: { role: before?.role ?? null },
  });
});

// the readers: find, open, change (peopleRouter.ts)
// one reader's next weekly email, and the owner's changes to it
// (weeklyRouter.ts): before the rest of /people, which has no such route
ownerRouter.use("/people/:id/weekly", ownerWeeklyRouter);
ownerRouter.use("/people", peopleRouter);

// settings, background jobs, redirects, restarting (operationsRouter.ts)
ownerRouter.use(operationsRouter);
// the owner's word on series pages: facts, volumes, box sets, After the
// anime (catalogRouter.ts)
ownerRouter.use("/catalog", catalogRouter);
// the owner's word on prices and deals (pricesRouter.ts)
ownerRouter.use("/prices", ownerPricesRouter);
// an alert to readers' phones and browsers (pushRouter.ts)
ownerRouter.use("/push", ownerPushRouter);
// an email from the owner to readers (emailRouter.ts)
ownerRouter.use("/email", ownerEmailRouter);
// every reader's To buy list at once (toBuyRouter.ts)
ownerRouter.use("/to-buy", ownerToBuyRouter);

// privacy requests received, and what was done (privacyRouter.ts)
ownerRouter.use("/privacy", privacyRouter);
// every review: find, take down, put back (moderators too)
ownerRouter.use("/reviews", reviewsRouter);

// GET /health  the server's day: errors, crawlers, lookups used, jobs
ownerRouter.get("/health", ownerArea("owner"), async (_req, res) => {
  res.set("Cache-Control", "no-store").json(await healthNow());
});
// GET /stats/readers  active readers, sign-ups, coming back, top series
ownerRouter.get("/stats/readers", ownerArea("owner"), async (_req, res) => {
  res
    .set("Cache-Control", "no-store")
    .json(await readerStats(res.locals.owner.id));
});
