// Asking a Google or Apple reader if they'd like the weekly email, when theirs is
// off: one somewhere that asks first (Europe, Canada, Japan, South Korea,
// Australia: a new Google or Apple
// account's goes on by itself elsewhere, once its place is known: server
// digest/emailConsent.ts), one made before that, or one that switched it
// off. Not while a new account's place isn't known yet (weeklyWaitsForPlace).
// A tap on "Yes, send it" turns it on.
//
// Decided by the account, not by the moment it was made, so every device
// they use asks: a Google reader with an email and the weekly email off.
// Each device asks once: answered or closed, it's marked here and not asked
// again (left alone, it asks another visit). Settings always has the switch
import type { Account } from "./account";

const KEY = "weeklyEmailAsked";

export const askedOnThisDevice = () => {
  try {
    return localStorage.getItem(KEY) === "yes";
  } catch {
    // storage blocked: not asked, so the question never repeats on a loop
    return true;
  }
};

// answered or closed on this device
export function markAsked() {
  try {
    localStorage.setItem(KEY, "yes");
  } catch {
    // nothing to keep it in; Settings has the switch
  }
}

// the account a question is for: signed in with Google, its email saved and
// confirmed (Google checked it), the weekly email not on
export const weeklyAskFits = (account: Account | null) =>
  Boolean(
    (account?.google || account?.apple) &&
    account.recoveryEmail &&
    account.emailConfirmed &&
    !account.weeklyEmail &&
    !account.weeklyWaitsForPlace,
  );

// worth asking on this device now
export const weeklyAskDue = (account: Account | null, asked: boolean) =>
  !asked && weeklyAskFits(account);

// Telling, not asking: a reader who signed up with Google or Apple has the
// weekly email on from the start (outside the places that ask first, where it's
// asked first: server digest/emailConsent.ts). Said once, with a way to turn
// it off there and then, and kept on the account (prefs weeklyTold), so their
// other browsers and phones don't say it again. Seen is told: it never
// repeats for being left alone. Nor is it said to one who switched it on
// themselves. Kept by lib/weeklyTold.ts
export const TOLD_KEY = "weeklyEmailTold";
export const toldOnThisDevice = () => {
  try {
    return localStorage.getItem(TOLD_KEY) === "yes";
  } catch {
    return true;
  }
};
export const keepToldHere = () => {
  try {
    localStorage.setItem(TOLD_KEY, "yes");
  } catch {
    // nothing to keep it in; the account has it
  }
};
// signing out: the mark was that reader's, not the next one's
export const forgetTold = () => {
  try {
    localStorage.removeItem(TOLD_KEY);
  } catch {
    // nothing was kept
  }
};
export const weeklyTellDue = (account: Account | null, told: boolean) =>
  !told &&
  Boolean(
    (account?.google || account?.apple) &&
    account.recoveryEmail &&
    account.emailConfirmed &&
    account.weeklyEmail,
  );
