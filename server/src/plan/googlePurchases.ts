// Collector bought through Google Play. The Android app hands over the
// purchase token Play gave it; we ask Google itself what that token is (our
// app, our "collector" subscription, its state and end) before the plan
// changes, and acknowledge it (Google refunds one left unacknowledged for
// three days). Renewals, cancellations and refunds arrive later as Google's
// Real-time developer notifications (Cloud Pub/Sub), which only name a
// token: each is asked about again, never trusted as it came. A plan near
// its end is also asked about when the app reads it, so a renewal lands
// even if a notification never does. When Google says a subscription has
// ended, only what Google gave ends: a plan the App Store pays for stays.
import { Prisma } from "../../generated/prisma/client.js";
import { GoogleAuth } from "google-auth-library";
import config from "../config/config.js";
import { prisma } from "../config/prisma.js";
import { PACKAGES } from "../appPass/playIntegrity.js";

// the subscription sold on Play (Play Console, Subscriptions); its base
// plans "monthly" and "yearly" are our collector.monthly and collector.yearly
const COLLECTOR_SUBSCRIPTION = "collector";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

// what Google answers about a purchase token (SubscriptionPurchaseV2), the
// parts we read
export type GoogleSubscription = {
  subscriptionState?: string;
  acknowledgementState?: string;
  // the token this one replaced: an upgrade, a downgrade, a resubscribe
  linkedPurchaseToken?: string;
  // present for a licence tester's purchase; those count the same
  testPurchase?: object;
  lineItems?: {
    productId?: string;
    expiryTime?: string;
    autoRenewingPlan?: { autoRenewEnabled?: boolean };
    offerDetails?: { basePlanId?: string };
  }[];
};

// the service account that reads purchases: its own key when set, else the
// Play Integrity one (the same account, given Play billing permissions)
let auth: GoogleAuth | null = null;
function googleAuth() {
  if (auth) return auth;
  const scopes = ["https://www.googleapis.com/auth/androidpublisher"];
  const key = config.GOOGLE_PLAY_KEY ?? config.PLAY_INTEGRITY_KEY;
  const keyFile = config.GOOGLE_PLAY_KEY_FILE ?? config.PLAY_INTEGRITY_KEY_FILE;
  if (key) auth = new GoogleAuth({ credentials: JSON.parse(key), scopes });
  else if (keyFile) auth = new GoogleAuth({ keyFile, scopes });
  return auth;
}

// the HTTP status of a failed request to Google, when it got that far
const statusOf = (e: unknown) =>
  (e as { response?: { status?: number } })?.response?.status;

// Google's answer about a token for one of our packages, or null when that
// package doesn't know it. Throws when Google can't be asked
async function askGoogle(packageName: string, token: string) {
  const authorized = googleAuth();
  if (!authorized) throw new Error("Google Play purchases aren't set up");
  const client = await authorized.getClient();
  try {
    const res = await client.request<GoogleSubscription>({
      url:
        `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/` +
        `${packageName}/purchases/subscriptionsv2/tokens/${encodeURIComponent(token)}`,
      method: "GET",
      timeout: 8000,
    });
    return res.data;
  } catch (e) {
    // an unknown token, a broken one, or one long expired
    const status = statusOf(e);
    if (status === 400 || status === 404 || status === 410) return null;
    throw e;
  }
}

// Google's answer about a token: the Play build first, then (a local run)
// a development build's. Null when neither knows it
async function subscription(token: string) {
  for (const packageName of PACKAGES) {
    const found = await askGoogle(packageName, token);
    if (found) return found;
  }
  return null;
}

// Tells Google we've given what was bought, for one of our packages. False
// when that package doesn't know the token. Throws when Google can't be asked
async function acknowledgeFor(packageName: string, token: string) {
  const authorized = googleAuth();
  if (!authorized) throw new Error("Google Play purchases aren't set up");
  const client = await authorized.getClient();
  try {
    await client.request({
      url:
        `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/` +
        `${packageName}/purchases/subscriptions/${COLLECTOR_SUBSCRIPTION}/tokens/` +
        `${encodeURIComponent(token)}:acknowledge`,
      method: "POST",
      data: {},
      timeout: 8000,
    });
    return true;
  } catch (e) {
    const status = statusOf(e);
    if (status === 400 || status === 404 || status === 410) return false;
    throw e;
  }
}

