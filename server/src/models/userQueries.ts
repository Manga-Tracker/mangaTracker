// Accounts and their display preferences.
import {
  NEW_ACCOUNT_MS,
  placeKnown,
  placeLearned,
} from "../digest/emailConsent.js";
import config from "../config/config.js";
import { appleRevoke } from "../auth/appleRevoke.js";
import { isSiteOwner } from "../util/siteOwner.js";
import { exactly } from "./exactly.js";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "../config/prisma.js";
import { Prisma } from "../../generated/prisma/client.js";
import type { ReleaseSettings } from "../util/releases/releaseStatus.js";
import { hashOfResetToken, RESET_LINK_MINUTES } from "../util/resetToken.js";
import { isReservedName } from "../util/reservedNames.js";

// the values each display preference may take; anything else is ignored when
// saving (authController's updatePrefs). The Prefs type is made from it
export const PREF_VALUES = {
  background: ["sfx", "ink", "pages", "panels"],
  theme: ["light", "dark", "system"],
  hideEbooks: ["yes", "no"],
  // box sets holding a volume, listed under its single copies; shown unless "yes"
  hideBoxSets: ["yes", "no"],
  shelfTab: ["all", "ongoing", "finished", "new"],
  shelfSort: [
    "",
    "rating-dsc",
    "ch-dsc",
    "vol-dsc",
    "gaps-dsc",
    "added-dsc",
    "name-asc",
  ],
  shelfView: ["covers", "rows"],
  // "off": this reader's manga are never looked up for new releases
  releaseChecks: ["on", "off"],
  // how they keep their place: each series its own way ("series", the
  // default), every series by chapters or by volumes, or both side by side
  trackBy: ["series", "chapters", "volumes", "both"],
  // where they buy: Canada gets Canadian store links beside the US prices
  country: ["us", "ca"],
  // what "Next for you" names for a series with gaps: the volume after the
  // furthest they own ("after", the default) or their first gap ("gap")
  nextFor: ["after", "gap"],
  // To buy offers to add a series not on the shelf when a book of it is
  // marked On my shelf or Ordered; "off": it only takes the book off
  offerAdd: ["on", "off"],
  // which alerts their phones get (push/pushRules.ts): new and coming
  // volumes, and price drops. Never chosen means on
  alertReleases: ["on", "off"],
  alertPrices: ["on", "off"],
  // shelf-only mode: no prices, deals, store links or price alerts anywhere,
  // for a reader who doesn't shop in the US or Canada. Never chosen means off
  shelfOnly: ["on", "off"],
  // whether they've been asked about shelf-only mode (asked once, by Kenji,
  // when they read from outside the US and Canada: client ShelfOnlyAsk.tsx)
  shelfOnlyAsked: ["yes"],
  // whether they've been told their weekly email is on (told once, by Kenji:
  // client lib/weeklyAsk.ts)
  weeklyTold: ["yes"],
} as const;
export type StringPref = keyof typeof PREF_VALUES;

export type Prefs = {
  [K in StringPref]?: (typeof PREF_VALUES)[K][number];
} & {
  // what the New tab lists; see util/releases/releaseStatus.ts
  releases?: ReleaseSettings;
  // the series at the top of their shared shelf; see util/shelf/shareTop.ts
  shareTop?: string[];
  // their device's time zone ("America/Toronto"), for when alerts and the
  // weekly email reach them (push/readerTime.ts)
  timeZone?: string;
};

// a reader in shelf-only mode: nothing about prices reaches them, by email or
// alert, and their volumes aren't watched for prices
export const isShelfOnly = (prefs: unknown) =>
  ((prefs ?? {}) as Prefs).shelfOnly === "on";

// The account a sign-in names: exactly that username, or else the one
// account whose username differs only in capitals ("ZzEdge" for "zzedge").
// Two such accounts from before sign-ups were checked that way: neither is
// guessed at, only the exact one signs in
async function accountNamed(username: string) {
  const exact = await prisma.user.findUnique({
    where: { username },
    select: { id: true, password: true },
  });
  if (exact) return exact;
  const alike = await prisma.user.findMany({
    where: { username: exactly(username) },
    select: { id: true, password: true },
    take: 2,
  });
  return alike.length === 1 ? alike[0]! : null;
}

