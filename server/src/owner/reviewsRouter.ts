// /api/owner/reviews: every review on the site, for moderators and the
// owner (owner area, Reviews). Find them by words, writer or series, and
// take one down or put it back. Taken down is the status "removed": no page
// shows it (every reader-facing read asks for "shown"), its writer still
// sees their own, and it can be put back from here or undone from the Log.
// Removing for good stays in To review, for reported ones
import { Router, type Request, type Response } from "express";
import { param, query } from "express-validator";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../config/prisma.js";
import { AppError, NotFoundError } from "../errors/AppError.js";
import { rejectInvalid } from "../middlewares/validate.js";
import { exactly } from "../models/exactly.js";
import { ownerArea } from "./ownerAccess.js";
import { changedSince, ownerChange, registerUndo } from "./ownerLog.js";
import { reasonRule } from "./reasonRule.js";
import { roleOf } from "./roles.js";

export const reviewsRouter = Router();

// "shown", "hidden" (reported, waiting in To review) or "removed" (taken
// down here)
const STATUSES = ["all", "shown", "hidden", "removed"] as const;
const PAGE = 50;

const escaped = (words: string) => words.replace(/[\\%_]/g, "\\$&");

// GET /?q=&writer=&series=&status=&before=
//   q: words in the review; writer: a username, exactly; series: its slug,
//   or part of it; before: the last id already shown (newest first)
reviewsRouter.get(
  "/",
  ownerArea("moderator"),
  query("q").optional().isString().trim().isLength({ max: 100 }),
  query("writer").optional().isString().trim().isLength({ max: 40 }),
  query("series").optional().isString().trim().isLength({ max: 80 }),
  query("status").optional().isIn(STATUSES),
  query("before").optional().isInt({ min: 1, max: 2_147_483_647 }).toInt(),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { q, writer, series, status, before } = req.query as {
      q?: string;
      writer?: string;
      series?: string;
      status?: (typeof STATUSES)[number];
      before?: number;
    };
    const where: Prisma.VolumeReviewWhereInput = {
      // (% and _ are letters here: the database would read them as "any")
      ...(q && { body: { contains: escaped(q), mode: "insensitive" } }),
      ...(writer && { user: { username: exactly(writer) } }),
      ...(series && {
        seriesSlug: {
          contains: escaped(series.toLowerCase().replace(/\s+/g, "-")),
          mode: "insensitive",
        },
      }),
      ...(status && status !== "all" && { status }),
      ...(before && { id: { lt: before } }),
    };
    const rows = await prisma.volumeReview.findMany({
      where,
      orderBy: { id: "desc" },
      take: PAGE + 1,
      select: {
        id: true,
        rating: true,
        body: true,
        spoiler: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        seriesSlug: true,
        volume: true,
        isbn13: true,
        user: {
          select: { id: true, username: true, ownerAs: true, role: true },
        },
        _count: { select: { flags: { where: { kind: "report" } } } },
      },
    });
    res.set("Cache-Control", "no-store").json({
      reviews: rows.slice(0, PAGE).map((r) => ({
        id: r.id,
        rating: r.rating,
        body: r.body,
        spoiler: r.spoiler,
        status: r.status,
        written: r.createdAt.toISOString(),
        edited: r.updatedAt > r.createdAt ? r.updatedAt.toISOString() : null,
        series: r.seriesSlug,
        volume: r.volume,
        isbn13: r.isbn13?.trim() ?? null,
        // (on the team: only the owner changes theirs)
        writer: {
          id: r.user.id,
          username: r.user.username,
          team: Boolean(roleOf(r.user)),
        },
        reports: r._count.flags,
      })),
      more: rows.length > PAGE,
    });
  },
);

type Status = { id: number; status: string };

async function setStatus(
  req: Request,
  res: Response,
  action: string,
  to: "shown" | "removed",
) {
  const id = Number(req.params.id);
  const review = await prisma.volumeReview.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      userId: true,
      user: {
        select: { username: true, ownerAs: true, role: true, deletingAt: true },
      },
    },
  });
  if (!review) throw new NotFoundError("That review is gone.");
  if (review.status === to) return void res.sendStatus(204);
  // a moderator looks after readers' reviews: never their own, nor the
  // team's
  if (
    res.locals.owner.role !== "owner" &&
    (review.userId === res.locals.owner.id || roleOf(review.user))
  )
    throw new AppError("Only the owner changes a review by the team.", 403);
  if (to === "shown") {
    // put back is for one taken down here. One hidden by reports is kept
    // or removed in To review (which clears the reports); one hidden
    // because its account is being deleted stays hidden
    if (review.status !== "removed")
      throw new AppError(
        "Reported reviews are kept or removed in To review.",
        409,
      );
    if (review.user.deletingAt)
      throw new AppError("That account is being deleted.", 409);
  }
  const before: Status = { id, status: review.status };
  const after: Status = { id, status: to };
  await ownerChange(
    res.locals.owner,
    {
      action,
      reason: req.body.reason,
      targetUserId: review.userId,
      target: `review:${id}`,
      before,
      after,
    },
    async (tx) => {
      // only from what it was a moment ago: two moderators at once can't
      // both change it
      const done = await tx.volumeReview.updateMany({
        where: { id, status: review.status },
        data: { status: to },
      });
      if (!done.count) throw changedSince();
    },
  );
  res.sendStatus(204);
}

const idParam = param("id").isInt({ min: 1, max: 2_147_483_647 });

// POST /:id/remove { reason }  taken down: no page shows it
reviewsRouter.post(
  "/:id/remove",
  ownerArea("moderator"),
  idParam,
  reasonRule,
  rejectInvalid,
  (req: Request, res: Response) =>
    setStatus(req, res, "review.takedown", "removed"),
);

// POST /:id/show { reason }  put back one taken down (a reported one is
// kept or removed in To review)
reviewsRouter.post(
  "/:id/show",
  ownerArea("moderator"),
  idParam,
  reasonRule,
  rejectInvalid,
  (req: Request, res: Response) =>
    setStatus(req, res, "review.putback", "shown"),
);

// either undone: back to what it was, if nothing has changed it since
async function statusBack(
  tx: Prisma.TransactionClient,
  line: { before: unknown; after: unknown },
) {
  const before = line.before as Status;
  const after = line.after as Status;
  const done = await tx.volumeReview.updateMany({
    where: { id: before.id, status: after.status },
    data: { status: before.status },
  });
  if (!done.count) throw changedSince();
}
registerUndo("review.takedown", statusBack);
registerUndo("review.putback", statusBack);
