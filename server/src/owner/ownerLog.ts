// The owner area's log: every change made from it, with who, why, and what
// was there before and after. A change and its line are written together
// (ownerChange), so nothing is changed without a line, nor a line kept for
// a change that failed. Lines are never deleted; an undone one is marked.
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../config/prisma.js";

// `wrote`: set once a change's line is written, so the answer can say which
// line it was and whether it can be undone (ownerRouter.ts sends it as the
// X-Owner-Line header, for the page's "Done · Undo" note)
export type Actor = {
  id: number;
  name: string;
  wrote?: { id: bigint; undoable: boolean };
};
type Tx = Prisma.TransactionClient;

export type Change = {
  // what was done, as a short name: "review.remove", "user.role"
  action: string;
  reason: string;
  targetUserId?: number | null;
  // what it was done to, when not a reader: "series:frieren"
  target?: string | null;
  before?: unknown;
  after?: unknown;
};

const json = (value: unknown) =>
  value === undefined || value === null
    ? Prisma.DbNull
    : (JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue);

export const MIN_REASON = 3;
export const MAX_REASON = 500;

// runs `change` and writes its line, both or neither. `change` may fill in
// the line's before and after from what it found
export async function ownerChange<T>(
  actor: Actor,
  line: Change,
  change: (tx: Tx, line: Change) => Promise<T>,
): Promise<T> {
  const reason = line.reason.trim();
  if (reason.length < MIN_REASON)
    throw new Error("A change needs a reason of a few words");
  return prisma.$transaction(async (tx) => {
    const result = await change(tx, line);
    const written = await tx.ownerAction.create({
      data: {
        actorId: actor.id,
        actorName: actor.name,
        action: line.action,
        targetUserId: line.targetUserId ?? null,
        target: line.target ?? null,
        reason: reason.slice(0, MAX_REASON),
        before: json(line.before),
        after: json(line.after),
      },
      select: { id: true },
    });
    actor.wrote = { id: written.id, undoable: canUndo(line.action) };
    return result;
  });
}

// A way to undo one kind of change, from its line's before and after.
// Registered by the part that makes that change; a kind with none can't be
// undone from the log. It runs in the undo's transaction, and refuses
// (changedSince) when what it would put back has been changed again, so an
// old line never overwrites a newer change. It may give back what to do
// once the transaction has committed (a setting laid over config)
type Undo = (
  tx: Tx,
  line: {
    before: unknown;
    after: unknown;
    targetUserId: number | null;
    target: string | null;
  },
) => Promise<void | (() => void)>;
const undoers = new Map<string, Undo>();
export const canUndo = (action: string) => undoers.has(action);
export function registerUndo(action: string, undo: Undo) {
  undoers.set(action, undo);
}

export class UndoRefused extends Error {}

export const changedSince = () =>
  new UndoRefused(
    "That's been changed again since. Change it directly instead.",
  );

// undoes a line's change and marks it undone, writing the undoing as a line
// of its own. Refused for a kind that can't be undone, or one already undone
export async function undoChange(actor: Actor, id: bigint, reason: string) {
  const found = await prisma.ownerAction.findUnique({ where: { id } });
  if (!found) throw new UndoRefused("That change isn't in the log");
  if (found.undoneAt) throw new UndoRefused("That change was already undone");
  const undo = undoers.get(found.action);
  if (!undo) throw new UndoRefused("That kind of change can't be undone here");
  // an erased account's lines keep no copy of what was there
  if (found.before === null && found.after === null)
    throw new UndoRefused("That account has been erased: nothing to put back.");
  const afterwards: { run: void | (() => void) } = { run: undefined };
  await ownerChange(
    actor,
    {
      action: `${found.action}.undo`,
      reason,
      targetUserId: found.targetUserId,
      target: found.target,
      before: found.after,
      after: found.before,
    },
    async (tx) => {
      // marked first, and only if no one else undid it meanwhile
      const marked = await tx.ownerAction.updateMany({
        where: { id, undoneAt: null },
        data: { undoneAt: new Date(), undoneBy: actor.name },
      });
      if (!marked.count)
        throw new UndoRefused("That change was already undone");
      afterwards.run = await undo(tx, found);
    },
  );
  afterwards.run?.();
}

export type LogLine = {
  id: string;
  at: string;
  actor: string;
  action: string;
  targetUserId: number | null;
  targetName: string | null;
  target: string | null;
  reason: string;
  before: unknown;
  after: unknown;
  undoneAt: string | null;
  undoneBy: string | null;
  canUndo: boolean;
};

// newest first, 50 at a time: `before` is the last id of the page before.
// `userId`: only that reader's; `q`: words in its action, target or reason
export async function readLog({
  before,
  userId,
  q,
  take = 50,
}: {
  before?: bigint;
  userId?: number;
  q?: string;
  take?: number;
}): Promise<{ lines: LogLine[]; more: boolean }> {
  const words = q?.trim();
  const rows = await prisma.ownerAction.findMany({
    where: {
      ...(before !== undefined && { id: { lt: before } }),
      ...(userId !== undefined && { targetUserId: userId }),
      ...(words && {
        OR: [
          { action: { contains: words, mode: "insensitive" } },
          { target: { contains: words, mode: "insensitive" } },
          { reason: { contains: words, mode: "insensitive" } },
          { actorName: { contains: words, mode: "insensitive" } },
        ],
      }),
    },
    orderBy: { id: "desc" },
    take: take + 1,
  });
  const page = rows.slice(0, take);
  const ids = [
    ...new Set(page.map((r) => r.targetUserId).filter((id) => id !== null)),
  ];
  const names = new Map(
    (
      await prisma.user.findMany({
        where: { id: { in: ids } },
        select: { id: true, username: true },
      })
    ).map((u) => [u.id, u.username]),
  );
  return {
    more: rows.length > take,
    lines: page.map((r) => ({
      id: r.id.toString(),
      at: r.at.toISOString(),
      actor: r.actorName,
      action: r.action,
      targetUserId: r.targetUserId,
      targetName:
        r.targetUserId === null ? null : (names.get(r.targetUserId) ?? null),
      target: r.target,
      reason: r.reason,
      before: r.before,
      after: r.after,
      undoneAt: r.undoneAt?.toISOString() ?? null,
      undoneBy: r.undoneBy,
      canUndo:
        !r.undoneAt &&
        undoers.has(r.action) &&
        !(r.before === null && r.after === null),
    })),
  };
}
