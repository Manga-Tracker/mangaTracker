// The account's own details: profile, optional recovery email, list sharing and
// deleting it all. Plus the public view of a shared list.
import { welcomeByCode, welcomeNow } from "../digest/lifeEmails.js";
import {
  recentSignIn,
  SIGN_IN_AGAIN,
  signedInLately,
} from "../middlewares/recentSignIn.js";
import { applePurchases } from "../plan/applePurchases.js";
import { googlePurchases } from "../plan/googlePurchases.js";
import { planFor, platformOf } from "../plan/plan.js";
import { membershipFor } from "../plan/membership.js";
import type { Request, Response } from "express";
import { body, matchedData, param } from "express-validator";
import { sendError } from "../middlewares/errorHandler.js";
import { rejectInvalid } from "../middlewares/validate.js";
import { EMAIL_TAKEN, emailField } from "../util/email/emailField.js";
import priceQueries, {
  countryOf,
  type Country,
} from "../models/priceQueries.js";
import userQueries, { type AccountPatch } from "../models/userQueries.js";
import {
  confirmsUsedUp,
  mailAddressConfirm,
  mailConfirmLink,
} from "../digest/digestSender.js";
import { Prisma } from "../../generated/prisma/client.js";
import { googleSignIn } from "../auth/googleSignIn.js";
import { newPassword, usernameRule } from "./authController.js";
import config from "../config/config.js";
import { AVATARS } from "../util/shelf/avatars.js";
import { shelfSeries } from "../collector/shelfSeries.js";
import { ownedVolumes } from "../util/shelf/ownedList.js";
import { toSharedShelf } from "../util/shelf/sharedShelf.js";
import { volumeFacts } from "../util/shelf/sharedVolumes.js";
import { yearAsked, yearOf } from "../history/yearOf.js";
import { isReservedName, RESERVED_MESSAGE } from "../util/reservedNames.js";
import { follows } from "../friends/friends.js";
import { eitherBlocked } from "../blocks/blocks.js";
import { cleanCameFrom, noteCameFrom } from "../stats/cameFrom.js";

// What the phone apps already out still read: a display name, the name given
// to a reader without one, and ideas for one. Each is the username now. Once
// the apps read `username`, these can go
const withNames = <T extends { username: string } | null>(account: T) => ({
  ...account,
  displayName: account?.username,
  defaultName: account?.username,
  nameIdeas: [],
});

export const NAME_TAKEN = "That username is taken. Try another.";
// said when one of those apps saves a display name
const ONE_NAME =
  "Others see your username now. Change it in Settings on mangatracker.xyz.";

// a save another account beat to the same name or address a moment ago:
// the database's one-each rule (P2002) turned it away
// which one another account took in the moment before this save: its name
// or its email, from the index the clash was on. Null for anything else
const takenJustNow = (e: unknown): "name" | "email" | null => {
  if (!(e instanceof Prisma.PrismaClientKnownRequestError)) return null;
  if (e.code !== "P2002") return null;
  const on = JSON.stringify(e.meta ?? {});
  if (on.includes("recovery_email") || on.includes("recoveryEmail"))
    return "email";
  if (on.includes("username")) return "name";
  return null;
};

// What the catalog adds about each shared series' volumes, in the shelf's
// order. A series they're collecting in another edition (deluxe, 3-in-1) is
// left out: its numbers aren't single volumes'. Each next volume comes with
// its best known price. A database problem only costs these extras, never
// the shelf
type SharedManga = NonNullable<
  Awaited<ReturnType<typeof userQueries.getSharedShelf>>
>["manga"][number];
async function factsFor(manga: SharedManga[], country: Country) {
  const listed = await shelfSeries(manga.filter((m) => !m.edition)).catch(
    () => [],
  );
  const volumesOf = new Map(listed.map((s) => [s.manga, s.volumes]));
  const facts = manga.map((m) => {
    const volumes = volumesOf.get(m);
    if (!volumes) return undefined;
    const { volumesOwned, ownedList } = ownedVolumes(
      m.volumesOwned,
      m.ownedList,
    );
    const owned = ownedList.length
      ? ownedList
      : Array.from({ length: volumesOwned ?? 0 }, (_, i) => i + 1);
    return volumeFacts(owned, volumes);
  });
  // each next volume's best known price, from what's on file
  const nexts = facts.flatMap((f) => f?.next ?? []);
  const prices = await priceQueries
    .getKnownPrices(
      nexts.map((next) => next.isbn13),
      country,
    )
    .catch(() => new Map<string, { priceCents: number }>());
  for (const next of nexts)
    next.fromCents = prices.get(next.isbn13)?.priceCents ?? null;
  return facts;
}

