// /api/owner/people  The owner area's People: find readers, open one, and
// change what's theirs. Every change carries a reason and goes into the log
// (ownerLog.ts) with what was there before, and most can be undone from it.
//   viewer     sees the list and the pages
//   owner      everything else; account changes want a recent sign-in
// A reader can't be changed by these if they're the owner
import { Router, type Request, type Response } from "express";
import { body, param, query } from "express-validator";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../config/prisma.js";
import { usernameRule } from "../controllers/authController.js";
import { AppError, NotFoundError } from "../errors/AppError.js";
import { rejectInvalid } from "../middlewares/validate.js";
import userQueries from "../models/userQueries.js";
import { newResetToken } from "../util/resetToken.js";
import sendResetPasswordEmail from "../util/email/sendResetPasswordEmail.js";
import { isReservedName } from "../util/reservedNames.js";
import { freshSignIn, ownerArea } from "./ownerAccess.js";
import {
  changedSince,
  ownerChange,
  registerUndo,
  UndoRefused,
  type Change,
} from "./ownerLog.js";
import {
  FILTERS,
  CAME_FROM_GROUPS,
  cameFromCounts,
  type CameFromGroup,
  filterCounts,
  findPeople,
  personPage,
  SORTS,
  type PeopleFilter,
  type PeopleSort,
} from "./people.js";
import { reasonRule } from "./reasonRule.js";
import { endOfPacificDay } from "./pacificDay.js";
import { forgetStanding } from "./standing.js";
import { roleOf } from "./roles.js";

export const peopleRouter = Router();
type Tx = Prisma.TransactionClient;

const DELETE_AFTER_DAYS = 30;

// every session they're signed in on, ended
const endSessions = (tx: Tx, userId: number) =>
  tx.$executeRaw`DELETE FROM session WHERE (sess->>'userId')::int = ${userId}`;

// the reader a route names, refused if it's the owner (whom the owner area
// never changes) or isn't there
async function readerOf(req: Request, res: Response) {
  const id = Number(req.params.id);
  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, username: true, ownerAs: true, role: true },
  });
  if (!user) throw new NotFoundError("No such reader.");
  if (roleOf(user) === "owner")
    throw new AppError("The owner's account isn't changed from here.", 409);
  // a moderator acts on readers, never on someone on the team
  if (res.locals.owner.role !== "owner" && roleOf(user))
    throw new AppError("Only the owner changes someone on the team.", 403);
  return user;
}

// the longest a moderator may suspend someone for: longer is the owner's
const MODERATOR_MOST_DAYS = 30;

// a suspension longer than a moderator may give is the owner's to change
function beyondModerator(res: Response, until: Date | null) {
  if (
    res.locals.owner.role !== "owner" &&
    until &&
    until.getTime() > Date.now() + (MODERATOR_MOST_DAYS + 1) * 86_400_000
  )
    throw new AppError(
      "That suspension is longer than a moderator's: only the owner changes it.",
      403,
    );
}

const idParam = param("id").isInt({ min: 1, max: 2_147_483_647 });

// a change to one reader, logged against them
const change = <T>(
  req: Request,
  res: Response,
  userId: number,
  line: Omit<Change, "targetUserId" | "reason">,
  run: (tx: Tx, line: Change) => Promise<T>,
) =>
  ownerChange(
    res.locals.owner,
    { ...line, reason: req.body.reason, targetUserId: userId },
    run,
  );

// ---------- seeing ----------

// GET /?q=&filter=&sort=&page=
peopleRouter.get(
  "/",
  ownerArea("viewer"),
  query("q").optional().isString().isLength({ max: 254 }),
  query("filter").optional().isIn(FILTERS),
  query("from").optional().isIn(CAME_FROM_GROUPS),
  query("sort").optional().isIn(SORTS),
  query("page").optional().isInt({ min: 0, max: 10_000 }).toInt(),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { q, from, filter, sort, page } = req.query as {
      q?: string;
      from?: CameFromGroup;
      filter?: PeopleFilter;
      sort?: PeopleSort;
      page?: string;
    };
    const [found, counts, cameFrom] = await Promise.all([
      findPeople({
        q,
        from,
        filter,
        sort,
        page: Number(page ?? 0),
        // only the owner finds a reader by their email
        byEmail: res.locals.owner.role === "owner",
      }),
      filterCounts(),
      cameFromCounts(),
    ]);
    res.set("Cache-Control", "no-store").json({ ...found, counts, cameFrom });
  },
);