// The account a sign-in by email names: the one whose address it is, once
// that address is confirmed. An unconfirmed one may not be theirs at all
const accountWithEmail = (email: string) =>
  prisma.user.findFirst({
    where: { recoveryEmail: email.toLowerCase(), emailConfirmed: true },
    select: { id: true, password: true },
  });

// what they typed to sign in: an email (it has an @, which no username
// can), or else a username
const accountSigningIn = (name: string) =>
  name.includes("@") ? accountWithEmail(name) : accountNamed(name);

// compared against when no account has the name, so a wrong name takes as
// long to answer as a wrong password (the time can't tell them apart either)
// (made the first time it's needed, at the same cost as a real one)
let noSuchAccount: Promise<string> | null = null;
const noSuchAccountHash = () =>
  (noSuchAccount ??= bcrypt.hash(randomBytes(16).toString("hex"), 12));

// the account's id, or null for a wrong name or password: the two answer the
// same, so signing in can't be used to find out which usernames (or emails)
// exist. `username` may be their confirmed email instead
export async function checkCredentials(
  username: string,
  password: string,
): Promise<{ userId: number } | null> {
  const user = await accountSigningIn(username);
  const matches = await bcrypt.compare(
    password,
    user?.password ?? (await noSuchAccountHash()),
  );
  return user && matches ? { userId: user.id } : null;
}

// ---------- signing in with Google (src/auth/googleSignIn.ts) ----------

// the account a Google account signs in to, or null
export const getUserByGoogleId = (googleId: string) =>
  prisma.user.findUnique({ where: { googleId }, select: { id: true } });

// "reader482913": for a Google name that can't make a username
const readerUsername = () =>
  `reader${String(randomBytes(4).readUInt32BE() % 1_000_000).padStart(6, "0")}`;

// a name in only the letters and numbers usernames allow, at most 36 so a
// number fits after it: "Zoë" is zoe
const plainName = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 36);

// whether that can be a username: long enough, and not kept for the site
// (util/reservedNames.ts)
const canBeUsername = (plain: string) =>
  plain.length >= 4 && !isReservedName(plain);

// A Google name as a username: the first name alone ("Sarah Lee" is sarah).
// A first name too short to be one ("Al Green") takes the whole name
// (algreen). Null when neither can be a username (佐藤, "Al")
function usernameFromName(name: string | null) {
  const whole = (name ?? "").trim();
  const first = plainName(whole.split(/\s+/)[0] ?? "");
  if (canBeUsername(first)) return first;
  const all = plainName(whole);
  return canBeUsername(all) ? all : null;
}

// the username a new Google account gets: their first name, or it with a
// number when it's taken (sarah2), in any mix of capitals, as sign-up
// counts them. A name that can't be one: reader482913
async function freeGoogleUsername(name: string | null) {
  const base = usernameFromName(name);
  if (!base) return readerUsername();
  for (let n = 1; n <= 50; n++) {
    const candidate = n === 1 ? base : `${base}${n}`;
    // a number can make a kept name ("owner" + "2"): never given
    if (!canBeUsername(candidate)) continue;
    const alike = await prisma.user.findFirst({
      where: { username: exactly(candidate) },
      select: { id: true },
    });
    if (!alike) return candidate;
  }
  return readerUsername();
}

