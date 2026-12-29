import dotenv from "dotenv";
import { z } from "zod";

// server/.env in development. Tests (Jest sets NODE_ENV=test) never read it,
// so real keys and affiliate IDs can't leak into them
if (process.env.NODE_ENV !== "test") dotenv.config({ quiet: true });

// every setting the server reads, checked once at startup. Optional keys
// switch features on (price providers, affiliate links) when present
const blankToUndefined = (v: unknown) =>
  typeof v === "string" && v.trim() === "" ? undefined : v;
const optional = z.preprocess(blankToUndefined, z.string().trim().optional());

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(8080),
  ENV: z.preprocess(blankToUndefined, z.enum(["DEV", "PROD"]).default("DEV")),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is missing"),
  SECRET: z.string().min(1, "SECRET (the session secret) is missing"),
  CLIENT_URL: optional,
  // the cookie domain in production, so the site and API share the session
  COOKIE_DOMAIN: z.preprocess(
    blankToUndefined,
    z.string().default(".mangatracker.xyz"),
  ),

  // price providers
  SERPAPI_API_KEY: optional,
  SERPAPI_MONTHLY_LIMIT: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().positive().default(250),
  ),
  // Canadian prices: their own switch ("off" turns them off) and their own
  // monthly cap. They use the same SerpApi keys, so each Canadian search also
  // counts against the US allowance: the cap limits how much of it they take.
  // Keep it well under SERPAPI_MONTHLY_LIMIT
  CANADA_PRICES: z.preprocess(
    blankToUndefined,
    z.enum(["on", "off"]).default("on"),
  ),
  // Amazon.ca's Associates tag, separate from the US one
  CANADA_AMAZON_AFFILIATE: optional,
  CANADA_SEARCH_LIMIT: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().nonnegative().default(100),
  ),
  // the shelf tools (shelf value, finishing series, the release calendar)
  // and the deals strip: "off" hides them all (server/src/collector)
  COLLECTOR_TOOLS: z.preprocess(
    blankToUndefined,
    z.enum(["on", "off"]).default("on"),
  ),
  // background pricing of shelf volumes from eBay's free API
  // (collector/filler.ts): on in production unless "off"; "on" runs it
  // anywhere (a laptop shares the eBay keys, so it's off there by default).
  // PRICE_FILL_DAILY: volumes a day, about 2 eBay calls each
  PRICE_FILL: z.preprocess(blankToUndefined, z.enum(["on", "off"]).optional()),
  PRICE_FILL_DAILY: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().nonnegative().default(200),
  ),
  // two parts of the day beside that share, about 2 eBay calls a volume:
  // deals on the Deals page looked at again (daily, so their links stay
  // good), and the volumes readers would buy next, for deals on their own
  // series (collector/filler.ts). BACKGROUND_PACE "slow" doesn't cut them;
  // 0, or a pace of "off", stops them
  PRICE_FILL_DEALS: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().nonnegative().default(60),
  ),
  PRICE_FILL_WANTED: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().nonnegative().default(100),
  ),
  // how hard the background jobs press the stores we're affiliates of (eBay,
  // Books-A-Million through CJ, Better World Books through Impact): "slow"
  // is about a quarter of the calls, "off" none (collector/fillShared.ts
  // storePace). The free catalogs and visitors' own lookups aren't paced
  BACKGROUND_PACE: z.preprocess(
    blankToUndefined,
    z.enum(["normal", "slow", "off"]).default("normal"),
  ),
  // the nightly sweep (collector/sweep.ts): "off" stops it. It runs where
  // the background jobs run (production, or PRICE_FILL=on)
  PRICE_SWEEP: z.preprocess(blankToUndefined, z.enum(["on", "off"]).optional()),
  // the same job's Canadian share: volumes a day looked at on eBay.ca, about
  // 2 eBay calls each (collector/filler.ts fillCanadaOne)
  CANADA_FILL_DAILY: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().nonnegative().default(50),
  ),
  EBAY_CLIENT_ID: optional,
  EBAY_CLIENT_SECRET: optional,
  // calls a day to eBay's Browse API (eBay allows about 5,000); kept under it
  EBAY_DAILY_LIMIT: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().nonnegative().default(4500),
  ),
  WALMART_CONSUMER_ID: optional,
  WALMART_KEY_VERSION: optional,
  WALMART_PRIVATE_KEY: optional,
  // CJ (Commission Junction): Books-A-Million's catalog prices, searched by
  // ISBN. The token from developers.cj.com, our CJ company ID, Books-A-
  // Million's advertiser ID and our website ID (PID, for affiliate links)
  CJ_API_TOKEN: optional,
  CJ_COMPANY_ID: optional,
  CJ_BAM_ID: optional,
  CJ_WEBSITE_ID: optional,
  // calls a day to CJ's product search; kept well under what CJ allows
  CJ_DAILY_LIMIT: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().nonnegative().default(2000),
  ),
  // Books-A-Million's own background share of that (collector/
  // newPriceFiller.ts): volumes a day, one lookup each
  BAM_FILL_DAILY: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().nonnegative().default(400),
  ),
  // "How was vol. 9?" on a series' page comes out at most once in this many
  // days per reader (reviews/reviews.ts askAboutFinishedVolume); 0 asks
  // every time a volume is finished
  RATE_ASK_EVERY_DAYS: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().nonnegative().default(30),
  ),
  KEEPA_API_KEY: optional,
  GOOGLE_BOOKS_API_KEY: optional,
  // MyAnimeList's official API, for series scores: the app's client ID
  // (myanimelist.net/apiconfig). The secret isn't used
  MAL_CLIENT_ID: optional,
  // Hardcover's API, for volume covers Open Library hasn't got
  // (prices/sources/hardcover.ts): a token from hardcover.app/account/api,
  // written without "Bearer". Free plan: 5,000 calls a day. Without it,
  // Hardcover is skipped
  HARDCOVER_TOKEN: optional,
  // "anilist": the server as before Hardcover and MangaBaka (AniList alone
  // for series, Open Library then Google for covers). Unset: AniList first,
  // MangaBaka as its backup, Hardcover before Google (prices/seriesSources.ts).
  // The browser's own MangaBaka backup (client lib/anilist.ts) isn't covered:
  // it only steps in when AniList can't be asked
  SERIES_SOURCE: optional,
  // the anime pictures on After the anime pages (prices/animeBanners.ts):
  // "on" (unset) Kitsu's full-size picture first, then AniList's banner;
  // "anilist" AniList's only; "off" none anywhere. Takes effect at once, for
  // pages and the banner route, without an app release: the answer to a
  // rights holder's complaint, or a store asking for permission
  ANIME_BANNERS: z.preprocess(
    blankToUndefined,
    z.enum(["on", "anilist", "off"]).default("on"),
  ),
  // Cloudflare Turnstile's secret: live price checks only for people
  TURNSTILE_SECRET_KEY: optional,
  // The phone apps' stand-in for Turnstile (app/appPass.ts): signs the
  // challenges and the hour-long passes an app earns by proving it's the
  // real app on a real phone. Any long random string. Without it, no passes
  APP_PASS_SECRET: optional,
  // Google Play Integrity, for the Android app's proof: the service
  // account key (play-integrity-server in Google Cloud project 788599309893)
  // as its JSON text (Railway), or the path to its file (a local run)
  PLAY_INTEGRITY_KEY: optional,
  PLAY_INTEGRITY_KEY_FILE: optional,
  // Google Play subscriptions (src/plan/googlePurchases.ts): the service
  // account that may read our app's purchases (Play Console, Users and
  // permissions), as its JSON text or the path to its file. Without
  // either, the Play Integrity account above is used
  GOOGLE_PLAY_KEY: optional,
  GOOGLE_PLAY_KEY_FILE: optional,
  // Google Play's notifications (Real-time developer notifications, pushed
  // by Cloud Pub/Sub to /api/google/notifications?token=...): the secret in
  // that push address, any long random string. Without it the address is
  // off. GOOGLE_RTDN_SUBSCRIPTION, when set, is the one Pub/Sub
  // subscription a push may come from (projects/<id>/subscriptions/<name>)
  GOOGLE_RTDN_TOKEN: optional,
  GOOGLE_RTDN_SUBSCRIPTION: optional,

  // Open Library allows 3 requests a second instead of 1 with a contact email
  EMAIL_FOR_OPEN_LIB: optional,
  // Penguin Random House's title API (developer.penguinrandomhouse.com,
  // Resources API v2): release days of the books it sells (Kodansha, Dark
  // Horse...). Without it they're not asked (prices/sources/penguin.ts)
  PENGUIN_KEY: optional,

  // the one account that may review readers' corrections (after the anime)
  ADMIN_USERNAME: optional,

  // Signing in with Apple (src/auth/appleSignIn.ts): the iPhone app's
  // bundle IDs an identity token may be made out to, comma-separated
  APPLE_BUNDLE_IDS: z.preprocess(
    blankToUndefined,
    z.string().default("xyz.mangatracker.app,xyz.mangatracker.app.rn"),
  ),
  // Revoking Sign in with Apple when an account is deleted (Apple asks it of
  // apps; src/auth/appleRevoke.ts): the team ID, and a Sign in with Apple
  // key (Apple Developer, Keys) as its ID and its .p8 file's text. Without
  // them nothing is revoked, and everything else works as before
  APPLE_TEAM_ID: z.preprocess(
    blankToUndefined,
    z.string().default("84JH94RQR3"),
  ),
  APPLE_SIGNIN_KEY_ID: optional,
  APPLE_SIGNIN_KEY: optional,
  // the website's Services ID (Apple Developer, Identifiers), the only one a
  // token from the website's "Continue with Apple" may be made out to
  APPLE_WEB_ID: z.preprocess(
    blankToUndefined,
    z.string().default("xyz.mangatracker.web"),
  ),

  // The Collector tier (src/plan/): where its limits are switched on, as a
  // list of "ios", "android", "web". Empty (the default): nowhere, and
  // every account has everything. "ios" alone is the iPhone-first launch
  COLLECTOR_LIMITS_ON: optional,
  // accounts made from this day on ("2027-01-15", Pacific) have a free shelf
  // of 25 series; earlier ones keep 100. Empty: everyone has 100
  FREE_SHELF_25_FROM: optional,
  // the app's Apple ID number (App Store Connect, App Information): needed
  // to check purchases made in the live App Store
  APPLE_APP_ID: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().positive().optional(),
  ),

  // affiliate programs
  AMAZON_ASSOCIATE_TAG: optional,
  BOOKSHOP_AFFILIATE_ID: optional,
  EBAY_CAMPAIGN_ID: optional,
  WALMART_AFFILIATE: optional,
  // our impact.com tracking link for Better World Books, in full:
  // https://betterworldbooks.pxf.io/c/<account>/<ad>/<campaign>
  BETTER_WORLD_BOOKS_LINK: optional,
  // impact.com's partner API, for Better World Books' prices: the account's
  // SID and an access token with the Catalogs scope
  IMPACT_ACCOUNT_SID: optional,
  IMPACT_AUTH_TOKEN: optional,

  // smtp
  SMTP_USER: optional,
  SMTP_PASS: optional,
  // Resend's webhook signing secret ("whsec_..."): with it, bounces and
  // spam complaints stop the weekly email to that address
  // (digest/emailEvents.ts)
  RESEND_WEBHOOK_SECRET: optional,
  // The weekly email (src/digest/). EMAIL_DIGEST=off stops it being sent;
  // DIGEST_PER_RUN is the most that go out in one hourly run. API_URL is
  // this server's own public address (https://api.mangatracker.xyz): with
  // it each email carries the one-click unsubscribe header inboxes look for
  EMAIL_DIGEST: optional,
  // the most weekly emails a day (UTC): Resend's free plan takes 100 emails
  // a day in all, and confirm and reset emails need room too
  DIGEST_PER_DAY: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().nonnegative().default(80),
  ),
  DIGEST_PER_RUN: z.preprocess(
    blankToUndefined,
    // (all go out on the weekend now: digestSender.ts)
    z.coerce.number().int().nonnegative().default(60),
  ),
  API_URL: optional,
  // Signing in with Google (src/auth/googleSignIn.ts): the OAuth client ID
  // made in Google Cloud (Google Auth Platform, Clients, a Web application).
  // Not a secret: every page with a Google button shows it. Its client
  // secret is never needed here
  GOOGLE_CLIENT_ID: z.preprocess(
    blankToUndefined,
    z
      .string()
      .trim()
      .default(
        "552457597915-mqhe0847l0rs50bfhk27bclo3f76ir4v.apps.googleusercontent.com",
      ),
  ),
  // Alerts on readers' phones (src/push/). The key pair is made once
  // (npx web-push generate-vapid-keys, or the app's own generateVAPIDKeys)
  // and never changed: changing it ends every device's alerts. The subject
  // is how push services can reach us: the site's address will do. No pair:
  // no alerts, and the setting doesn't show. PUSH_ALERTS=off stops sending
  VAPID_PUBLIC_KEY: optional,
  VAPID_PRIVATE_KEY: optional,
  VAPID_SUBJECT: optional,
  PUSH_ALERTS: optional,
  PUSH_PER_RUN: z.preprocess(
    blankToUndefined,
    z.coerce.number().int().nonnegative().default(100),
  ),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const problems = parsed.error.issues
    .map((i) => `  ${i.path.join(".")}: ${i.message}`)
    .join("\n");
  throw new Error(`Server settings are missing or wrong:\n${problems}`);
}