// GET /:id  their whole page
peopleRouter.get(
  "/:id",
  ownerArea("viewer"),
  idParam,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const page = await personPage(Number(req.params.id));
    if (!page) throw new NotFoundError("No such reader.");
    // the owner's notes are the owner's: a helper never sees them
    // their email, share code, notes and the owner's own notes are the
    // owner's: a helper sees the shelf and the account, not these
    const isOwner = res.locals.owner.role === "owner";
    res.set("Cache-Control", "no-store").json(
      isOwner
        ? page
        : {
            ...page,
            note: "",
            email: null,
            firstSteps: [],
            // a moderator looks after shared shelves: they see the link
            sharing:
              res.locals.owner.role === "moderator"
                ? page.sharing
                : { ...page.sharing, code: null },
            toBuy: page.toBuy.map((t) => ({ ...t, note: null })),
          },
    );
  },
);

// POST /:id/export { reason }  everything kept about them, as a file.
// Logged too: it's their data leaving the site. A POST, so another site
// can't set it off with a link, and the reason never sits in an address
peopleRouter.post(
  "/:id/export",
  ownerArea("owner"),
  freshSignIn,
  idParam,
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const page = await personPage(id);
    if (!page) throw new NotFoundError("No such reader.");
    await ownerChange(
      res.locals.owner,
      {
        action: "user.export",
        reason: req.body.reason,
        targetUserId: id,
      },
      async () => {},
    );
    res
      .set("Cache-Control", "no-store")
      .attachment(`manga-tracker-${page.name}.json`)
      .json({
        exportedAt: new Date().toISOString(),
        ...page,
        // the privacy requests about them: theirs too (privacyRouter.ts)
        privacyRequests: await prisma.privacyRequest.findMany({
          where: { userId: id },
          orderBy: { receivedAt: "asc" },
          select: {
            kind: true,
            contact: true,
            details: true,
            receivedAt: true,
            dueAt: true,
            status: true,
            doneAt: true,
            outcome: true,
          },
        }),
      });
  },
);

// PUT /:id/note { note }  the owner's private notes: not a change to the
// reader, so not logged
peopleRouter.put(
  "/:id/note",
  ownerArea("owner"),
  idParam,
  body("note").isString().isLength({ max: 5000 }),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const user = await readerOf(req, res);
    await prisma.user.update({
      where: { id: user.id },
      data: { ownerNote: req.body.note.trim() || null },
    });
    res.sendStatus(204);
  },
);

// ---------- the account ----------

// PATCH /:id/username { username, reason }
peopleRouter.patch(
  "/:id/username",
  // moderators too (readers only; see readerOf)
  ownerArea("moderator"),
  freshSignIn,
  idParam,
  usernameRule(body("username").isString().trim()),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const user = await readerOf(req, res);
    const username = String(req.body.username).trim();
    if (username === user.username) return void res.sendStatus(204);
    if (isReservedName(username))
      throw new AppError("That name is kept for the site.", 409);
    if (await userQueries.usernameTaken(username, user.id))
      throw new AppError("That username is taken. Try another.", 409);
    await change(
      req,
      res,
      user.id,
      {
        action: "user.username",
        before: { username: user.username },
        after: { username },
      },
      (tx) => tx.user.update({ where: { id: user.id }, data: { username } }),
    ).catch((e: { code?: string }) => {
      // taken by a sign-up meanwhile
      if (e.code === "P2002")
        throw new AppError("That username is taken. Try another.", 409);
      throw e;
    });
    res.sendStatus(204);
  },
);
registerUndo("user.username", async (tx, line) => {
  const before = line.before as { username: string };
  if (line.targetUserId === null) return;
  const now = await tx.user.findUnique({ where: { id: line.targetUserId } });
  if (!now) throw new UndoRefused("That account has been erased since.");
  if (now.username !== (line.after as { username: string }).username)
    throw changedSince();
  if (isReservedName(before.username))
    throw new UndoRefused("Their old username is kept for the site now.");
  const taken = await tx.user.findFirst({
    where: {
      username: { equals: before.username, mode: "insensitive" },
      id: { not: line.targetUserId },
    },
  });
  if (taken)
    throw new AppError("Their old username has been taken since.", 409);
  await tx.user.update({
    where: { id: line.targetUserId },
    data: { username: before.username },
  });
});