// A new account for a Google account: no password (they can set one in
// Settings), their Google name as its username, and Google's verified email
// as its email, confirmed already (Google checked it). With an email, the
// weekly email is on from the start (the owner's choice, 2026-11-22): it is
// only ever sent when there's news for their shelf, every one has an
// unsubscribe link, and Settings has the switch. An email another account
// has stays with that account. Signing in twice at once makes one account: the second
// finds the first
export async function addGoogleUser(google: {
  googleId: string;
  name: string | null;
  email: string | null;
}): Promise<number> {
  const { googleId, name } = google;
  let email =
    // (one left unconfirmed too long by another account is let go, as on
    // any sign-up: freeEmailFor)
    google.email && (await freeEmailFor(google.email, null))
      ? google.email
      : null;
  for (let tries = 0; tries < 5; tries++) {
    try {
      const user = await prisma.user.create({
        data: {
          username: await freeGoogleUsername(name),
          password: null,
          googleId,
          recoveryEmail: email,
          emailConfirmed: Boolean(email),
          emailAddedAt: email ? new Date() : null,
          // for the unsubscribe links in the weekly email
          emailCode: email ? newEmailCode() : null,
          // off until their place is known: on then, unless it's somewhere
          // that asks first (digest/emailConsent.ts placeLearned)
          weeklyEmail: false,
        },
        select: { id: true },
      });
      return user.id;
    } catch (e) {
      const taken =
        e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
      if (!taken) throw e;
      // their Google account already has one: that's the one
      const theirs = await getUserByGoogleId(googleId);
      if (theirs) return theirs.id;
      // else the username, or the email, was taken a moment ago: again, with
      // another username and without the email
      email = null;
    }
  }
  throw new Error("No free username for a Google sign-up");
}

export const getUserByAppleId = (appleId: string) =>
  prisma.user.findUnique({ where: { appleId }, select: { id: true } });

// A new account for an Apple account, as for a Google one (addGoogleUser):
// no password, their first name as its username when Apple gave one, and
// Apple's email, confirmed; the weekly email on once their place is known
export async function addAppleUser(apple: {
  appleId: string;
  name: string | null;
  email: string | null;
}): Promise<number> {
  const { appleId, name } = apple;
  let email =
    // (one left unconfirmed too long by another account is let go, as on
    // any sign-up: freeEmailFor)
    apple.email && (await freeEmailFor(apple.email, null)) ? apple.email : null;
  for (let tries = 0; tries < 5; tries++) {
    try {
      const user = await prisma.user.create({
        data: {
          username: await freeGoogleUsername(name),
          password: null,
          appleId,
          recoveryEmail: email,
          emailConfirmed: Boolean(email),
          emailAddedAt: email ? new Date() : null,
          emailCode: email ? newEmailCode() : null,
          // off until their place is known (as a Google account's)
          weeklyEmail: false,
        },
        select: { id: true },
      });
      return user.id;
    } catch (e) {
      const taken =
        e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
      if (!taken) throw e;
      const theirs = await getUserByAppleId(appleId);
      if (theirs) return theirs.id;
      email = null;
    }
  }
  throw new Error("No free username for an Apple sign-up");
}

// A signed-in account starts signing in with Google too. False when that
// Google account already signs in to another account
export async function linkGoogle(id: number, googleId: string) {
  const owner = await getUserByGoogleId(googleId);
  if (owner) return owner.id === id;
  await prisma.user.update({ where: { id }, data: { googleId } });
  return true;
}

// An account made with Google sets its first password, so the username works
// to sign in too. False when it has one already: changing a password goes
// through the reset email, as it always has
export async function setFirstPassword(id: number, password: string) {
  const hashed = await bcrypt.hash(password, 12);
  const { count } = await prisma.user.updateMany({
    where: { id, password: null },
    data: { password: hashed },
  });
  return count > 0;
}

// whether a username is taken: by one the same, or the same but for
// capitals (signing in with either finds one account). `exceptId`: whose own
// doesn't count, when they're changing it ("sarah" to "Sarah")
export const usernameTaken = async (username: string, exceptId?: number) =>
  Boolean(
    await prisma.user.findFirst({
      where: { username: exactly(username), id: { not: exceptId } },
      select: { id: true },
    }),
  );

