// Sign in, sign up, sign out, "am I signed in?" and display preferences.
// Sessions live in Postgres (connect-pg-simple); the cookie only holds its id.
import { appleRevoke } from "../auth/appleRevoke.js";
import { signInRefusal } from "../owner/standing.js";
import { AppError } from "../errors/AppError.js";
import { noteVisit } from "../stats/visits.js";
import { noteCameFrom } from "../stats/cameFrom.js";
import { isTimeZone } from "../push/readerTime.js";
import { appleSignIn } from "../auth/appleSignIn.js";
import type { NextFunction, Request, Response } from "express";
import { body, matchedData } from "express-validator";
import { rejectInvalid } from "../middlewares/validate.js";
import { isReservedName, RESERVED_MESSAGE } from "../util/reservedNames.js";
import { sendError } from "../middlewares/errorHandler.js";
import userQueries, {
  PREF_VALUES,
  type Prefs,
  type StringPref,
} from "../models/userQueries.js";
import { validReleaseSettings } from "../util/releases/releaseStatus.js";
import { validShareTop } from "../util/shelf/shareTop.js";
import { newResetToken } from "../util/resetToken.js";
import { EMAIL_TAKEN, emailField } from "../util/email/emailField.js";
import sendResetPasswordEmail from "../util/email/sendResetPasswordEmail.js";
import { mailAddressConfirm } from "../digest/digestSender.js";
import { googleSignIn } from "../auth/googleSignIn.js";
import bcrypt from "bcryptjs";

// a name typed in: there, and one piece of text (not a list or an object)
const nameGiven = body("username")
  .exists({ values: "falsy" })
  .withMessage("I need your name to let you in, come on you know that!")
  .bail()
  .isString()
  .withMessage("Usernames are letters and numbers only.")
  .bail()
  .trim()
  .notEmpty()
  .withMessage("I need your name to let you in, come on you know that!");

// what a username may be (anything with an @ is an email, never a username)
export const usernameRule = (chain: ReturnType<typeof body>) =>
  chain
    .isAlphanumeric()
    .withMessage("Usernames are letters and numbers only.")
    // one message a box: "a!" is only told about the letters
    .bail()
    .isLength({ min: 4, max: 40 })
    .withMessage("Usernames need 4 to 40 letters or numbers.");

const hasAt = (name: unknown) => typeof name === "string" && name.includes("@");

// signing up: a username
const newUsername = [nameGiven, usernameRule(body("username"))];

// signing in: a username, or the account's confirmed email instead
const usernameOrEmail = [
  nameGiven,
  usernameRule(body("username").if((name: unknown) => !hasAt(name))),
  body("username")
    .if(hasAt)
    .isLength({ max: 254 })
    .withMessage("That email is too long."),
];

const password = [
  body("password")
    .exists({ values: "falsy" })
    .withMessage("Alright, don't forget your secret code. Spill the beans now!")
    .bail()
    .isString()
    .withMessage("Passwords are text.")
    .bail()
    .notEmpty()
    .withMessage("Alright, don't forget your secret code. Spill the beans now!")
    .bail()
    // hashing only reads the first 72 bytes: no reason to take a novel
    .isLength({ max: 200 })
    .withMessage("That password is too long. Keep it under 200 characters.")
    .bail(),
];

// signing in: the old 5 characters, so accounts made before still get in.
// A new account has its own rule (newPassword), so sign-up never says both
const oldPassword = body("password")
  .isLength({ min: 5 })
  .withMessage("Password has to be at least 5 characters long!");

// a fresh session id on every sign in, so an old cookie can't be reused.
// Refused (403, with why) for an account the owner suspended or is deleting
async function startSession(req: Request, userId: number) {
  const refusal = await signInRefusal(userId);
  if (refusal) throw new AppError(refusal, 403);
  await newSession(req, userId);
}
const newSession = (req: Request, userId: number) =>
  new Promise<void>((resolve, reject) =>
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = userId;
      req.session.signedInAt = Date.now();
      resolve();
    }),
  );

const login = [
  ...usernameOrEmail,
  ...password,
  oldPassword,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { username, password } = matchedData(req);
    const result = await userQueries.checkCredentials(username, password);
    if (!result) {
      res
        .status(401)
        .json({ error: [{ msg: "Incorrect username or password" }] });
      return;
    }
    await startSession(req, result.userId);
    res.sendStatus(200);
  },
];