type Config = z.infer<typeof schema>;
const config: Config = parsed.data;
if (Boolean(config.SMTP_USER) !== Boolean(config.SMTP_PASS)) {
  throw new Error(
    `SMTP_USER is ${config.SMTP_USER ? `configured` : `no configured`} & SMTP_PASS is ${config.SMTP_PASS ? `configured` : `not configured`} `,
  );
}
export const isProd = config.ENV === "PROD";
// Railway's production without ENV=PROD would run with a cookie sent over
// plain http and the test limits: said loudly at every start
if (!isProd && process.env.RAILWAY_ENVIRONMENT_NAME === "production")
  console.error(
    "WARNING: running on Railway's production without ENV=PROD: insecure cookies and test limits are on. Set ENV=PROD.",
  );

// The session secret, split: SECRET may be "new,old" while a new one settles
// in. The first signs new cookies; every one is still read, so changing it
// signs nobody out. The whole text is read too: a server from before this
// split, started with "new,old" set, signed cookies with all of it. On the
// live site the signing one must be long, or a reader could guess it from
// their own cookie
const SHORTEST_LIVE_SECRET = 32;
export function secretsFrom(value: string, live: boolean): string[] {
  const secrets = value
    .split(",")
    .map((secret) => secret.trim())
    .filter(Boolean);
  if (secrets.length === 0) throw new Error("SECRET is empty");
  if (live && secrets[0]!.length < SHORTEST_LIVE_SECRET) {
    throw new Error(
      `SECRET must start with one of at least ${SHORTEST_LIVE_SECRET} characters (openssl rand -hex 32)`,
    );
  }
  return value.includes(",") ? [...secrets, value] : secrets;
}
export const sessionSecrets = secretsFrom(config.SECRET, isProd);

export default config;