// the new account's id, or null when the username is already taken
export async function addUser(
  username: string,
  password: string,
  // optional: where a password reset link is sent
  recoveryEmail?: string,
): Promise<number | null> {
  // a name that differs only in capitals from one taken is taken too, so
  // signing in with either case finds one account
  if (await usernameTaken(username)) return null;
  const hashed = await bcrypt.hash(password, 12);
  try {
    const user = await prisma.user.create({
      data: {
        username,
        password: hashed,
        recoveryEmail: recoveryEmail ?? null,
        emailAddedAt: recoveryEmail ? new Date() : null,
        // the code in its confirm link (authController signup mails it)
        emailCode: recoveryEmail ? newEmailCode() : null,
        // signing up with an address: the weekly email is on, waiting for
        // the press on its confirm link
        weeklyEmail: Boolean(recoveryEmail),
      },
      select: { id: true },
    });
    return user.id;
  } catch (e) {
    // P2002 = unique constraint: someone already has that username
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === "P2002"
    ) {
      return null;
    }
    throw e;
  }
}

export async function getPrefs(userId: number): Promise<Prefs> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { prefs: true },
  });
  return (user?.prefs ?? {}) as Prefs;
}

// merges the given keys into what's stored, leaving the rest alone. Done in
// SQL (jsonb ||) so two tabs saving different keys can't overwrite each other
export async function updatePrefs(
  userId: number,
  patch: Prefs,
): Promise<Prefs> {
  // what was there before, when the place may be learned now (a first time
  // zone, or Canada): a new Google or Apple account there is asked before
  // any weekly email (digest/emailConsent.ts)
  const learnsPlace = patch.timeZone !== undefined || patch.country === "ca";
  const before = learnsPlace
    ? (((
        await prisma.user.findUnique({
          where: { id: userId },
          select: { prefs: true },
        })
      )?.prefs as Prefs | null) ?? {})
    : {};
  const rows = await prisma.$queryRaw<{ prefs: Prefs }[]>`
    UPDATE users SET prefs = prefs || ${JSON.stringify(patch)}::jsonb
    WHERE id = ${userId}
    RETURNING prefs
  `;
  if (learnsPlace) {
    const on = await placeLearned(userId, before, patch).catch((e: unknown) => {
      console.error(`email consent for user ${userId}:`, String(e));
      return false;
    });
    // their weekly email just went on: the welcome now, if they joined
    // over half an hour ago (loaded here, as the mail code itself reads accounts from this file)
    if (on)
      void import("../digest/lifeEmails.js")
        .then((m) => m.welcomeNow(userId))
        .catch((e: unknown) =>
          console.error(`welcome for user ${userId}:`, String(e)),
        );
  }
  return rows[0]?.prefs ?? {};
}

const ACCOUNT_FIELDS = {
  username: true,
  avatar: true,
  recoveryEmail: true,
  shareEnabled: true,
  shareNotes: true,
  shareRatings: true,
  shareProgress: true,
  shareCode: true,
  // the weekly email: asked for, and whether the address was confirmed
  weeklyEmail: true,
  emailConfirmed: true,
} as const;

// how they sign in, said as yes or no: never the password's hash, never the
// Google ID itself
const SIGN_IN_FIELDS = {
  password: true,
  googleId: true,
  appleId: true,
  ownerAs: true,
  role: true,
  // to say whether the weekly email waits for their place (below)
  prefs: true,
  createdAt: true,
} as const;
const withSignIn = <T extends { username: string; weeklyEmail: boolean }>({
  password,
  googleId,
  appleId,
  ownerAs,
  role,
  prefs,
  createdAt,
  ...account
}: T & {
  password: string | null;
  googleId: string | null;
  appleId: string | null;
  ownerAs: string | null;
  role?: string | null;
  prefs: unknown;
  createdAt: Date;
}) => ({
  ...account,
  // a new Google or Apple account whose place isn't known yet: its weekly
  // email is off only until it is (digest/emailConsent.ts), so the site
  // doesn't ask about it meanwhile (client lib/weeklyAsk.ts)
  ...(waitsForPlace({ password, googleId, appleId, prefs, createdAt }) &&
    !account.weeklyEmail && { weeklyWaitsForPlace: true }),
  // someone the owner gave a role in the owner area (owner/roles.ts): the
  // menu shows them the way in too
  ...(role && { ownerRole: role }),
  // the owner has an area of their own (client pages/Owner): the menu shows
  // the way to it. Left out for everyone else
  ...(isSiteOwner({ username: account.username, ownerAs }) && {
    isSiteOwner: true,
  }),
  hasPassword: password != null,
  google: googleId != null,
  // signed up with Apple: the site asks them about the weekly email too
  apple: appleId != null,
});