// a new account's password: at least 8 characters. Signing in keeps the
// old 5, so accounts made before still get in. The sign-up form says it
// too (client SignUp.tsx); tests/site/passwordRule.test.ts fails if the
// two differ
export const NEW_PASSWORD_MIN = 8;
export const newPassword = body("password")
  .isLength({ min: NEW_PASSWORD_MIN })
  .withMessage(`Passwords need at least ${NEW_PASSWORD_MIN} characters.`)
  // eight spaces is no password. Signing in still takes whatever was set
  .bail()
  .custom((password: string) => password.trim().length > 0)
  .withMessage("A password needs more than spaces.");

// the site's own names ("admin", "Kenji") aren't anyone's to take
const notReserved = body("username")
  .custom((name: unknown) => typeof name !== "string" || !isReservedName(name))
  .withMessage(RESERVED_MESSAGE);

// optional on signing up: the recovery email, where a password reset link
// is sent
const optionalEmail = emailField("email").optional({ values: "falsy" });

const signup = [
  ...newUsername,
  ...password,
  notReserved,
  newPassword,
  optionalEmail,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { username, password, email } = matchedData(req);
    // the username first: a sign-up refused for it never takes an email
    // from anyone (freeEmailFor lets go of one left unconfirmed)
    if (await userQueries.usernameTaken(username)) {
      res
        .status(409)
        .json({ error: [{ msg: "That username is taken, try another <3" }] });
      return;
    }
    if (email && !(await userQueries.freeEmailFor(email, null))) {
      res.status(409).json({ error: [{ msg: EMAIL_TAKEN }] });
      return;
    }
    const userId = await userQueries.addUser(username, password, email);
    if (userId === null) {
      res
        .status(409)
        .json({ error: [{ msg: "That username is taken, try another <3" }] });
      return;
    }
    await startSession(req, userId);
    // with an address, its confirm link: not waited for, so a slow mail
    // never holds up the new account
    if (email) void mailAddressConfirm(userId);
    res.sendStatus(201);
  },
];

// Signing in with Google: the token from Google's button, checked with Google
// (src/auth/googleSignIn.ts). An account it signs in to: signed in (200).
// None yet: one is made for it (201), with no password and no email
const google = [
  body("credential").isString().isLength({ min: 20, max: 8192 }),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const google = await googleSignIn.accountOf(matchedData(req).credential);
    if (!google)
      return sendError(res, 401, "Google didn't confirm that. Try again.");
    const found = await userQueries.getUserByGoogleId(google.googleId);
    const userId = found?.id ?? (await userQueries.addGoogleUser(google));
    await startSession(req, userId);
    res.sendStatus(found ? 200 : 201);
  },
];

// POST /apple {identityToken, name?}  signing in with Apple from the iPhone
// app (src/auth/appleSignIn.ts). An account it signs in to: 200. None yet:
// one is made for it (201). `name` is the first name Apple gave the app,
// said only the first time someone signs in
const apple = [
  body("identityToken").isString().isLength({ min: 20, max: 8192 }),
  body("name").optional({ values: "null" }).isString().isLength({ max: 80 }),
  // Apple's one-time code, kept as a token to revoke on deletion
  // (auth/appleRevoke.ts). Older apps don't send it
  body("authorizationCode")
    .optional({ values: "null" })
    .isString()
    .isLength({ max: 1024 }),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { identityToken, name, authorizationCode } = matchedData(req);
    const found = await appleSignIn.accountOf(identityToken);
    if (!found)
      return sendError(res, 401, "Apple didn't confirm that. Try again.");
    const made = await signInApple(req, found, name ?? null);
    res.sendStatus(made ? 201 : 200);
    keepAppleToken(req.session.userId, authorizationCode, found.clientId);
  },
];

// Apple's code from a sign-in, swapped for its refresh token and kept with
// the account, after the answer has gone (nothing waits on Apple). Never
// throws
function keepAppleToken(
  userId: number | undefined,
  code: unknown,
  clientId: string,
  redirectUri?: string,
) {
  if (!userId || typeof code !== "string" || !code || !clientId) return;
  void appleRevoke
    .refreshTokenOf(code, clientId, redirectUri)
    .then((token) =>
      token ? userQueries.setAppleToken(userId, token, clientId) : undefined,
    )
    .catch(() => {});
}

