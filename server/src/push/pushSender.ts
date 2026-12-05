// Sends alerts to readers' phones: once an hour it looks at each reader with
// a device switched on who's awake (9am to 8pm their time: readerTime.ts),
// and sends what's new for them (pushRules.ts) to every device of theirs, as
// one alert a day. Each thing once: its items go in digest_items, as the
// weekly email's do. A price they named goes at once (alertNamedPrices).
//
// Runs on the live site only, unless PUSH_ALERTS=on; PUSH_ALERTS=off stops
// it anywhere. Browsers are sent to only with the VAPID key pair
// (config.ts); the phone app's devices go through Expo (expoPush.ts).
import { oneAtATime } from "../util/oneAtATime.js";
import * as webPush from "web-push";
import config from "../config/config.js";
import { prisma } from "../config/prisma.js";
import { startEvery, triedLately } from "../collector/fillShared.js";
import { newsFor, PUSH_PREFIX } from "../digest/digestData.js";
import type { Prefs } from "../models/userQueries.js";
import {
  expoTokensGone,
  isExpoToken,
  sendToExpo,
  type ExpoGone,
  type ExpoSend,
} from "./expoPush.js";
import {
  alertedToday,
  alertsFrom,
  batchKey,
  batchOf,
  payloadOf,
  preorderKey,
  PREORDERS_SEEN,
  targetAlert,
  targetHits,
  wantedKinds,
  withoutTold,
  type Alert,
  type TargetItem,
} from "./pushRules.js";
import { DROP_AGAIN_DAYS } from "../digest/digestRules.js";
import { getCheapestCopies } from "../models/priceHistory.js";
import { shopName } from "../prices/volumeNames.js";
import { isAwake, readerClock } from "./readerTime.js";

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;
// an alert the phone hasn't picked up in a day isn't news any more
const KEEP_FOR_SECONDS = 24 * 60 * 60;

// The key pair, given to the push library: false when there's none, or
// it's wrong (the library checks it; a wrong one is said once in the log,
// and alerts stay off, rather than failing on every run)
let keysFor: string | null = null;
let keysGood = false;
export function pushKeysSet() {
  const pair = `${config.VAPID_PUBLIC_KEY ?? ""}|${config.VAPID_PRIVATE_KEY ?? ""}`;
  if (pair === keysFor) return keysGood;
  keysFor = pair;
  keysGood = false;
  if (!config.VAPID_PUBLIC_KEY || !config.VAPID_PRIVATE_KEY) return false;
  try {
    webPush.setVapidDetails(
      config.VAPID_SUBJECT ?? "https://mangatracker.xyz",
      config.VAPID_PUBLIC_KEY,
      config.VAPID_PRIVATE_KEY,
    );
    keysGood = true;
  } catch (e) {
    console.error("VAPID keys are wrong, so no alerts:", (e as Error).message);
  }
  return keysGood;
}

// the key pair is only the browsers': the phone app's alerts go without it
export const pushSwitchOn = () =>
  config.PUSH_ALERTS !== "off" &&
  (config.PUSH_ALERTS === "on" || config.ENV === "PROD");

type Send = typeof webPush.sendNotification;
const realSend: Send = (subscription, payload, options) =>
  webPush.sendNotification(subscription, payload, options);

// readers with nothing to say, or whose alerts failed: left for a while
const looked = triedLately(3 * HOUR_MS);
export const forgetLookedForAlerts = () => looked.clear();

type Device = {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
  priceChannel: boolean;
};
type Senders = { send: Send; sendExpo: ExpoSend };

// One alert to every device of theirs. Whether any took it, and how many
// devices turned out to be gone (forgotten, and taken out of `devices`)
async function deliver(
  userId: number,
  devices: Device[],
  alert: Alert,
  { send, sendExpo }: Senders,
) {
  let reached = false;
  let gone = 0;
  let failed = 0;
  for (const device of [...devices]) {
    // gone: the address is no good, and the device is forgotten
    const forget = async () => {
      await prisma.pushSubscription
        .delete({ where: { id: device.id } })
        .catch(() => {});
      devices.splice(devices.indexOf(device), 1);
      gone++;
    };
    try {
      if (isExpoToken(device.endpoint)) {
        const answer = await sendExpo(
          device.endpoint,
          alert,
          device.priceChannel,
        );
        if (answer === "gone") await forget();
        else reached = true;
        continue;
      }
      await send(
        {
          endpoint: device.endpoint,
          keys: { p256dh: device.p256dh, auth: device.auth },
        },
        payloadOf(alert),
        { TTL: KEEP_FOR_SECONDS, urgency: "normal", timeout: 10_000 },
      );
      reached = true;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      // the device switched alerts off, or the app was removed: its
      // address is no good, and goes
      if (status === 404 || status === 410) await forget();
      else {
        failed++;
        console.error(`alert for user ${userId} failed:`, status ?? e);
      }
    }
  }
  return { reached, gone, failed };
}