function waitsForPlace(user: {
  password: string | null;
  googleId: string | null;
  appleId: string | null;
  prefs: unknown;
  createdAt: Date;
}) {
  const zone = ((user.prefs ?? {}) as Prefs).timeZone;
  return (
    user.password === null &&
    (user.googleId !== null || user.appleId !== null) &&
    !placeKnown(zone) &&
    Date.now() - user.createdAt.getTime() < NEW_ACCOUNT_MS
  );
}

export async function getAccount(id: number) {
  const user = await prisma.user.findUnique({
    where: { id },
    select: { ...ACCOUNT_FIELDS, ...SIGN_IN_FIELDS },
  });
  return user && withSignIn(user);
}

export type AccountPatch = Partial<{
  username: string;
  avatar: string | null;
  recoveryEmail: string | null;
  shareEnabled: boolean;
  shareNotes: boolean;
  shareRatings: boolean;
  shareProgress: boolean;
}>;

// a new code for an account's confirm and unsubscribe links
const newEmailCode = () => randomBytes(24).toString("base64url");

// the first time sharing goes on, it gets its link
export async function updateAccount(id: number, patch: AccountPatch) {
  const data: AccountPatch & {
    ownerAs?: string;
    shareCode?: string;
    emailConfirmed?: boolean;
    emailCode?: string | null;
    emailAddedAt?: Date | null;
    weeklyEmail?: boolean;
    reset_token?: null;
    reset_token_expiry?: null;
  } = { ...patch };
  const current = await prisma.user.findUnique({
    where: { id },
    select: {
      shareCode: true,
      recoveryEmail: true,
      username: true,
      ownerAs: true,
    },
  });
  // the site's owner stays the owner under a new name
  if (patch.username && current && isSiteOwner(current))
    data.ownerAs = config.ADMIN_USERNAME;
  if (patch.shareEnabled && !current?.shareCode)
    data.shareCode = randomBytes(9).toString("base64url");
  // A different address hasn't been confirmed, and the old one's links stop
  // working. With no address at all there's nowhere to send the weekly email
  const emailChanged =
    patch.recoveryEmail !== undefined &&
    patch.recoveryEmail !== (current?.recoveryEmail ?? null);
  if (emailChanged) {
    // a reset link mailed to the old address stops working
    data.reset_token = null;
    data.reset_token_expiry = null;
    data.emailConfirmed = false;
    data.emailCode = patch.recoveryEmail ? newEmailCode() : null;
    data.emailAddedAt = patch.recoveryEmail ? new Date() : null;
    if (!patch.recoveryEmail) data.weeklyEmail = false;
    // their first address: the weekly email is on, waiting for the press on
    // its confirm link (nothing weekly goes out before). A changed address
    // keeps what they chose
    else if (!current?.recoveryEmail) data.weeklyEmail = true;
  }
  return withSignIn(
    await prisma.user.update({
      where: { id },
      data,
      select: { ...ACCOUNT_FIELDS, ...SIGN_IN_FIELDS },
    }),
  );
}

// ---------- the weekly email (src/digest/) ----------

// Switches it on or off. On, the account has a code for its links. What the
// caller needs to mail a confirm link comes back; null for no such account
export async function setWeeklyEmail(id: number, on: boolean) {
  const user = await prisma.user.findUnique({
    where: { id },
    select: { emailCode: true },
  });
  if (!user) return null;
  await choseWeekly(id);
  return prisma.user.update({
    where: { id },
    data: {
      weeklyEmail: on,
      ...(on && !user.emailCode ? { emailCode: newEmailCode() } : {}),
    },
    select: {
      username: true,
      recoveryEmail: true,
      emailCode: true,
      emailConfirmed: true,
      weeklyEmail: true,
    },
  });
}

