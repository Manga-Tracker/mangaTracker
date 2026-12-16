// Whether an account may sign in: not while the owner has it suspended, nor
// once it's being deleted (owner/peopleActions.ts). Asked by every way of
// signing in (authController startSession); their sessions were already
// ended when it happened
import { prisma } from "../config/prisma.js";

const dateText = (d: Date) =>
  d.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "America/Los_Angeles",
  });

// what they're told, or null to let them in
export async function signInRefusal(userId: number, now = new Date()) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { suspendedUntil: true, suspendedReason: true, deletingAt: true },
  });
  if (!user) return null;
  if (user.deletingAt)
    return "This account has been closed. If that's a mistake, write to us within 30 days from the About page.";
  if (user.suspendedUntil && user.suspendedUntil > now)
    return `This account is suspended until ${dateText(user.suspendedUntil)}.${
      user.suspendedReason ? ` ${user.suspendedReason}` : ""
    } If you think it's a mistake, write to us from the About page.`;
  return null;
}