// Acknowledges a purchase: the Play build first, then (a local run) a
// development build's
async function acknowledge(token: string) {
  for (const packageName of PACKAGES) {
    if (await acknowledgeFor(packageName, token)) return;
  }
}

// the calls to Google, in one object so the tests can stand in for them
export const googlePlay = { subscription, acknowledge };

// the "collector" line item that runs longest, or null when there's none
function latestCollectorItem(sub: GoogleSubscription) {
  const items = (sub.lineItems ?? []).filter(
    (item) => item.productId === COLLECTOR_SUBSCRIPTION && item.expiryTime,
  );
  let latest = null;
  for (const item of items) {
    if (
      !latest ||
      Date.parse(item.expiryTime!) > Date.parse(latest.expiryTime!)
    )
      latest = item;
  }
  return latest;
}

// What a subscription means for the plan: paid until when, whether it
// renews, which product; or null when it isn't Collector or isn't paid
// for (yet). An ended one (expired, on hold after a failed payment, or
// refunded) ends the plan now
export function planFromGoogle(
  sub: GoogleSubscription,
  { now = new Date(), refunded = false } = {},
) {
  const item = latestCollectorItem(sub);
  if (!item) return null;
  const state = sub.subscriptionState;
  const ended =
    refunded ||
    state === "SUBSCRIPTION_STATE_EXPIRED" ||
    state === "SUBSCRIPTION_STATE_ON_HOLD";
  const paid =
    state === "SUBSCRIPTION_STATE_ACTIVE" ||
    state === "SUBSCRIPTION_STATE_IN_GRACE_PERIOD" ||
    state === "SUBSCRIPTION_STATE_CANCELED";
  // paused, pending payment, a pending purchase called off: nothing paid
  if (!ended && !paid) return null;
  // in the grace period Play is still trying their card: it renews
  const renewing =
    state === "SUBSCRIPTION_STATE_ACTIVE" ||
    state === "SUBSCRIPTION_STATE_IN_GRACE_PERIOD";
  const renews = renewing && item.autoRenewingPlan?.autoRenewEnabled !== false;
  return {
    until: ended ? now : new Date(item.expiryTime!),
    product: `collector.${item.offerDetails?.basePlanId ?? "monthly"}`,
    renews: ended ? false : renews,
    ended,
    // a card that failed, which they may still put right: it can come back
    onHold: !refunded && state === "SUBSCRIPTION_STATE_ON_HOLD",
    linkedToken: sub.linkedPurchaseToken ?? null,
  };
}
type GooglePlan = NonNullable<ReturnType<typeof planFromGoogle>>;

// the account holding this token, or else the one holding the token it
// replaced (an upgrade or a resubscribe gives a new token)
async function holderOf(token: string, linkedToken: string | null) {
  const holder = await prisma.user.findUnique({
    where: { googlePurchaseToken: token },
    select: { id: true, planUntil: true },
  });
  if (holder || !linkedToken) return holder;
  return prisma.user.findUnique({
    where: { googlePurchaseToken: linkedToken },
    select: { id: true, planUntil: true },
  });
}

// Says in the log when a subscription moves from one account to another,
// so a question about a plan that went can be answered later
async function logMoves(userId: number, tokens: string[]) {
  const others = await prisma.user.findMany({
    where: { googlePurchaseToken: { in: tokens }, id: { not: userId } },
    select: { id: true },
  });
  for (const other of others)
    console.warn(
      `Google Play subscription moved from user ${other.id} to user ${userId}`,
    );
}

