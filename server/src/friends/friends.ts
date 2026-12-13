// Friends: following another reader's shared shelf. Sharing it is the
// owner's yes, so there are no requests; a followed shelf whose sharing is
// off since simply isn't listed (and comes back if it's switched on again).
//
//   POST   /api/share/:code/follow   follow it (signed in, not your own)
//   DELETE /api/share/:code/follow   stop
//   GET    /api/friends?from=&q=     the shelves you follow, still shared,
//                                     30 at a time
//   GET    /api/friends/find?name=   a shared shelf by its reader's exact name
import { exactly } from "../models/exactly.js";
import { readerName } from "../util/shelf/readerNames.js";
import { Router, type Request, type Response } from "express";
import { param, query, matchedData } from "express-validator";
import { prisma } from "../config/prisma.js";
import { requireSignIn } from "../middlewares/auth.js";
import { rateLimit } from "../middlewares/rateLimit.js";
import { rejectInvalid } from "../middlewares/validate.js";
import { sendError } from "../middlewares/errorHandler.js";
import { ownedSet } from "../collector/shelfMath.js";
import { eitherBlocked } from "../blocks/blocks.js";

const codeParam = [param("code").matches(/^[\w-]{4,16}$/), rejectInvalid];

// the shared shelf's owner, by its link's code; null when it isn't shared
const ownerOf = (shareCode: string) =>
  prisma.user.findFirst({
    where: { shareCode, shareEnabled: true },
    select: { id: true },
  });

// whether the viewer follows the shelf with this owner (the shared page asks)
export const follows = async (
  followerId: number | undefined,
  ownerId: number,
) =>
  followerId != null &&
  Boolean(
    await prisma.shelfFollow.findUnique({
      where: { followerId_ownerId: { followerId, ownerId } },
    }),
  );

const follow = [
  ...codeParam,
  async (req: Request, res: Response) => {
    const owner = await ownerOf(matchedData(req).code);
    if (!owner) return sendError(res, 404, "This shelf isn't shared.");
    const followerId = req.session.userId!;
    if (owner.id === followerId)
      return sendError(res, 400, "That's your own shelf.");
    // either has blocked the other: as if it weren't shared
    if (await eitherBlocked(followerId, owner.id))
      return sendError(res, 404, "This shelf isn't shared.");
    await prisma.shelfFollow.upsert({
      where: { followerId_ownerId: { followerId, ownerId: owner.id } },
      create: { followerId, ownerId: owner.id },
      update: {},
    });
    res.json({ following: true });
  },
];

const unfollow = [
  ...codeParam,
  async (req: Request, res: Response) => {
    // by the code: one switched off since is unfollowed all the same
    await prisma.shelfFollow.deleteMany({
      where: {
        followerId: req.session.userId!,
        owner: { shareCode: matchedData(req).code },
      },
    });
    res.json({ following: false });
  },
];

// the shelves you follow, a page at a time: 30, newest followed first.
// ?q= keeps the ones whose name has it in (any capitals); ?from= is where
// the page starts. total: how many there are in all (for "Show more").
// Only the page's shelves have their volumes counted, so following 200
// costs no more than following 30
export const FRIENDS_PAGE = 30;
const listQuery = [
  query("from").optional().isInt({ min: 0, max: 100_000 }).toInt(),
  query("q").optional().isString().trim().isLength({ max: 60 }),
  rejectInvalid,
];
const list = async (req: Request, res: Response) => {
  const { from = 0, q = "" } = matchedData(req) as {
    from?: number;
    q?: string;
  };
  const rows = await prisma.shelfFollow.findMany({
    // (a block ends the following between them, so a blocked reader's shelf
    // is never here)
    where: {
      followerId: req.session.userId!,
      owner: { shareEnabled: true, shareCode: { not: null } },
    },
    // (and by who, for ones followed at the same moment: always the same
    // order, so no page skips or repeats anyone)
    orderBy: [{ createdAt: "desc" }, { ownerId: "desc" }],
    select: {
      owner: {
        select: {
          id: true,
          displayName: true,
          avatar: true,
          shareCode: true,
          mangaCount: true,
        },
      },
    },
  });
  // the name their shelf goes by: their own, or the one every reader
  // without one is given (readerNames.ts), never a different stand-in
  const typed = q.toLowerCase();
  const named = rows
    .map(({ owner }) => ({ ...owner, name: readerName(owner) }))
    .filter((owner) => !typed || owner.name.toLowerCase().includes(typed));
  const page = named.slice(from, from + FRIENDS_PAGE);
  const shelves = await prisma.manga.findMany({
    where: { userId: { in: page.map((owner) => owner.id) } },
    select: { userId: true, volumesOwned: true, ownedList: true },
  });
  const volumesOf = (id: number) =>
    shelves
      .filter((m) => m.userId === id)
      .reduce((n, m) => n + ownedSet(m).size, 0);
  res.json({
    friends: page.map((owner) => ({
      code: owner.shareCode!,
      name: owner.name,
      avatar: owner.avatar,
      series: owner.mangaCount,
      volumes: volumesOf(owner.id),
    })),
    total: named.length,
  });
};

// what finding a reader shows of them: as Friends lists them
const FOUND_FIELDS = {
  id: true,
  displayName: true,
  avatar: true,
  shareEnabled: true,
  shareCode: true,
  mangaCount: true,
} as const;

// The reader a name is: the one who chose it, in any capitals. Only a
// chosen name: a stand-in name (readerNames.ts) comes from the account's
// number, so anyone could work through them all and list every shared
// shelf; a reader is found by name once they've picked their own
const readerCalled = (name: string) =>
  prisma.user.findFirst({
    where: { displayName: exactly(name) },
    select: FOUND_FIELDS,
  });

// Adding a friend by name: only a reader whose shelf is shared, never the
// asker, and none with a block between them. Every other case answers the
// same "no one", so it says nothing about who exists
const find = [
  query("name").isString().trim().isLength({ min: 1, max: 60 }),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const askerId = req.session.userId!;
    const reader = await readerCalled(matchedData(req).name);
    const shown =
      reader &&
      reader.shareEnabled &&
      reader.shareCode &&
      reader.id !== askerId &&
      !(await eitherBlocked(askerId, reader.id));
    if (!shown) return sendError(res, 404, "No one found with that name.");
    res.json({
      code: reader.shareCode,
      name: readerName(reader),
      avatar: reader.avatar,
      series: reader.mangaCount,
    });
  },
];

const perMinute = (max: number) => rateLimit({ max, windowMs: 60_000 });

// names tried by one account a minute: enough to fix a typo or two, not to
// go through every name there is
const findsPerAccount = rateLimit({
  max: 30,
  windowMs: 60_000,
  keyOf: (req) => `account:${req.session.userId}`,
});

export const followRoutes = Router();
followRoutes.post("/:code/follow", requireSignIn, perMinute(30), ...follow);
followRoutes.delete("/:code/follow", requireSignIn, perMinute(30), ...unfollow);

export const friendsRouter = Router();
friendsRouter.get("/", requireSignIn, perMinute(60), ...listQuery, list);
friendsRouter.get("/find", requireSignIn, findsPerAccount, ...find);