// the Apple account's own account, made the first time, signed in to. True
// when it was just made
async function signInApple(
  req: Request,
  found: { appleId: string; email: string | null },
  name: string | null,
) {
  const existing = await userQueries.getUserByAppleId(found.appleId);
  const userId =
    existing?.id ?? (await userQueries.addAppleUser({ ...found, name }));
  await startSession(req, userId);
  return !existing;
}

// the cookie the website's "Continue with Apple" leaves before going to
// Apple (client lib/appleSignIn.ts), holding the visit's nonce
export const APPLE_NONCE_COOKIE = "apple_nonce";
// where Apple sends the website's sign-in back to (client lib/appleSignIn.ts
// RETURN_URL): named again when its code is exchanged
const APPLE_RETURN_URL = "https://mangatracker.xyz/api/auth/apple/return";

const cookieOf = (req: Request, name: string) =>
  (req.headers.cookie ?? "")
    .split(";")
    .map((part) => part.trim().split("="))
    .find(([key]) => key === name)?.[1] ?? "";

// where to go after: a path on this site, or the shelf
const localPath = (path: unknown) =>
  typeof path === "string" && /^\/(?![/\\])/.test(path) && !/\s/.test(path)
    ? path
    : "/shelf";

// POST /apple/return  the website's sign-in with Apple: Apple's page sends
// the browser back here with a form (id_token, state: where they were going,
// user: their name, said only the first time). Signed in, back to the sign-in
// page (?apple=done), which does what any sign-in does on the website (clears
// what another account left in this browser) and moves on to where they were
// going; otherwise back to sign in, saying it didn't work. The nonce in the
// token must be the one this browser left in its cookie, so nobody can sign
// someone in with a token of their own. A page the browser was sent to, so
// every answer is a redirect, a failure included
const appleReturn = async (req: Request, res: Response) => {
  const form = (req.body ?? {}) as Record<string, unknown>;
  res.clearCookie(APPLE_NONCE_COOKIE, { path: "/api/auth/apple" });
  // they pressed Cancel on Apple's page
  if (form.error) return res.redirect(303, "/signin");
  try {
    const found =
      typeof form.id_token === "string" && form.id_token.length <= 8192
        ? await appleSignIn.accountOf(
            form.id_token,
            cookieOf(req, APPLE_NONCE_COOKIE),
          )
        : null;
    if (!found) return res.redirect(303, "/signin?apple=failed");
    // counted toward the accounts one place may make (authRouter.ts)
    res.locals.accountMade = await signInApple(
      req,
      found,
      firstNameOf(form.user),
    );
    const next = new URLSearchParams({
      apple: "done",
      next: localPath(form.state),
    });
    res.redirect(303, `/signin?${next}`);
    keepAppleToken(
      req.session.userId,
      form.code,
      found.clientId,
      APPLE_RETURN_URL,
    );
  } catch (e) {
    console.error("Apple sign-in on the website failed:", (e as Error).message);
    res.redirect(303, "/signin?apple=failed");
  }
};

// the first name in Apple's "user" field: {"name":{"firstName":"Mia"}}
function firstNameOf(user: unknown) {
  if (typeof user !== "string") return null;
  try {
    const name = (JSON.parse(user) as { name?: { firstName?: unknown } }).name
      ?.firstName;
    return typeof name === "string" ? name.trim().slice(0, 80) || null : null;
  } catch {
    return null;
  }
}

const logout = (req: Request, res: Response) => {
  req.session.destroy((err) => {
    if (err) sendError(res, 500, "Couldn't sign you out. Try again.");
    else res.sendStatus(200);
  });
};