type PlanState = {
  plan: string;
  planUntil: string | null;
  collectorSince: string | null;
};
const planOf = (u: {
  plan: string;
  planUntil: Date | null;
  collectorSince: Date | null;
}): PlanState => ({
  plan: u.plan,
  planUntil: u.planUntil?.toISOString() ?? null,
  collectorSince: u.collectorSince?.toISOString() ?? null,
});
const setPlan = (tx: Tx, id: number, p: PlanState) =>
  tx.user.update({
    where: { id },
    data: {
      plan: p.plan,
      planUntil: p.planUntil && new Date(p.planUntil),
      collectorSince: p.collectorSince && new Date(p.collectorSince),
    },
  });

// PUT /:id/premium { until: "YYYY-MM-DD" | null, reason }  Premium given
// until a day, or taken away (null). One paid for through a store is left
// to the store: refunds and cancelling happen there
peopleRouter.put(
  "/:id/premium",
  ownerArea("owner"),
  freshSignIn,
  idParam,
  body("until")
    .custom((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(String(v)))
    .withMessage("Give a day, or none to take Premium away."),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const reader = await readerOf(req, res);
    const user = (await prisma.user.findUnique({
      where: { id: reader.id },
      select: {
        plan: true,
        planUntil: true,
        collectorSince: true,
        appleSubscription: true,
        googlePurchaseToken: true,
        planRenews: true,
      },
    }))!;
    // a store subscription runs its own course: neither shortened, nor
    // lengthened past what was paid, nor taken away from here
    const paidInStore = Boolean(
      (user.appleSubscription || user.googlePurchaseToken) &&
      user.planUntil &&
      user.planUntil > new Date(),
    );
    if (paidInStore)
      throw new AppError(
        "They pay for Premium through the App Store or Google Play: it's changed, cancelled or refunded there.",
        409,
      );
    // an early account, or Premium with no end, already has everything; an
    // end date would one day take it away
    if (user.plan === "early" || (user.plan === "collector" && !user.planUntil))
      throw new AppError(
        "They already have everything, for good. Nothing to give or take.",
        409,
      );
    const until =
      req.body.until === null ? null : endOfPacificDay(String(req.body.until));
    if (req.body.until !== null && !until)
      throw new AppError("That day doesn't exist.", 400);
    const before = planOf(user);
    const after: PlanState =
      until === null
        ? {
            plan: "free",
            planUntil: null,
            collectorSince: before.collectorSince,
          }
        : {
            plan: "collector",
            planUntil: until.toISOString(),
            collectorSince: before.collectorSince ?? new Date().toISOString(),
          };
    if (after.planUntil && new Date(after.planUntil) < new Date())
      throw new AppError("That day has already passed.", 400);
    await change(
      req,
      res,
      reader.id,
      { action: "user.premium", before, after },
      (tx) => setPlan(tx, reader.id, after),
    );
    res.sendStatus(204);
  },
);
registerUndo("user.premium", async (tx, line) => {
  if (line.targetUserId === null) return;
  const now = await tx.user.findUnique({ where: { id: line.targetUserId } });
  if (!now) throw new UndoRefused("That account has been erased since.");
  const after = line.after as PlanState;
  // a purchase or another change since: the newer one stands
  if (
    now.plan !== after.plan ||
    (now.planUntil?.toISOString() ?? null) !== after.planUntil
  )
    throw changedSince();
  await setPlan(tx, line.targetUserId, line.before as PlanState);
});

