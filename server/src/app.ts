// The Express app: middleware, sessions and routers. Kept apart from
// server.ts (which only listens) so tests can import it with supertest.
//
//   request ─> helmet ─> cors ─> session ─> body parsers ─> router ─> errorHandler
import { regionOf } from "./util/region.js";
import { resendEvents } from "./digest/emailEvents.js";
import { appPassRouter } from "./appPass/appPassRoutes.js";
import express from "express";
import { appleRouter } from "./plan/appleRouter.js";
import { googleRouter } from "./plan/googleRouter.js";
import cors from "cors";
import helmet from "helmet";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import config, { isProd, sessionSecrets } from "./config/config.js";
import { pool } from "./config/prisma.js";
import { authRouter, prefsRouter } from "./routes/authRouter.js";
import {
  accountRouter,
  emailRouter,
  shareRouter,
} from "./routes/accountRouter.js";
import { pushRouter } from "./push/pushRoutes.js";
import { mangaRouter } from "./routes/mangaRouter.js";
import { pricesRouter } from "./routes/pricesRouter.js";
import { markCrawlerVisits } from "./prices/crawlerVisit.js";
import { ownerRouter } from "./owner/ownerRouter.js";
import { siteRouter } from "./owner/siteRouter.js";
import { readOnlyMode } from "./owner/readOnlyMode.js";
import { enforceStanding } from "./owner/standing.js";
import { afterAnimeRouter } from "./routes/afterAnimeRouter.js";
import { editionsRouter } from "./routes/editionsRouter.js";
import { reviewsRouter } from "./routes/reviewsRouter.js";
import { toBuyRouter } from "./routes/toBuyRouter.js";
import { seoRouter } from "./routes/seoRouter.js";
import { collectorRouter } from "./collector/router.js";
import { historyRouter } from "./history/yearRouter.js";
import { followRoutes, friendsRouter } from "./friends/friends.js";
import { blocksRouter } from "./blocks/blocks.js";
import { statsRouter } from "./stats/statsRouter.js";
import { errorHandler } from "./middlewares/errorHandler.js";

export const app = express();

app.disable("x-powered-by");
// Railway's proxy terminates https; trust it so secure cookies work. (The
// reader's own address, behind Cloudflare too, is util/clientIp.ts)
app.set("trust proxy", 1);

// the site loads cover images from this API on another subdomain
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

app.use(
  cors({
    // only the site may call us with cookies
    origin: config.CLIENT_URL ? [config.CLIENT_URL] : false,
    credentials: true,
    // the owner area's "which log line did that write" (owner/ownerRouter.ts)
    exposedHeaders: ["X-Owner-Line"],
  }),
);

// Resend's notices about sent email (digest/emailEvents.ts): signed over the
// body exactly as sent, so read raw, before the JSON parser and sessions
app.post(
  "/api/email/events",
  express.raw({ type: "application/json", limit: "256kb" }),
  resendEvents,
);

const PgStore = connectPgSimple(session);
app.use(
  session({
    store: new PgStore({ pool, tableName: "session" }),
    secret: sessionSecrets,
    resave: false,
    saveUninitialized: false,
    cookie: {
      // a month, from the last day they came: /api/auth/me starts it again
      // (authController.ts me). Not `rolling`, which would put the cookie on
      // every answer, the public ones a shared cache keeps too
      maxAge: 1000 * 60 * 60 * 24 * 30,
      httpOnly: true,
      secure: isProd,
      // the site and API are subdomains of one site, which Lax still sends to,
      // while another site's form or script can't sign in, out or add as them
      sameSite: "lax",
      // only scoped to the real domain in prod; browsers drop it on localhost
      ...(isProd && { domain: config.COOKIE_DOMAIN }),
    },
  }),
);

// JSON only: the site never posts forms, and a form from another site is the
// one kind of cross-site request a browser sends without asking us first
app.use(express.json({ limit: "512kb" }));

// up, with its database answering: an uptime check that asks this hears of
// either going
app.get("/api/health", async (_req, res) => {
  const ok = await Promise.race([
    pool.query("SELECT 1").then(
      () => true,
      () => false,
    ),
    new Promise<boolean>((done) => setTimeout(done, 3000, false).unref()),
  ]);
  res
    .status(ok ? 200 : 503)
    .set("Cache-Control", "no-store")
    .json({ ok });
});
// a search engine gets saved answers, never a catalog lookup (crawlerVisit.ts)
// a suspended or closing account's session ends on its next request
app.use(enforceStanding);
app.use(markCrawlerVisits);
// maintenance: readers look but don't change (owner/readOnlyMode.ts)
app.use(readOnlyMode);
app.use("/api/auth", authRouter);
app.use("/api/prefs", prefsRouter);
// where a visitor is, for the shelf-only question (util/region.ts)
app.get("/api/region", (req, res) => {
  res.set("Cache-Control", "private, no-store").json(regionOf(req));
});
app.use("/api/account", accountRouter);
app.use("/api/share", followRoutes);
app.use("/api/share", shareRouter);
app.use("/api/friends", friendsRouter);
app.use("/api/blocks", blocksRouter);
app.use("/api/email", emailRouter);
app.use("/api/push", pushRouter);
app.use("/api/manga", mangaRouter);
app.use("/api/prices", pricesRouter);
// a phone app's pass, its stand-in for Turnstile (appPass/)
app.use("/api/app", appPassRouter);
app.use("/api/after-anime", afterAnimeRouter);
app.use("/api/editions", editionsRouter);
app.use("/api/reviews", reviewsRouter);
// the owner area (src/owner/): its log, roles, and the changes it makes
app.use("/api/owner", ownerRouter);
app.use("/api/site", siteRouter);
app.use("/api/to-buy", toBuyRouter);
app.use("/api/collector", collectorRouter);
app.use("/api/apple", appleRouter);
app.use("/api/google", googleRouter);
app.use("/api/history", historyRouter);
app.use("/api/stats", statsRouter);
app.use("/", seoRouter);

app.use((_req, res) => {
  res.status(404).json({ error: [{ msg: "Not found" }] });
});
app.use(errorHandler);