// signed in, and as whom: the phone app keeps its alerts per account
// (MangaTrackerNative lib/phoneAlerts.ts)
const me = async (req: Request, res: Response) => {
  if (req.session.userId) {
    // the phone app sends its pass (or, before it has one, which app it is)
    // with every request (MangaTrackerNative lib/appPass.ts)
    const fromApp = Boolean(req.get("x-app-pass") || req.get("x-app"));
    await noteVisit(req.session.userId, new Date(), fromApp);
    // the phone app, on their first day: where they came from (the site
    // sends its own: accountController.ts cameFrom)
    const app = String(req.get("x-app") ?? "").toLowerCase();
    if (app === "ios" || app === "android")
      await noteCameFrom(req.session.userId, { via: app });
    // asked each time the site or app opens: once a day, a change to the
    // session sends its cookie again with its whole month. Someone who uses
    // it was signed out a week after signing in, every week
    const today = new Date().toISOString().slice(0, 10);
    if (req.session.seenOn !== today) req.session.seenOn = today;
    res.set("Cache-Control", "private, no-store");
    res.json({ id: req.session.userId });
  } else sendError(res, 401, "Not signed in.");
};

const getPrefs = async (req: Request, res: Response) => {
  res.json(await userQueries.getPrefs(req.session.userId!));
};

const updatePrefs = async (req: Request, res: Response) => {
  const patch: Prefs = {};
  for (const [key, allowed] of Object.entries(PREF_VALUES)) {
    const value = req.body?.[key];
    if ((allowed as readonly unknown[]).includes(value))
      patch[key as StringPref] = value;
  }
  const releases = validReleaseSettings(req.body?.releases);
  if (releases) patch.releases = releases;
  const shareTop = validShareTop(req.body?.shareTop);
  if (shareTop) patch.shareTop = shareTop;
  if (isTimeZone(req.body?.timeZone)) patch.timeZone = req.body.timeZone;
  if (Object.keys(patch).length === 0) {
    res.status(400).json({ error: [{ msg: "Nothing to save" }] });
    return;
  }
  res.json(await userQueries.updatePrefs(req.session.userId!, patch));
};

// the last reset email on its way (tests wait for it: it's sent after the
// answer)
export let resetSending: Promise<void> = Promise.resolve();

const initiateResetPassword = [
  emailField("email"),
  rejectInvalid,
  async (req: Request, res: Response, next: NextFunction) => {
    const { email } = matchedData(req);
    // only an address confirmed as theirs: an unconfirmed one may be a typo
    // of someone else's
    const user = await userQueries.getConfirmedUserByEmail(email);
    // sent after the answer, so how long it takes says nothing about
    // whether the address has an account
    if (user) {
      const token = newResetToken();
      resetSending = userQueries
        .fillToken(token, user.id)
        .then(async () => {
          await sendResetPasswordEmail(token, email, user.username);
        })
        .catch((e: Error) => console.error("reset email:", e.message));
    }
    // the same answer whether or not the email has an account, so nobody
    // can test which emails do (the router sends it)
    next();
  },
];

const resetPasswordValidator = [
  body("newPassword")
    .isLength({ min: NEW_PASSWORD_MIN })
    .withMessage(`Passwords need at least ${NEW_PASSWORD_MIN} characters.`)
    // eight spaces is no password. Signing in still takes whatever was set
    .bail()
    .custom((password: string) => password.trim().length > 0)
    .withMessage("A password needs more than spaces."),
  body("confirmPassword")
    .isLength({ min: NEW_PASSWORD_MIN })
    // eight spaces is no password. Signing in still takes whatever was set
    .bail()
    .custom((password: string) => password.trim().length > 0)
    .custom((val, { req }) => {
      if (req.body.confirmPassword !== req.body.newPassword) {
        throw new Error("Both passwords don't match");
      }
      return true;
    }),
];

const resetPassword = [
  ...resetPasswordValidator,
  rejectInvalid,
  async (req: Request, res: Response) => {
    if (!res.locals.resetUserId) return res.sendStatus(400);
    const { newPassword } = matchedData(req);
    const hashNewPassword = await bcrypt.hash(newPassword, 12);
    const resetSuccess = await userQueries.updatePassword(
      res.locals.resetUserId,
      hashNewPassword,
    );
    if (!resetSuccess) return res.sendStatus(500);
    return res.sendStatus(200);
  },
];

export default {
  apple,
  appleReturn,
  login,
  signup,
  google,
  logout,
  me,
  getPrefs,
  updatePrefs,
  resetPassword,
  initiateResetPassword,
};