// PUT /:id/counted { counted, reason }  whether the stats count them: a
// tester's account or a store reviewer's isn't a reader's. Nothing changes
// for whoever uses it
peopleRouter.put(
  "/:id/counted",
  ownerArea("owner"),
  idParam,
  body("counted").isBoolean({ strict: true }),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { id } = await readerOf(req, res);
    const notCounted = !req.body.counted;
    const had = await prisma.user.findUniqueOrThrow({
      where: { id },
      select: { notCounted: true },
    });
    if (had.notCounted === notCounted) return void res.sendStatus(204);
    await change(
      req,
      res,
      id,
      { action: "user.counted", before: had, after: { notCounted } },
      (tx) => tx.user.update({ where: { id }, data: { notCounted } }),
    );
    res.sendStatus(204);
  },
);
registerUndo("user.counted", async (tx, line) => {
  if (line.targetUserId === null) return;
  const now = await tx.user.findUnique({ where: { id: line.targetUserId } });
  if (!now) throw new UndoRefused("That account has been erased since.");
  if (now.notCounted !== (line.after as { notCounted: boolean }).notCounted)
    throw changedSince();
  await tx.user.update({
    where: { id: line.targetUserId },
    data: { notCounted: (line.before as { notCounted: boolean }).notCounted },
  });
});

// POST /:id/sign-out { reason }  ends every session they're signed in on
peopleRouter.post(
  "/:id/sign-out",
  ownerArea("owner"),
  idParam,
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const user = await readerOf(req, res);
    const ended = await change(
      req,
      res,
      user.id,
      { action: "user.sign-out" },
      async (tx, line) => {
        const n = await endSessions(tx, user.id);
        line.after = { sessionsEnded: n };
        return n;
      },
    );
    res.json({ ended });
  },
);

type Standing = {
  suspendedUntil: string | null;
  suspendedReason: string | null;
};

// POST /:id/suspend { until: "YYYY-MM-DD", message?, reason }  they can't
// sign in until then, and are told `message` when they try; signed out now
peopleRouter.post(
  "/:id/suspend",
  // moderators too (readers only; see readerOf)
  ownerArea("moderator"),
  freshSignIn,
  idParam,
  body("until").isString(),
  body("message").optional().isString().trim().isLength({ max: 300 }),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const reader = await readerOf(req, res);
    const until = endOfPacificDay(String(req.body.until));
    if (!until) throw new AppError("That day doesn't exist.", 400);
    if (until < new Date())
      throw new AppError("That day has already passed.", 400);
    if (
      res.locals.owner.role !== "owner" &&
      until.getTime() > Date.now() + (MODERATOR_MOST_DAYS + 1) * 86_400_000
    )
      throw new AppError(
        `A moderator can suspend for up to ${MODERATOR_MOST_DAYS} days.`,
        403,
      );
    const user = (await prisma.user.findUnique({
      where: { id: reader.id },
      select: { suspendedUntil: true, suspendedReason: true },
    }))!;
    beyondModerator(res, user.suspendedUntil);
    const before: Standing = {
      suspendedUntil: user.suspendedUntil?.toISOString() ?? null,
      suspendedReason: user.suspendedReason,
    };
    const after: Standing = {
      suspendedUntil: until.toISOString(),
      suspendedReason: req.body.message || null,
    };
    await change(
      req,
      res,
      reader.id,
      { action: "user.suspend", before, after },
      async (tx) => {
        await tx.user.update({
          where: { id: reader.id },
          data: {
            suspendedUntil: until,
            suspendedReason: after.suspendedReason,
          },
        });
        await endSessions(tx, reader.id);
      },
    );
    forgetStanding(reader.id);
    res.sendStatus(204);
  },
);
const setStanding = (tx: Tx, id: number, s: Standing) =>
  tx.user.update({
    where: { id },
    data: {
      suspendedUntil: s.suspendedUntil && new Date(s.suspendedUntil),
      suspendedReason: s.suspendedReason,
    },
  });
// puts a standing back, if it's still what the line left. A suspension
// put back ends their sessions again, as suspending did
async function standingBack(
  tx: Tx,
  line: { before: unknown; after: unknown; targetUserId: number | null },
) {
  if (line.targetUserId === null) return;
  const id = line.targetUserId;
  const now = await tx.user.findUnique({ where: { id } });
  if (!now) throw new UndoRefused("That account has been erased since.");
  const after = line.after as Standing;
  if ((now.suspendedUntil?.toISOString() ?? null) !== after.suspendedUntil)
    throw changedSince();
  const before = line.before as Standing;
  await setStanding(tx, id, before);
  if (before.suspendedUntil && new Date(before.suspendedUntil) > new Date())
    await endSessions(tx, id);
  return () => void forgetStanding(id);
}
registerUndo("user.suspend", standingBack);