// What mailing a confirm link needs; null for no such account
export const confirmLinkFor = (id: number) =>
  prisma.user.findUnique({
    where: { id },
    select: {
      username: true,
      recoveryEmail: true,
      emailCode: true,
      emailConfirmed: true,
      weeklyEmail: true,
    },
  });

// the link in a confirm email was pressed: whether their weekly email is on
// now. Null for a code nobody has (an old link, after the address changed)
// `weekly`: what they chose about it on the link's page, which holds over
// what it was. Undefined: not asked, and it stays as it is
export async function confirmEmailByCode(code: string, weekly?: boolean) {
  const { count } = await prisma.user.updateMany({
    where: { emailCode: code, recoveryEmail: { not: null } },
    data: { emailConfirmed: true, weeklyEmail: weekly },
  });
  if (!count) return null;
  const user = await prisma.user.findUnique({
    where: { emailCode: code },
    select: { id: true, weeklyEmail: true },
  });
  if (user && weekly !== undefined) await choseWeekly(user.id);
  return { weekly: Boolean(user?.weeklyEmail) };
}

// the unsubscribe link in a weekly email: no sign-in needed. False for a
// code nobody has
export async function unsubscribeByCode(code: string) {
  const { count } = await prisma.user.updateMany({
    where: { emailCode: code },
    data: { weeklyEmail: false },
  });
  const user =
    count > 0
      ? await prisma.user.findUnique({
          where: { emailCode: code },
          select: { id: true },
        })
      : null;
  if (user) await choseWeekly(user.id);
  return count > 0;
}

// The reader switched the weekly email themselves (on or off, in Settings,
// the site's question, or an unsubscribe link): noted, so it's never
// switched for them again when their place becomes known
// (digest/emailConsent.ts placeLearned)
export const CHOSE_WEEKLY = "chose:weekly";
async function choseWeekly(userId: number) {
  await prisma.digestItem.upsert({
    where: { userId_item: { userId, item: CHOSE_WEEKLY } },
    create: { userId, item: CHOSE_WEEKLY, sentAt: new Date() },
    update: { sentAt: new Date() },
  });
}

// false when what they typed doesn't prove it's them: their password, or for
// an account with none (made with Google) their username. Their manga go with
// them, and so does every session they're signed in on, so no other device
// is left pointing at nothing
export async function deleteAccount(
  id: number,
  proof: { password?: string; username?: string },
) {
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      password: true,
      username: true,
      appleRefreshToken: true,
      appleClientId: true,
    },
  });
  if (!user) return false;
  const proven = user.password
    ? await bcrypt.compare(proof.password ?? "", user.password)
    : proof.username?.toLowerCase() === user.username.toLowerCase();
  if (!proven) return false;
  await prisma.user.delete({ where: { id } });
  await prisma.$executeRaw`DELETE FROM session WHERE (sess->>'userId')::int = ${id}`;
  // signed in with Apple: its token handed back, as Apple asks (after the
  // account is gone; nothing waits on Apple, and a failure is only logged)
  if (user.appleRefreshToken && user.appleClientId)
    void appleRevoke
      .revoke(user.appleRefreshToken, user.appleClientId)
      .catch(() => {});
  return true;
}

// Apple's refresh token for this account's Sign in with Apple, kept to
// revoke when it's deleted (auth/appleRevoke.ts)
export async function setAppleToken(
  id: number,
  token: string,
  clientId: string,
) {
  await prisma.user.updateMany({
    where: { id },
    data: { appleRefreshToken: token, appleClientId: clientId },
  });
}

// whether this is the account's password (false for one with none)
export async function passwordMatches(id: number, password: string) {
  const user = await prisma.user.findUnique({
    where: { id },
    select: { password: true },
  });
  return Boolean(user?.password) && bcrypt.compare(password, user!.password!);
}

// the account with this recovery email, or null. Emails are saved in
// lowercase (util/email/emailField.ts), so the one asked for is too
export const getUserByEmail = (email: string) =>
  prisma.user.findUnique({
    where: { recoveryEmail: email.toLowerCase() },
    select: { id: true, username: true },
  });

