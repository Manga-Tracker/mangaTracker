// The owner's changes to one reader's next weekly email (owner area, a
// reader's page): a note of their own at its top, lines taken out, or the
// email skipped. Kept in weekly_edits until the next weekly email goes (or
// would have, and was skipped): digestSender.ts uses them up.
import { prisma } from "../config/prisma.js";
import type { Digest } from "./digestRules.js";

export type WeeklyEdit = {
  note: string | null;
  hidden: string[];
  skip: boolean;
  // which version of the changes this is: only the one read is used up
  updatedAt?: Date;
};

export const NOTE_MOST = 1000;

export const editOf = (userId: number): Promise<WeeklyEdit | null> =>
  prisma.weeklyEdit.findUnique({
    where: { userId },
    select: { note: true, hidden: true, skip: true, updatedAt: true },
  });

// the email as the owner changed it: taken-out lines gone, their note on
// top. A note is news of its own: with one, the email goes even in a week
// with nothing else
export function withEdit(digest: Digest, edit: WeeklyEdit | null): Digest {
  if (!edit) return digest;
  const hidden = new Set(edit.hidden);
  const kept = <T extends { key: string }>(items: T[]) =>
    items.filter((i) => !hidden.has(i.key));
  const note = edit.note?.trim();
  return {
    ...digest,
    out: kept(digest.out),
    soon: kept(digest.soon),
    drops: kept(digest.drops),
    targets: kept(digest.targets ?? []),
    ...(note ? { note } : {}),
  };
}

// the lines the owner took out, as they stand in this week's email: told
// once the email goes without them, so they don't come back next week
export function hiddenOf(digest: Digest, edit: WeeklyEdit | null): Digest {
  const hidden = new Set(edit?.hidden ?? []);
  const out = <T extends { key: string }>(items: T[]) =>
    items.filter((i) => hidden.has(i.key));
  return {
    out: out(digest.out),
    soon: out(digest.soon),
    drops: out(digest.drops),
    targets: out(digest.targets ?? []),
  };
}

// used up: the email it was for went, or was skipped. Only the changes that
// were read: ones the owner saved meanwhile stay for the next
export const useUpEdit = (userId: number, edit?: WeeklyEdit | null) =>
  prisma.weeklyEdit.deleteMany({
    where: {
      userId,
      ...(edit?.updatedAt ? { updatedAt: edit.updatedAt } : {}),
    },
  });