// POST /:id/unsuspend { reason }
peopleRouter.post(
  "/:id/unsuspend",
  // moderators too (readers only; see readerOf)
  ownerArea("moderator"),
  idParam,
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const reader = await readerOf(req, res);
    const user = (await prisma.user.findUnique({
      where: { id: reader.id },
      select: { suspendedUntil: true, suspendedReason: true },
    }))!;
    if (!user.suspendedUntil) return void res.sendStatus(204);
    beyondModerator(res, user.suspendedUntil);
    const before: Standing = {
      suspendedUntil: user.suspendedUntil.toISOString(),
      suspendedReason: user.suspendedReason,
    };
    const after: Standing = { suspendedUntil: null, suspendedReason: null };
    await change(
      req,
      res,
      reader.id,
      { action: "user.unsuspend", before, after },
      (tx) => setStanding(tx, reader.id, after),
    );
    forgetStanding(reader.id);
    res.sendStatus(204);
  },
);
registerUndo("user.unsuspend", standingBack);

type Closing = { sharing: boolean; hiddenReviews: number[] };

// POST /:id/delete { reason }  closed at once: signed out, can't sign in,
// their shared shelf off and reviews hidden. Erased for good after 30 days
// (purgeDeleted.ts); until then undone from the log
peopleRouter.post(
  "/:id/delete",
  ownerArea("owner"),
  freshSignIn,
  idParam,
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const reader = await readerOf(req, res);
    const user = (await prisma.user.findUnique({
      where: { id: reader.id },
      select: { deletingAt: true, shareEnabled: true },
    }))!;
    if (user.deletingAt) return void res.sendStatus(204);
    await change(
      req,
      res,
      reader.id,
      { action: "user.delete" },
      async (tx, line) => {
        const shown = await tx.volumeReview.findMany({
          where: { userId: reader.id, status: "shown" },
          select: { id: true },
        });
        const closing: Closing = {
          sharing: user.shareEnabled,
          hiddenReviews: shown.map((r) => r.id),
        };
        line.before = closing;
        line.after = { deletingAt: new Date().toISOString() };
        await tx.volumeReview.updateMany({
          where: { id: { in: closing.hiddenReviews } },
          data: { status: "hidden" },
        });
        await tx.user.update({
          where: { id: reader.id },
          data: { deletingAt: new Date(), shareEnabled: false },
        });
        await endSessions(tx, reader.id);
      },
    );
    forgetStanding(reader.id);
    res.json({ erasedAfterDays: DELETE_AFTER_DAYS });
  },
);
registerUndo("user.delete", async (tx, line) => {
  if (line.targetUserId === null) return;
  const before = line.before as Closing;
  const id = line.targetUserId;
  const still = await tx.user.findUnique({ where: { id } });
  if (!still) throw new UndoRefused("That account has already been erased.");
  if (!still.deletingAt) throw changedSince();
  await tx.user.update({
    where: { id: line.targetUserId },
    data: { deletingAt: null, shareEnabled: before.sharing },
  });
  await tx.volumeReview.updateMany({
    where: { id: { in: before.hiddenReviews }, status: "hidden" },
    data: { status: "shown" },
  });
  return () => void forgetStanding(id);
});

// POST /:id/reset-link { reason }  mails a password reset link to their
// confirmed address
peopleRouter.post(
  "/:id/reset-link",
  ownerArea("owner"),
  idParam,
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const reader = await readerOf(req, res);
    const user = (await prisma.user.findUnique({
      where: { id: reader.id },
      select: { recoveryEmail: true, emailConfirmed: true },
    }))!;
    if (!user.recoveryEmail || !user.emailConfirmed)
      throw new AppError("They have no confirmed email to send it to.", 409);
    const token = newResetToken();
    await change(req, res, reader.id, { action: "user.reset-link" }, () =>
      userQueries.fillToken(token, reader.id),
    );
    await sendResetPasswordEmail(token, user.recoveryEmail, reader.username);
    res.sendStatus(204);
  },
);