// the same, only when that address is confirmed: a password reset link
// goes only to an address shown to be theirs
export const getConfirmedUserByEmail = (email: string) =>
  prisma.user.findFirst({
    where: { recoveryEmail: email.toLowerCase(), emailConfirmed: true },
    select: { id: true, username: true },
  });

// how long an unconfirmed address is kept for its account: after that,
// another account may take it
export const UNCONFIRMED_EMAIL_HOURS = 48;

// Whether this account (null: one being signed up) may save the address.
// One another account holds stays theirs while it's confirmed, or added in
// the last 48 hours. Left unconfirmed longer, it's likely a typo or someone
// else's address: it's taken off that account, so it never blocks the real
// owner for good
export async function freeEmailFor(email: string, userId: number | null) {
  const address = email.toLowerCase();
  const holder = await prisma.user.findUnique({
    where: { recoveryEmail: address },
    select: { id: true, emailConfirmed: true, emailAddedAt: true },
  });
  if (!holder || holder.id === userId) return true;
  if (holder.emailConfirmed) return false;
  const waitEnds =
    (holder.emailAddedAt?.getTime() ?? 0) +
    UNCONFIRMED_EMAIL_HOURS * 60 * 60_000;
  if (Date.now() < waitEnds) return false;
  // still unconfirmed as it's taken off, in case the link was pressed just now
  const { count } = await prisma.user.updateMany({
    where: { id: holder.id, recoveryEmail: address, emailConfirmed: false },
    data: {
      recoveryEmail: null,
      emailCode: null,
      emailConfirmed: false,
      weeklyEmail: false,
      emailAddedAt: null,
    },
  });
  return count > 0;
}

// saves a reset link's token on the account, as its hash (util/resetToken.ts)
export async function fillToken(token: string, userId: number) {
  const token_ttl = Date.now() + RESET_LINK_MINUTES * 60 * 1000;
  await prisma.user.update({
    where: { id: userId },
    data: {
      reset_token: hashOfResetToken(token),
      reset_token_expiry: token_ttl,
    },
  });
}

// the account a reset link's token was made for, or null
export async function getUserWithToken(token: string) {
  const user = await prisma.user.findUnique({
    where: { reset_token: hashOfResetToken(token) },
  });
  return user;
}

// a shared list, or null if there isn't one at that link
export const getSharedShelf = (shareCode: string) =>
  prisma.user.findFirst({
    where: { shareCode, shareEnabled: true },
    select: {
      id: true,
      username: true,
      avatar: true,
      shareNotes: true,
      shareRatings: true,
      shareProgress: true,
      prefs: true,
      manga: {
        orderBy: { name: "asc" },
        select: {
          name: true,
          image: true,
          genre: true,
          status: true,
          planned: true,
          lightNovel: true,
          bookmark: true,
          byVolume: true,
          readVolume: true,
          rating: true,
          description: true,
          volumesOwned: true,
          ownedList: true,
          // (not shared: only to leave another edition's numbers out of
          // the "next volume")
          edition: true,
        },
      },
    },
  });

export const updatePassword = async (
  userId: number,
  newHashedPassword: string,
) => {
  try {
    await prisma.user.update({
      where: { id: userId },
      data: {
        password: newHashedPassword,
        reset_token: null,
        reset_token_expiry: null,
      },
    });
    // whoever was signed in with the old password is signed out
    await prisma.$executeRaw`DELETE FROM session WHERE (sess->>'userId')::int = ${userId}`;
    return true;
  } catch (e) {
    console.error(e);
    return false;
  }
};

export default {
  checkCredentials,
  passwordMatches,
  addUser,
  getPrefs,
  updatePrefs,
  getAccount,
  updateAccount,
  setWeeklyEmail,
  confirmEmailByCode,
  unsubscribeByCode,
  deleteAccount,
  setAppleToken,
  getUserByGoogleId,
  addGoogleUser,
  getUserByAppleId,
  addAppleUser,
  linkGoogle,
  setFirstPassword,
  getSharedShelf,
  getUserByEmail,
  getConfirmedUserByEmail,
  freeEmailFor,
  usernameTaken,
  confirmLinkFor,
  fillToken,
  updatePassword,
};