// The plan's new end, written to an account. The subscription follows the
// Google account that pays: bought or restored on another of our accounts,
// it moves there, and the token it replaced goes with it
async function setGooglePlan(userId: number, token: string, plan: GooglePlan) {
  const tokens = plan.linkedToken ? [token, plan.linkedToken] : [token];
  // the end only moves on: an older answer never takes back time a renewal
  // gave
  const known = await holderOf(token, plan.linkedToken);
  const kept = known?.id === userId ? known.planUntil : null;
  const until = kept && kept > plan.until ? kept : plan.until;
  await logMoves(userId, tokens);
  const elsewhere = {
    googlePurchaseToken: { in: tokens },
    id: { not: userId },
  };
  await prisma.$transaction([
    // other accounts holding it lose it; an early member stays one, and
    // one the App Store pays for now keeps Apple's end (and no more)
    prisma.user.updateMany({
      where: { ...elsewhere, plan: "collector", ...appleNotPaying() },
      data: { plan: "free" },
    }),
    prisma.user.updateMany({
      where: { ...elsewhere, ...appleNotPaying() },
      data: { planUntil: null },
    }),
    prisma.$executeRaw`UPDATE users SET plan_until = apple_until
      WHERE google_purchase_token IN (${Prisma.join(tokens)})
        AND id <> ${userId} AND apple_until > now()`,
    prisma.user.updateMany({
      where: elsewhere,
      data: { googlePurchaseToken: null, googleProduct: null },
    }),
    prisma.user.update({
      where: { id: userId },
      data: {
        googlePurchaseToken: token,
        googleProduct: plan.product,
        planUntil: until,
        planRenews: plan.renews,
        googleCheckedAt: new Date(),
      },
    }),
    // the day they first became a Collector, kept from then on
    prisma.user.updateMany({
      where: { id: userId, collectorSince: null },
      data: { collectorSince: new Date() },
    }),
    // an early member stays one: they never lose what they had
    prisma.user.updateMany({
      where: { id: userId, plan: { not: "early" } },
      data: { plan: "collector" },
    }),
  ]);
}

// Google said the subscription is over (expired, refunded, or a token it no
// longer knows). The account lets go of the token, so it's never asked about
// again, and the plan ends now, unless the App Store pays for it: then that
// plan's end and renewal are left as they are. `onHold`: the plan ends the
// same, but the token is kept, so Google's word that the card works again
// finds the account. Let go, they went on paying without Premium
// the App Store isn't paying for this account now
const appleNotPaying = () => ({
  OR: [{ appleUntil: null }, { appleUntil: { lte: new Date() } }],
});

async function endGooglePlan(userId: number, { onHold = false } = {}) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { appleSubscription: true, appleUntil: true },
  });
  // the App Store still paying: its end, never Google's longer one
  const applePays = Boolean(
    user?.appleSubscription && user.appleUntil && user.appleUntil > new Date(),
  );
  const ending = applePays
    ? { planUntil: user!.appleUntil }
    : { planUntil: new Date(), planRenews: false };
  await prisma.user.update({
    where: { id: userId },
    data: {
      ...(onHold ? {} : { googlePurchaseToken: null, googleProduct: null }),
      googleCheckedAt: new Date(),
      ...ending,
    },
  });
}

// Google refunds a purchase left unacknowledged for three days. Best
// effort: a failure is logged, and the next check tries again
async function acknowledgeIfNeeded(sub: GoogleSubscription, token: string) {
  if (sub.subscriptionState !== "SUBSCRIPTION_STATE_ACTIVE") return;
  if (sub.acknowledgementState === "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED") return;
  try {
    await googlePlay.acknowledge(token);
  } catch (e) {
    console.error("Google Play acknowledge", e);
  }
}

// What Google says now about the token an account holds, applied: paid
// time moves the plan on, an end ends Google's part, and a paused or
// pending one changes nothing
async function applyAnswer(
  userId: number,
  token: string,
  sub: GoogleSubscription | null,
  refunded = false,
) {
  if (!sub) return endGooglePlan(userId);
  const plan = planFromGoogle(sub, { refunded });
  if (!plan) return;
  if (plan.ended) return endGooglePlan(userId, plan);
  await acknowledgeIfNeeded(sub, token);
  await setGooglePlan(userId, token, plan);
}