// PUT /:id/sharing { on: false, reason }  turns their shared shelf off (a
// takedown); they can turn it on again themselves
peopleRouter.put(
  "/:id/sharing",
  // moderators too (readers only; see readerOf)
  ownerArea("moderator"),
  idParam,
  body("on").isBoolean(),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const reader = await readerOf(req, res);
    const user = (await prisma.user.findUnique({
      where: { id: reader.id },
      select: { shareEnabled: true, deletingAt: true },
    }))!;
    if (req.body.on === true && user.deletingAt)
      throw new AppError("That account is being deleted.", 409);
    const on = Boolean(req.body.on);
    // only the reader turns their shelf on: a moderator only takes one down,
    // and an account being deleted stays off
    if (on && res.locals.owner.role !== "owner")
      throw new AppError("Only the reader turns their shelf on.", 403);
    if (user.shareEnabled === on) return void res.sendStatus(204);
    await change(
      req,
      res,
      reader.id,
      { action: "user.sharing", before: { on: !on }, after: { on } },
      (tx) =>
        tx.user.update({
          where: { id: reader.id },
          data: { shareEnabled: on },
        }),
    );
    res.sendStatus(204);
  },
);
registerUndo("user.sharing", async (tx, line) => {
  if (line.targetUserId === null) return;
  const now = await tx.user.findUnique({ where: { id: line.targetUserId } });
  if (!now) throw new UndoRefused("That account has been erased since.");
  if (now.shareEnabled !== (line.after as { on: boolean }).on)
    throw changedSince();
  await tx.user.update({
    where: { id: line.targetUserId },
    data: { shareEnabled: (line.before as { on: boolean }).on },
  });
});

// ---------- their shelf ----------

async function shelfRow(req: Request, userId: number) {
  const row = await prisma.manga.findFirst({
    where: { id: Number(req.params.mangaId), userId },
  });
  if (!row) throw new NotFoundError("That series isn't on their shelf.");
  return row;
}

// "1-4, 6" -> [1, 2, 3, 4, 6]. A range is of whole volumes; a single
// number may be a half (5.5, a special)
export function volumeList(text: string): number[] | null {
  const out = new Set<number>();
  for (const part of text
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)) {
    const range = /^(\d+)\s*[-–]\s*(\d+)$/.exec(part);
    if (range) {
      const [a, b] = [Number(range[1]), Number(range[2])];
      if (b < a || b - a > 500) return null;
      for (let v = a; v <= b; v++) out.add(v);
    } else if (/^\d+(?:\.\d+)?$/.test(part)) out.add(Number(part));
    else return null;
  }
  return [...out].sort((x, y) => x - y);
}

// POST /:id/shelf { name, reason }  adds a series to their shelf
peopleRouter.post(
  "/:id/shelf",
  ownerArea("owner"),
  idParam,
  body("name").isString().trim().isLength({ min: 1, max: 200 }),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const reader = await readerOf(req, res);
    const name = String(req.body.name).trim();
    const made = await change(
      req,
      res,
      reader.id,
      { action: "shelf.add", target: `series:${name}`.slice(0, 300) },
      async (tx, line) => {
        const row = await tx.manga.create({
          data: { userId: reader.id, name },
          select: { id: true, updatedAt: true },
        });
        line.after = {
          name,
          mangaId: row.id,
          updatedAt: row.updatedAt.toISOString(),
        };
        return { id: row.id };
      },
    );
    res.status(201).json(made);
  },
);
// taken off again, unless the reader has changed it since
registerUndo("shelf.add", async (tx, line) => {
  const { mangaId, updatedAt } = line.after as {
    mangaId: number;
    updatedAt: string;
  };
  const row = await tx.manga.findFirst({
    where: { id: mangaId, userId: line.targetUserId },
  });
  if (!row) return;
  // used since (volumes ticked, books added): the reader's now, not ours
  const books = await tx.ownedBook.count({ where: { mangaId } });
  if (
    row.updatedAt.toISOString() !== updatedAt ||
    row.ownedList.length ||
    row.volumesOwned ||
    books
  )
    throw changedSince();
  await tx.manga.delete({ where: { id: mangaId } });
});

type ShelfFields = {
  ownedList?: number[];
  volumesOwned?: number | null;
  readVolume?: number | null;
  rating?: number | null;
};
const FIELDS = ["ownedList", "volumesOwned", "readVolume", "rating"] as const;
const sameFields = (row: ShelfFields, want: ShelfFields) =>
  FIELDS.every(
    (f) =>
      !(f in want) ||
      JSON.stringify(row[f] ?? null) === JSON.stringify(want[f] ?? null),
  );