// where they first came from, as the site's first page saw it: kept once,
// on their first day (stats/cameFrom.ts)
const cameFrom = async (req: Request, res: Response) => {
  const said = cleanCameFrom(req.body);
  if (said) await noteCameFrom(req.session.userId!, said);
  res.sendStatus(204);
};

const get = async (req: Request, res: Response) => {
  const account = await userQueries.getAccount(req.session.userId!);
  if (!account) return sendError(res, 404, "No account found.");
  res.json(withNames(account));
};

// GET /plan  what their plan allows on the device asking (src/plan/). A
// Google Play plan about to end is checked with Google first, so a renewal
// shows even when Google's notification hasn't come
const plan = async (req: Request, res: Response) => {
  await googlePurchases.refreshGoogle(req.session.userId!);
  const found = await planFor(req.session.userId!, platformOf(req));
  if (!found) return sendError(res, 404, "No account found.");
  res.json({ ...found, member: await membershipFor(req.session.userId!) });
};

// POST /plan/apple {signedTransaction}  Collector bought or restored in the
// iPhone app. Apple's signature is checked before the plan changes
// (src/plan/applePurchases.ts); then the plan as it is now
const applePurchase = async (req: Request, res: Response) => {
  const signed = (req.body as { signedTransaction?: unknown })
    ?.signedTransaction;
  if (
    typeof signed !== "string" ||
    signed.length < 20 ||
    signed.length > 20_000
  )
    return sendError(res, 400, "That purchase couldn't be read.");
  const until = await applePurchases.applyPurchase(req.session.userId!, signed);
  if (!until) return sendError(res, 400, "Apple didn't confirm that purchase.");
  res.json({
    ...(await planFor(req.session.userId!, platformOf(req))),
    member: await membershipFor(req.session.userId!),
  });
};

// POST /plan/google {purchaseToken}  Collector bought or restored in the
// Android app. Google is asked what the token is before the plan changes
// (src/plan/googlePurchases.ts); then the plan as it is now
const googlePurchase = async (req: Request, res: Response) => {
  const token = (req.body as { purchaseToken?: unknown })?.purchaseToken;
  if (typeof token !== "string" || token.length < 10 || token.length > 512)
    return sendError(res, 400, "That purchase couldn't be read.");
  let until: Date | null;
  try {
    until = await googlePurchases.applyGooglePurchase(
      req.session.userId!,
      token,
    );
  } catch (e) {
    console.error("Google Play purchase", e);
    return sendError(
      res,
      503,
      "Google Play couldn't be reached. Try again in a minute.",
    );
  }
  if (!until)
    return sendError(res, 400, "Google didn't confirm that purchase.");
  res.json({
    ...(await planFor(req.session.userId!, platformOf(req))),
    member: await membershipFor(req.session.userId!),
  });
};

// the day's confirm links to one inbox are used up (digestSender.ts)
const LINKS_USED_UP =
  "We've sent this address a few links today. Try again tomorrow.";

