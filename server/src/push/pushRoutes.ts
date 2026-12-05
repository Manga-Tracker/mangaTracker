// /api/push: the key a device needs to switch alerts on, and switching them
// on and off for one device (its push service's address)
import { Router, type Request, type Response } from "express";
import { body, matchedData } from "express-validator";
import config from "../config/config.js";
import { prisma } from "../config/prisma.js";
import { requireSignIn } from "../middlewares/auth.js";
import { rateLimit } from "../middlewares/rateLimit.js";
import { sendError } from "../middlewares/errorHandler.js";
import { rejectInvalid } from "../middlewares/validate.js";
import { isExpoToken } from "./expoPush.js";
import { pushKeysSet } from "./pushSender.js";
import { isPushService } from "./pushRules.js";
import { isTimeZone } from "./readerTime.js";
import userQueries from "../models/userQueries.js";

export const pushRouter = Router();

// where Chrome's alerts are sent, on Android and on a computer alike
const CHROME_PUSH = "https://fcm.googleapis.com/";

// the public half of the key pair: none means alerts aren't set up here,
// and the page doesn't offer them
pushRouter.get("/key", (_req: Request, res: Response) => {
  if (!pushKeysSet()) return void sendError(res, 404, "No alerts here.");
  res.json({ publicKey: config.VAPID_PUBLIC_KEY });
});

const device = [
  body("endpoint")
    .isString()
    .isLength({ max: 1000 })
    // only the browsers' own push services (pushRules.ts)
    .custom((endpoint: string) => isPushService(endpoint))
    .withMessage("That isn't a push service's address."),
];

// this device, on: saved for the signed-in reader (a device that was
// another reader's on this browser becomes theirs)
pushRouter.post(
  "/subscribe",
  requireSignIn,
  rateLimit({ max: 30, windowMs: 60 * 60_000 }),
  ...device,
  body("keys.p256dh").isString().isLength({ min: 20, max: 200 }),
  body("keys.auth").isString().isLength({ min: 8, max: 100 }),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const d = matchedData(req) as {
      endpoint: string;
      keys: { p256dh: string; auth: string };
    };
    const data = {
      userId: req.session.userId!,
      p256dh: d.keys.p256dh,
      auth: d.keys.auth,
    };
    await prisma.pushSubscription.upsert({
      where: { endpoint: d.endpoint },
      create: { endpoint: d.endpoint, ...data },
      update: data,
    });
    res.sendStatus(204);
  },
);

// this device, off: only ever their own
pushRouter.post(
  "/unsubscribe",
  requireSignIn,
  ...device,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { endpoint } = matchedData(req) as { endpoint: string };
    await prisma.pushSubscription.deleteMany({
      where: { endpoint, userId: req.session.userId! },
    });
    res.sendStatus(204);
  },
);

// ---------- the phone app ----------
// its Expo push token, kept as a device like a browser's address
const phone = [
  body("token")
    .isString()
    .custom((token: string) => isExpoToken(token))
    .withMessage("That isn't a phone's push token."),
];

// this phone, on: saved for the signed-in reader (a phone that was another
// reader's becomes theirs)
pushRouter.post(
  "/device",
  requireSignIn,
  rateLimit({ max: 30, windowMs: 60 * 60_000 }),
  ...phone,
  body("replaceChrome").optional().isBoolean({ strict: true }),
  // the app has a "Price drops" channel of its own (builds since 2026-12)
  body("priceChannel").optional().isBoolean({ strict: true }),
  // the phone's time zone, for when alerts may reach them (readerTime.ts)
  body("timeZone").optional().isString(),
  // the kinds muted in Android's settings on this phone (its channels): sent
  // elsewhere, or kept for when they're unmuted (pushSender.ts)
  body("mutedReleases").optional().isBoolean({ strict: true }),
  body("mutedPrices").optional().isBoolean({ strict: true }),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { token } = matchedData(req) as { token: string };
    const data = {
      userId: req.session.userId!,
      p256dh: "",
      auth: "",
      priceChannel: req.body.priceChannel === true,
      mutedReleases: req.body.mutedReleases === true,
      mutedPrices: req.body.mutedPrices === true,
    };
    if (isTimeZone(req.body.timeZone))
      await userQueries.updatePrefs(req.session.userId!, {
        timeZone: req.body.timeZone,
      });
    await prisma.pushSubscription.upsert({
      where: { endpoint: token },
      create: { endpoint: token, ...data },
      update: data,
    });
    // Switched on in the phone app (not the token given again as the app
    // starts): the same reader's Chrome alerts go. The website's Android
    // app is Chrome, on the same phone as likely as not, and both would
    // ring for every alert. Chrome's address looks the same on a phone and
    // a computer, so a computer's Chrome alerts go too, and are switched
    // on again there if wanted
    if (req.body.replaceChrome === true)
      await prisma.pushSubscription.deleteMany({
        where: {
          userId: req.session.userId!,
          endpoint: { startsWith: CHROME_PUSH },
        },
      });
    res.sendStatus(204);
  },
);

// this phone, off (the switch, or signing out). Whoever's it was, and signed
// in or not: the token is the phone's own secret, so only the phone holding
// it asks. A session that lapsed, or the next person signing in on the
// phone, can't otherwise stop the last account's alerts reaching it
pushRouter.post(
  "/device/forget",
  rateLimit({ max: 30, windowMs: 60 * 60_000 }),
  ...phone,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { token } = matchedData(req) as { token: string };
    await prisma.pushSubscription.deleteMany({ where: { endpoint: token } });
    res.sendStatus(204);
  },
);
