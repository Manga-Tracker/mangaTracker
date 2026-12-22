// Whether a reader has the phone app, for the emails that offer it: one who
// has it isn't asked to download it again. Seen opening it signed in lately
// (stats/visits.ts noteVisit; not in two months, they may have removed it,
// and are offered it again), or a phone of theirs gets the app's alerts (an
// Expo token: push/expoPush.ts, dropped once the app is removed).
// Someone who has it but never allowed alerts, and hasn't opened it since,
// is still offered it: the email can't know
import { isExpoToken } from "../push/expoPush.js";

export type AppSigns = {
  appSeenAt: Date | null;
  pushSubscriptions: { endpoint: string }[];
};

// what to read of a user for it
export const APP_SIGNS = {
  appSeenAt: true,
  pushSubscriptions: { select: { endpoint: true } },
} as const;

const SEEN_LATELY_MS = 60 * 24 * 60 * 60_000;

export const hasApp = (user: AppSigns, now = new Date()) =>
  (user.appSeenAt !== null &&
    now.getTime() - user.appSeenAt.getTime() < SEEN_LATELY_MS) ||
  user.pushSubscriptions.some((s) => isExpoToken(s.endpoint));