const update = [
  usernameRule(body("username").optional().isString().trim()),
  body("avatar").optional({ values: "null" }).isIn(AVATARS),
  emailField("recoveryEmail").optional({ values: "null" }),
  // asked for when the recovery email is changed or removed (below)
  body("currentPassword").optional().isString().isLength({ max: 200 }),
  body("shareEnabled").optional().isBoolean({ strict: true }),
  body("shareNotes").optional().isBoolean({ strict: true }),
  body("shareRatings").optional().isBoolean({ strict: true }),
  body("shareProgress").optional().isBoolean({ strict: true }),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { currentPassword, ...data } = matchedData(req, {
      includeOptionals: false,
    }) as AccountPatch & { currentPassword?: string };
    // null clears a field, and validation leaves those out
    for (const key of ["avatar", "recoveryEmail"] as const) {
      if (req.body?.[key] === null) data[key] = null;
    }
    if (Object.keys(data).length === 0) {
      return sendError(
        res,
        400,
        "displayName" in (req.body ?? {}) ? ONE_NAME : "Nothing to save.",
      );
    }
    if (data.username) {
      // the site's own names, except the owner going back to theirs
      const account = await userQueries.getAccount(req.session.userId!);
      const isTheirs =
        account?.isSiteOwner && data.username === config.ADMIN_USERNAME;
      if (
        isReservedName(data.username) &&
        !isTheirs &&
        data.username !== account?.username
      )
        return sendError(res, 400, RESERVED_MESSAGE);
      if (await userQueries.usernameTaken(data.username, req.session.userId!))
        return sendError(res, 409, NAME_TAKEN);
    }
    // the address before, so saving the same one again mails nothing
    const before =
      data.recoveryEmail !== undefined
        ? await userQueries.getAccount(req.session.userId!)
        : null;
    // the recovery email is how a password is reset: changing or removing
    // one that's set takes the password (when the account has one), so
    // someone at a signed-in device can't make the account theirs
    // Adding a first one counts too (an address someone else added resets
    // the password to theirs): their password, or a recent sign-in. With
    // no password to ask for, a recent sign-in either way
    const changesEmail =
      data.recoveryEmail !== undefined &&
      (data.recoveryEmail ?? "").toLowerCase() !==
        (before?.recoveryEmail ?? "").toLowerCase();
    const addsFirst = changesEmail && !before?.recoveryEmail;
    if (changesEmail && !before?.hasPassword && !signedInLately(req))
      return sendError(res, 403, SIGN_IN_AGAIN);
    if (changesEmail && before?.hasPassword) {
      const lately = addsFirst && signedInLately(req);
      if (!currentPassword && !lately)
        return sendError(
          res,
          403,
          addsFirst
            ? "Enter your password to add an email."
            : "Enter your password to change your email.",
        );
      if (currentPassword || !lately) {
        const right = await userQueries.passwordMatches(
          req.session.userId!,
          currentPassword ?? "",
        );
        if (!right) return sendError(res, 403, "That password isn't right.");
      }
    }
    // a different address is mailed a confirm link once saved (below): one
    // this account has sent its few today is refused now, before anything
    // is saved with no link on its way
    if (
      data.recoveryEmail &&
      data.recoveryEmail !== before?.recoveryEmail &&
      confirmsUsedUp(req.session.userId!, data.recoveryEmail)
    )
      return sendError(res, 429, LINKS_USED_UP);
    // an email belongs to one account (one left unconfirmed too long is
    // let go: userQueries freeEmailFor). Asked last, once every other check
    // has passed, so a save that's refused never takes it from anyone
    if (
      data.recoveryEmail &&
      !(await userQueries.freeEmailFor(data.recoveryEmail, req.session.userId!))
    )
      return sendError(res, 409, EMAIL_TAKEN);
    let saved;
    try {
      saved = await userQueries.updateAccount(req.session.userId!, data);
    } catch (e) {
      const taken = takenJustNow(e);
      if (!taken) throw e;
      return sendError(res, 409, taken === "name" ? NAME_TAKEN : EMAIL_TAKEN);
    }
    // a new address is asked to confirm, whether or not the weekly email
    // is on: it only counts once confirmed
    const newAddress =
      Boolean(data.recoveryEmail) &&
      data.recoveryEmail !== before?.recoveryEmail;
    const mailed =
      newAddress && !saved.emailConfirmed
        ? await mailAddressConfirm(req.session.userId!)
        : true;
    res.json({
      ...withNames(saved),
      ...(mailed ? {} : { confirmNotSent: true }),
    });
  },
];

// the weekly email's switch in settings. On needs an address saved, and
// mails a confirm link until that address has been confirmed
const weeklyEmail = [
  body("on").isBoolean({ strict: true }),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const userId = req.session.userId!;
    const { on } = matchedData(req) as { on: boolean };
    const account = await userQueries.getAccount(userId);
    if (!account) return sendError(res, 404, "No account found.");
    if (on && !account.recoveryEmail)
      return sendError(res, 400, "Save an email first.");
    // switching it on mails the link again: not past the day's few
    if (
      on &&
      !account.emailConfirmed &&
      confirmsUsedUp(userId, account.recoveryEmail!)
    )
      return sendError(res, 429, LINKS_USED_UP);
    const mailed = on ? await mailConfirmLink(userId) : true;
    if (!on) await userQueries.setWeeklyEmail(userId, false);
    const now = await userQueries.getAccount(userId);
    res.json({
      ...withNames(now),
      ...(mailed ? {} : { confirmNotSent: true }),
    });
    // on, to a confirmed address: their welcome now, if it's due (over
    // half an hour after they joined; an
    // unconfirmed one gets it when the link is pressed)
    if (on && now?.weeklyEmail && now.emailConfirmed) void welcomeNow(userId);
  },
];

// POST /email/resend  their address's confirm link, mailed again. The 48
// hours it's kept for them while unconfirmed start over (userQueries
// freeEmailFor)
const resendConfirm = async (req: Request, res: Response) => {
  const userId = req.session.userId!;
  const account = await userQueries.getAccount(userId);
  if (!account) return sendError(res, 404, "No account found.");
  if (!account.recoveryEmail)
    return sendError(res, 400, "Save an email first.");
  if (account.emailConfirmed)
    return sendError(res, 400, "Your email is confirmed already.");
  if (confirmsUsedUp(userId, account.recoveryEmail))
    return sendError(res, 429, LINKS_USED_UP);
  // (the 48 hours an unconfirmed address is held run from when it was
  // saved, not from this: sending again never holds it longer)
  if (!(await mailAddressConfirm(userId)))
    return sendError(res, 502, "The email didn't send. Try again in a bit.");
  res.sendStatus(204);
};