// Takes an alert's items as told, before it's sent, so two servers (or the
// hourly run and a price check) never send the same one. A price is told
// again after a month, as the email's. False when it was told already
async function claim(userId: number, keys: string[], now: Date) {
  const againAfter = new Date(now.getTime() - DROP_AGAIN_DAYS * DAY_MS);
  const [first, ...rest] = keys;
  if (!first) return false;
  const won = await prisma.$executeRaw`
    INSERT INTO digest_items (user_id, item, sent_at)
    VALUES (${userId}, ${first}, ${now})
    ON CONFLICT (user_id, item) DO UPDATE SET sent_at = ${now}
    WHERE digest_items.sent_at < ${againAfter}`;
  if (!won) return false;
  await told(userId, rest, now);
  return true;
}

// its items as told now (the rest of an alert's keys, the day's batch mark)
const told = (userId: number, keys: string[], now: Date) =>
  prisma.$transaction([
    prisma.digestItem.deleteMany({ where: { userId, item: { in: keys } } }),
    prisma.digestItem.createMany({
      data: keys.map((item) => ({ userId, item, sentAt: now })),
    }),
  ]);

// The prices they named that a check has found: each its own alert, at
// once, outside the day's one batch (they asked to hear it). Never at night
// their time (the hourly run sends it in the morning), and only if they
// want price alerts. How many went
async function sendNamedPrices(
  user: { id: number; prefs: unknown },
  devices: Device[],
  targets: TargetItem[],
  now: Date,
  senders: Senders,
) {
  const prefs = (user.prefs ?? {}) as Prefs;
  if (!wantedKinds(prefs).has("prices")) return { sent: 0, gone: 0, failed: 0 };
  if (!isAwake(prefs.timeZone, now)) return { sent: 0, gone: 0, failed: 0 };
  const country = prefs.country === "ca" ? "ca" : "us";
  let sent = 0;
  let gone = 0;
  let failed = 0;
  for (const item of targets) {
    if (!devices.length) break;
    const alert = targetAlert(item, country);
    if (!(await claim(user.id, alert.keys, now))) continue;
    const result = await deliver(user.id, devices, alert, senders);
    gone += result.gone;
    failed += result.failed;
    if (result.reached) sent++;
    // reached nobody: not told, so the next look tries again
    else
      await prisma.digestItem.deleteMany({
        where: { userId: user.id, item: { in: alert.keys } },
      });
  }
  return { sent, gone, failed };
}

// One run: up to `most` alerts sent. What happened comes back, for the log
// and the tests. `send` is the push library's, or a test's
export async function sendDueAlerts(
  now = new Date(),
  most = config.PUSH_PER_RUN,
  send: Send = realSend,
  // the phone app's devices (expoPush.ts)
  sendExpo: ExpoSend = sendToExpo,
  // phones Expo has since said are gone
  expoGone: ExpoGone = expoTokensGone,
) {
  // phones whose app is gone, learned from earlier sends: forgotten before
  // anything is counted as reaching them
  let gone = 0;
  try {
    const tokens = await expoGone(now);
    if (tokens.length)
      gone += (
        await prisma.pushSubscription.deleteMany({
          where: { endpoint: { in: tokens } },
        })
      ).count;
  } catch (e) {
    console.error("Expo receipts failed:", (e as Error).message);
  }
  const byUser = await devicesByReader();
  const senders = { send, sendExpo };
  let sent = 0;
  let failed = 0;
  for (const { user, devices } of byUser.values()) {
    if (sent >= most) break;
    const prefs = (user.prefs ?? {}) as Prefs;
    // night where they are: nothing now, they're looked at next hour
    if (!isAwake(prefs.timeZone, now)) continue;
    const key = String(user.id);
    if (!looked.isDue(key, now.getTime())) continue;
    looked.mark(key, now.getTime());

    // one reader's trouble (a database error gathering their news) is
    // logged, and the run goes on to the next reader
    try {
      // their own day: "out today" and the one batch a day are by it
      const today = readerClock(prefs.timeZone, now).day;
      const { alertNews, told: toldBefore } = await newsFor(
        user,
        now,
        true,
        today,
      );
      // what alerts have told them, without the "push:" in front
      const toldByAlert = toldBefore
        .filter((t) => t.item.startsWith(PUSH_PREFIX))
        .map((t) => ({ ...t, item: t.item.slice(PUSH_PREFIX.length) }));
      let news = withoutTold(alertNews, toldByAlert, now);

      // prices they named: at once, whatever the day's batch did
      const named = await sendNamedPrices(
        user,
        devices,
        news.targets,
        now,
        senders,
      );
      sent += named.sent;
      gone += named.gone;
      failed += named.failed;

      // one batch a day: told today, they hear no more until tomorrow
      if (alertedToday(toldByAlert, today)) continue;
      // the first look at their preorders: every one already known is
      // marked as told and none is sent, so nobody opens the app to a pile
      // of old news the day this starts (or the day they switch alerts on)
      if (!toldByAlert.some((t) => t.item === PREORDERS_SEEN)) {
        await prisma.digestItem.createMany({
          data: [PREORDERS_SEEN, ...news.ahead.map(preorderKey)].map(
            (item) => ({
              userId: user.id,
              item: `${PUSH_PREFIX}${item}`,
              // long ago: it never counts as today's batch
              sentAt: new Date(0),
            }),
          ),
          skipDuplicates: true,
        });
        news = { ...news, ahead: [] };
      }
      const country = prefs.country === "ca" ? "ca" : "us";
      const batch = batchOf(
        alertsFrom(news, today, country, now, wantedKinds(prefs)),
      );
      if (!batch || !devices.length) continue;
      const result = await deliver(user.id, devices, batch, senders);
      gone += result.gone;
      failed += result.failed;
      if (!result.reached) continue;
      sent++;
      // told: not sent again (a price again after a month, as the email),
      // and today's batch is done
      await told(
        user.id,
        [...batch.keys, `${PUSH_PREFIX}${batchKey(today)}`],
        now,
      );
    } catch (e) {
      failed++;
      console.error(`alerts for user ${user.id} failed:`, e);
    }
  }
  return { readers: byUser.size, sent, gone, failed };
}

