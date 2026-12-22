// /api/account,  /api/share  and  /api/email
import { Router, type RequestHandler } from "express";
import account from "../controllers/accountController.js";
import { requireSignIn } from "../middlewares/auth.js";
import { byAccount, rateLimit } from "../middlewares/rateLimit.js";
import { isProd } from "../config/config.js";

export const accountRouter = Router();
accountRouter.use(requireSignIn);
accountRouter.get("/", account.get);
// where they first came from (stats/cameFrom.ts): sent once after signing up
accountRouter.post(
  "/came-from",
  rateLimit({ max: 10, windowMs: 60_000 }),
  account.cameFrom,
);
// their plan on this device: limits, what's used of them, the extras
accountRouter.get("/plan", account.plan);
// Collector bought or restored in the iPhone app: Apple's signed transaction
// (each is checked with Apple or Google: a few a minute is plenty for a
// purchase and a restore)
const purchaseTries = rateLimit({ max: isProd ? 20 : 2000, windowMs: 60_000 });
accountRouter.post("/plan/apple", purchaseTries, account.applePurchase);
// the same in the Android app: Google Play's purchase token
accountRouter.post("/plan/google", purchaseTries, account.googlePurchase);
// changing a set recovery email checks the password (accountController
// update): those tries are as few as deleting's. Other saves (a picture,
// the sharing switches) aren't counted
const passwordTries = rateLimit({ max: 10, windowMs: 60_000 });
const triesWithPassword: RequestHandler = (req, res, next) =>
  req.body?.currentPassword !== undefined
    ? passwordTries(req, res, next)
    : next();
// Saving an email mails it a confirm link, and any address can be typed:
// counted per account and per place, enough for a typo or two, never a flood
// into strangers' inboxes. Only saves that carry an address count
const emailSavesByAccount = rateLimit({
  max: isProd ? 6 : 200,
  windowMs: 60 * 60_000,
  keyOf: byAccount,
});
const emailSavesByPlace = rateLimit({
  max: isProd ? 6 : 200,
  windowMs: 60 * 60_000,
});
const countedEmailSaves: RequestHandler = (req, res, next) =>
  typeof req.body?.recoveryEmail === "string"
    ? emailSavesByAccount(req, res, () => emailSavesByPlace(req, res, next))
    : next();
// A username tried says whether someone has it, and one changed is a new
// name to everyone: room for finding a free one, not for going through a list
const usernameSaves = rateLimit({
  max: isProd ? 20 : 200,
  windowMs: 60 * 60_000,
  keyOf: byAccount,
});
const countedUsernames: RequestHandler = (req, res, next) =>
  req.body?.username !== undefined ? usernameSaves(req, res, next) : next();
accountRouter.patch(
  "/",
  triesWithPassword,
  countedUsernames,
  countedEmailSaves,
  account.update,
);
// checks a password, so not as many tries as anything else
accountRouter.delete(
  "/",
  rateLimit({ max: 10, windowMs: 60_000 }),
  account.remove,
);

// signing in with Google too, and an account made with Google setting its
// password: both prove who they are, so as few tries as deleting
accountRouter.post(
  "/google",
  rateLimit({ max: 10, windowMs: 60_000 }),
  account.linkGoogle,
);
accountRouter.post(
  "/password",
  rateLimit({ max: 10, windowMs: 60_000 }),
  account.setPassword,
);

// the weekly email's switch. Switching it on mails a confirm link, so it's
// counted: enough for a mistyped address or two, not for filling an inbox
accountRouter.post(
  "/weekly-email",
  rateLimit({ max: isProd ? 6 : 200, windowMs: 60 * 60_000 }),
  rateLimit({ max: isProd ? 6 : 200, windowMs: 60 * 60_000, keyOf: byAccount }),
  account.weeklyEmail,
);

// the confirm link of their address, mailed again: counted as the weekly
// email's switch is, enough for a slow inbox, not for filling one
accountRouter.post(
  "/email/resend",
  rateLimit({ max: isProd ? 6 : 200, windowMs: 60 * 60_000 }),
  rateLimit({ max: isProd ? 6 : 200, windowMs: 60 * 60_000, keyOf: byAccount }),
  account.resendConfirm,
);

// The links in our emails: no sign-in, the code in the link says whose.
// The codes are 24 random bytes, so the limits are only against hammering,
// never guessing. Unsubscribing's is loose: Gmail's and Yahoo's one-click
// button posts from their own servers, so many readers share a few
// addresses, and an unsubscribe must never be turned away
export const emailRouter = Router();
emailRouter.post(
  "/confirm/:code",
  rateLimit({ max: isProd ? 30 : 500, windowMs: 60 * 60_000 }),
  account.confirmEmail,
);
emailRouter.post(
  "/unsubscribe/:code",
  rateLimit({ max: 2_000, windowMs: 60 * 60_000 }),
  account.unsubscribe,
);

// public: anyone with the link
export const shareRouter = Router();
shareRouter.get(
  "/:code",
  rateLimit({ max: 60, windowMs: 60_000 }),
  account.shared,
);
// their year in manga, on the same link
shareRouter.get(
  "/:code/year",
  rateLimit({ max: 30, windowMs: 60_000 }),
  account.sharedYear,
);