// PATCH /:id/shelf/:mangaId { owned?: "1-4, 6", readVolume?, rating?, reason }
// only what's sent changes
peopleRouter.patch(
  "/:id/shelf/:mangaId",
  ownerArea("owner"),
  idParam,
  param("mangaId").isInt({ min: 1, max: 2_147_483_647 }),
  body("owned").optional().isString().isLength({ max: 2000 }),
  body("readVolume")
    .optional({ values: "null" })
    .isInt({ min: 0, max: 5000 })
    .toInt(),
  body("rating").optional({ values: "null" }).isInt({ min: 1, max: 5 }).toInt(),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const reader = await readerOf(req, res);
    const row = await shelfRow(req, reader.id);
    const data: ShelfFields = {};
    if (req.body.owned !== undefined) {
      const owned = volumeList(req.body.owned);
      if (!owned) throw new AppError('Write volumes like "1-4, 6".', 400);
      data.ownedList = owned;
      // the highest volume they own, as the shelf keeps it
      data.volumesOwned = owned.length ? Math.floor(Math.max(...owned)) : null;
    }
    if (req.body.readVolume !== undefined)
      data.readVolume = req.body.readVolume;
    if (req.body.rating !== undefined) data.rating = req.body.rating;
    if (!Object.keys(data).length) return void res.sendStatus(204);
    const before = Object.fromEntries(
      Object.keys(data).map((f) => [f, row[f as keyof ShelfFields]]),
    );
    await change(
      req,
      res,
      reader.id,
      {
        action: "shelf.edit",
        target: `series:${row.name}`.slice(0, 300),
        before: { mangaId: row.id, ...before },
        after: { mangaId: row.id, ...data },
      },
      (tx) =>
        tx.manga.update({
          where: { id: row.id },
          data: { ...data, updatedAt: new Date() },
        }),
    );
    res.sendStatus(204);
  },
);
registerUndo("shelf.edit", async (tx, line) => {
  const { mangaId, ...before } = line.before as ShelfFields & {
    mangaId: number;
  };
  const after = line.after as ShelfFields;
  const row = await tx.manga.findFirst({
    where: { id: mangaId, userId: line.targetUserId },
  });
  if (!row) throw new UndoRefused("That series has left their shelf since.");
  if (!sameFields(row, after)) throw changedSince();
  await tx.manga.update({ where: { id: mangaId }, data: before });
});

// the whole series as it was, its owned books with it, for undoing
type Removed = {
  row: Prisma.MangaCreateManyInput;
  books: Prisma.OwnedBookCreateManyInput[];
};

// DELETE /:id/shelf/:mangaId { reason }  takes a series off their shelf.
// All of it is kept in the log, its owned books too, so undoing puts it
// back as it was (its release answers come again as it's used)
peopleRouter.delete(
  "/:id/shelf/:mangaId",
  ownerArea("owner"),
  idParam,
  param("mangaId").isInt({ min: 1, max: 2_147_483_647 }),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const reader = await readerOf(req, res);
    const row = await shelfRow(req, reader.id);
    const books = await prisma.ownedBook.findMany({
      where: { mangaId: row.id },
    });
    const removed: Removed = { row, books };
    await change(
      req,
      res,
      reader.id,
      {
        action: "shelf.remove",
        target: `series:${row.name}`.slice(0, 300),
        before: removed,
      },
      (tx) => tx.manga.delete({ where: { id: row.id } }),
    );
    res.sendStatus(204);
  },
);
registerUndo("shelf.remove", async (tx, line) => {
  const { row, books } = line.before as Removed;
  const user = await tx.user.findUnique({ where: { id: row.userId! } });
  if (!user) throw new UndoRefused("That account has been erased since.");
  if (await tx.manga.findUnique({ where: { id: row.id! } }))
    throw changedSince();
  await tx.manga.create({ data: row });
  if (books.length) await tx.ownedBook.createMany({ data: books });
  // the shelf's history: putting it back isn't a new "added" (the insert
  // trigger just wrote one); its old events are its own again
  // (its old events were unlinked when it went, so any linked now is new)
  await tx.shelfEvent.deleteMany({ where: { mangaId: row.id } });
  await tx.shelfEvent.updateMany({
    where: { userId: row.userId!, mangaId: null, series: row.name },
    data: { mangaId: row.id },
  });
});
