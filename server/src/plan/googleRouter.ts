// /api/google: what Google Play sends us (src/plan/googlePurchases.ts)
import { createHash, timingSafeEqual } from "node:crypto";
import { Router, type Request, type Response } from "express";
import config from "../config/config.js";
import { rateLimit } from "../middlewares/rateLimit.js";
import { sendError } from "../middlewares/errorHandler.js";
import { googlePurchases, readNotification } from "./googlePurchases.js";

export const googleRouter = Router();

// Whether the push address's ?token= is our secret. Both are hashed first,
// so the compare takes the same time whatever was sent
function rightToken(sent: unknown, secret: string) {
  if (typeof sent !== "string") return false;
  const hash = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(hash(sent), hash(secret));
}

// Real-time developer notifications, pushed by Cloud Pub/Sub to this
// address with our secret in it: a renewal, a cancel, an expiry, a refund.
// Each names a purchase token, which Google is asked about before anything
// changes. Answered 204 when it's done or isn't ours, or Pub/Sub sends it
// again for days; 500 when Google or the database couldn't be reached, so
// it does send it again. Off (404) until the secret is set. The limit is
// loose: every push comes from Google's servers
googleRouter.post(
  "/notifications",
  rateLimit({ max: 600, windowMs: 60_000 }),
  async (req: Request, res: Response) => {
    const secret = config.GOOGLE_RTDN_TOKEN;
    if (!secret) return sendError(res, 404, "Not found");
    if (!rightToken(req.query.token, secret))
      return sendError(res, 403, "That notification isn't ours.");
    if (!readNotification(req.body))
      return sendError(res, 400, "That notification couldn't be read.");
    try {
      await googlePurchases.applyGoogleNotification(req.body);
    } catch (e) {
      console.error("Google Play notification", e);
      return sendError(res, 500, "That notification couldn't be applied yet.");
    }
    res.sendStatus(204);
  },
);