// every reader with a device switched on, with their devices. Browsers need
// the key pair; without it only the app's phones are sent to
async function devicesByReader(userIds?: number[]) {
  const webReady = pushKeysSet();
  const devices = (
    await prisma.pushSubscription.findMany({
      where: userIds ? { userId: { in: userIds } } : {},
      orderBy: { id: "asc" },
      include: { user: { select: { id: true, prefs: true } } },
    })
  ).filter((device) => webReady || isExpoToken(device.endpoint));
  const byUser = new Map<
    number,
    { user: { id: number; prefs: unknown }; devices: Device[] }
  >();
  for (const device of devices) {
    const theirs = byUser.get(device.userId) ?? {
      user: device.user,
      devices: [],
    };
    theirs.devices.push(device);
    byUser.set(device.userId, theirs);
  }
  return byUser;
}

// A price check of this book just finished: anyone who named a price for it
// and has alerts on hears at once if it's now at or under (sendNamedPrices).
// Called after a check is saved (volumeService.ts, canadaPrices.ts); never
// throws
export async function alertNamedPrices(
  isbn13: string,
  country: "us" | "ca",
  now = new Date(),
  send: Send = realSend,
  sendExpo: ExpoSend = sendToExpo,
) {
  if (!pushSwitchOn()) return 0;
  try {
    const watching = await prisma.toBuy.findMany({
      where: { isbn13, alertCents: { not: null } },
      select: { userId: true, addedAt: true, alertCents: true },
    });
    if (!watching.length) return 0;
    const byUser = await devicesByReader(watching.map((w) => w.userId));
    const readers = [...byUser.values()].filter(
      ({ user }) =>
        ((user.prefs as Prefs | null)?.country === "ca" ? "ca" : "us") ===
        country,
    );
    if (!readers.length) return 0;
    const [book, copies] = await Promise.all([
      prisma.book.findUnique({ where: { isbn13 }, select: { title: true } }),
      getCheapestCopies([isbn13], undefined, country),
    ]);
    if (!book) return 0;
    const found = copies.get(isbn13);
    const copyOf = (
      copy: { cents: number; store: string; checkedAt: Date } | null,
    ) =>
      copy
        ? {
            cents: copy.cents,
            store: shopName(copy.store),
            checkedAt: copy.checkedAt,
          }
        : null;
    let sent = 0;
    for (const { user, devices } of readers) {
      const mine = watching.find((w) => w.userId === user.id)!;
      const targets = targetHits(
        [
          {
            isbn13,
            title: book.title,
            addedAt: mine.addedAt,
            published: null,
            alertCents: mine.alertCents,
            new: copyOf(found?.new ?? null),
            used: copyOf(found?.used ?? null),
          },
        ],
        now,
      );
      if (!targets.length) continue;
      sent += (
        await sendNamedPrices(user, devices, targets, now, { send, sendExpo })
      ).sent;
    }
    return sent;
  } catch (e) {
    console.error(`named-price alerts for ${isbn13} failed:`, e);
    return 0;
  }
}

export function startAlertSender() {
  if (!pushSwitchOn()) return;
  startEvery(
    "phone alerts",
    async () => {
      // (each reader only in their own waking hours: readerTime.ts)
      // one server at a time: two would alert the same phones twice
      const result = await oneAtATime(
        "phone-alerts",
        () => sendDueAlerts(),
        // as long as a run may take (each sends at most so many), well
        // under the hour between runs, so two never overlap
        50 * 60_000,
      );
      if (result === "locked") return;
      if (result.sent || result.failed || result.gone)
        console.log(
          `phone alerts: ${result.sent} sent, ${result.failed} failed, ${result.gone} devices gone`,
        );
    },
    { everyMs: HOUR_MS, firstAfterMs: 12 * 60_000 },
  );
}