// The links in our emails, pressed by someone who may not be signed in: the
// code in the link is all that says whose it is. 404 for a code nobody has
const linkCode = param("code").matches(/^[\w-]{20,40}$/);
const confirmEmail = [
  linkCode,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { code } = matchedData(req);
    const weekly = (req.body as { weekly?: unknown } | undefined)?.weekly;
    const done = await userQueries.confirmEmailByCode(
      code,
      typeof weekly === "boolean" ? weekly : undefined,
    );
    if (!done) return sendError(res, 404, "This link doesn't work any more.");
    // which the page says: their weekly email on, or the address alone
    res.json(done);
    // their address confirmed: the welcome now, if it's due (it says so)
    void welcomeByCode(code);
  },
];
const unsubscribe = [
  linkCode,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const done = await userQueries.unsubscribeByCode(matchedData(req).code);
    if (!done) return sendError(res, 404, "This link doesn't work any more.");
    res.sendStatus(204);
  },
];

// Deleting the account: proven with their password, or for an account made
// with Google (no password) by typing their username after a recent sign-in
const remove = [
  body("password").optional().isString(),
  body("username").optional().isString(),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { password, username } = matchedData(req);
    // no password: their username is public, so a recent sign-in too
    if (!password && !signedInLately(req))
      return sendError(res, 403, SIGN_IN_AGAIN);
    const deleted = await userQueries.deleteAccount(req.session.userId!, {
      password,
      username,
    });
    if (!deleted) {
      const account = await userQueries.getAccount(req.session.userId!);
      return sendError(
        res,
        401,
        account?.hasPassword
          ? "That password isn't right."
          : "That isn't your username.",
      );
    }
    req.session.destroy(() => res.sendStatus(204));
  },
];

// Settings, Account: this account signs in with Google too. The token from
// Google's button, checked as at sign-in
const linkGoogle = [
  recentSignIn,
  body("credential").isString().isLength({ min: 20, max: 8192 }),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const userId = req.session.userId!;
    const google = await googleSignIn.accountOf(matchedData(req).credential);
    if (!google)
      return sendError(res, 401, "Google didn't confirm that. Try again.");
    if (!(await userQueries.linkGoogle(userId, google.googleId)))
      return sendError(
        res,
        409,
        "That Google account already signs in to another shelf.",
      );
    res.json(withNames(await userQueries.getAccount(userId)));
  },
];

// Settings, Account: an account made with Google sets a password, so its
// username signs in too. Only a first one: changing it is the reset email
const setPassword = [
  recentSignIn,
  newPassword,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const userId = req.session.userId!;
    const set = await userQueries.setFirstPassword(
      userId,
      matchedData(req).password,
    );
    if (!set)
      return sendError(res, 409, "This account has a password already.");
    res.json(withNames(await userQueries.getAccount(userId)));
  },
];

const shared = [
  param("code").matches(/^[\w-]{4,16}$/),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const user = await userQueries.getSharedShelf(matchedData(req).code);
    // either has blocked the other: closed to them, as if it weren't shared
    if (!user || (await eitherBlocked(req.session.userId, user.id)))
      return sendError(res, 404, "This shelf isn't shared.");
    res.json({
      ...toSharedShelf({
        ...user,
        facts: await factsFor(user.manga, countryOf(req.query.country)),
      }),
      // the owner looking at their own shared shelf, who is shown the way
      // to its settings. (Not cached anywhere: it differs by viewer)
      yours: req.session.userId === user.id,
      // the viewer follows it (friends/friends.ts)
      following: await follows(req.session.userId, user.id),
    });
  },
];

// Their year in manga, for anyone with their shared shelf's link
// (/u/:code/year): only while it's shared, never what they spent, and their
// reading and ratings only if the shelf shares those
const sharedYear = [
  param("code").matches(/^[\w-]{4,16}$/),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const user = await userQueries.getSharedShelf(matchedData(req).code);
    if (!user || (await eitherBlocked(req.session.userId, user.id)))
      return sendError(res, 404, "This shelf isn't shared.");
    // reading left out before the year is added up (yearOf keptEvents), so
    // its title can't say it either; spending never comes in
    const year = await yearOf(user.id, yearAsked(req.query.year), {
      reading: user.shareProgress !== false,
    });
    res.json({
      // (named as the shelf itself names it: sharedShelf.ts)
      displayName: user.username,
      yours: req.session.userId === user.id,
      year: {
        ...year,
        shelf: {
          ...year.shelf,
          fiveStars: user.shareRatings !== false ? year.shelf.fiveStars : [],
        },
      },
    });
  },
];

export default {
  cameFrom,
  applePurchase,
  googlePurchase,
  plan,
  get,
  update,
  remove,
  linkGoogle,
  setPassword,
  shared,
  sharedYear,
  weeklyEmail,
  resendConfirm,
  confirmEmail,
  unsubscribe,
};