// A purchase or a restore from the app. The plan's new end, or null when
// Google doesn't vouch for it, it isn't Collector, or it has ended.
// Throws when Google can't be asked
export async function applyGooglePurchase(userId: number, token: string) {
  // a refunded purchase is never taken again, whatever Google says of it
  if (await prisma.googleRefund.findUnique({ where: { token } })) return null;
  const sub = await googlePlay.subscription(token);
  const plan = sub && planFromGoogle(sub);
  if (!sub || !plan || plan.ended) return null;
  await acknowledgeIfNeeded(sub, token);
  await setGooglePlan(userId, token, plan);
  return plan.until;
}

// Claims this hour's check of an account's Google plan: true when it has a
// Play subscription that ends within a day or has ended, and Google wasn't
// asked about it in the last hour. Claimed in one write, so two reads at
// once ask only once
async function claimCheck(userId: number, now = Date.now()) {
  const claimed = await prisma.user.updateMany({
    where: {
      id: userId,
      googlePurchaseToken: { not: null },
      OR: [{ planUntil: null }, { planUntil: { lt: new Date(now + DAY_MS) } }],
      AND: {
        OR: [
          { googleCheckedAt: null },
          { googleCheckedAt: { lt: new Date(now - HOUR_MS) } },
        ],
      },
    },
    data: { googleCheckedAt: new Date(now) },
  });
  return claimed.count > 0;
}

// When the app reads the plan: a Google plan about to end, or ended, is
// asked about again (at most once an hour), so a renewal lands even if
// Google's notification never did. An account without a Play token is
// never asked about. Never throws: a problem is logged and the plan read
// as it is
export async function refreshGoogle(userId: number) {
  try {
    if (!(await claimCheck(userId))) return;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { googlePurchaseToken: true },
    });
    const token = user?.googlePurchaseToken;
    if (!token) return;
    await applyAnswer(userId, token, await googlePlay.subscription(token));
  } catch (e) {
    console.error("Google Play recheck", e);
  }
}

// what a Pub/Sub push from Google says, the parts we read
type GoogleNotification = {
  packageName?: string;
  subscriptionNotification?: { purchaseToken?: string };
  voidedPurchaseNotification?: { purchaseToken?: string };
  testNotification?: object;
};

// A Pub/Sub push body ({ message: { data } }, data base64 JSON) read, or
// null when it isn't one
export function readNotification(body: unknown): GoogleNotification | null {
  const data = (body as { message?: { data?: unknown } })?.message?.data;
  if (typeof data !== "string" || data.length > 20_000) return null;
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(data, "base64").toString("utf8"),
    );
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as GoogleNotification;
  } catch {
    return null;
  }
}

// Whether a push is from our own Pub/Sub subscription and about our app,
// for the parts that say
function isOurs(body: unknown, notification: GoogleNotification) {
  const from = (body as { subscription?: unknown })?.subscription;
  const wanted = config.GOOGLE_RTDN_SUBSCRIPTION;
  if (wanted && from !== undefined && from !== wanted) return false;
  const app = notification.packageName;
  return app === undefined || PACKAGES.includes(app);
}

// A notification from Google: a renewal, a cancel, an expiry, a refund.
// Only its token is used: Google is asked what that token is now, and the
// answer goes to the account holding it (or the token it replaced). A
// refund (a voided purchase) ends the plan now. True when it was applied,
// or was Play Console's test message. Throws when Google or the database
// can't be reached, so Pub/Sub sends it again
export async function applyGoogleNotification(body: unknown) {
  const notification = readNotification(body);
  if (!notification || !isOurs(body, notification)) return false;
  if (notification.testNotification) return true;
  const voided = notification.voidedPurchaseNotification?.purchaseToken;
  const token = notification.subscriptionNotification?.purchaseToken ?? voided;
  if (typeof token !== "string" || token.length > 512) return false;
  const sub = await googlePlay.subscription(token);
  const holder = await holderOf(token, sub?.linkedPurchaseToken ?? null);
  if (token === voided)
    await prisma.googleRefund.upsert({
      where: { token },
      create: { token },
      update: {},
    });
  if (!holder) return false;
  await applyAnswer(holder.id, token, sub, token === voided);
  return true;
}

export const googlePurchases = {
  applyGooglePurchase,
  applyGoogleNotification,
  refreshGoogle,
};
