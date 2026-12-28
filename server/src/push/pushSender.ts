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
import { isShelfOnly, type Prefs } from "../models/userQueries.js";
import {
  ExpoRefused,
  expoTokensGone,
  isExpoToken,
  sendToExpo,
  type ExpoGone,
  type ExpoSend,
} from "./expoPush.js";
import {
  alertedToday,
  alertFreshSince,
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
  withVia,
} from "./pushRules.js";
import { notePushTrouble } from "./pushTrouble.js";
import { DROP_AGAIN_DAYS } from "../digest/digestRules.js";
import { getCheapestCopies } from "../models/priceHistory.js";
import { shopName } from "../prices/volumeNames.js";
import { isAwake, readerClock, secondsUntilEvening } from "./readerTime.js";

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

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
  mutedReleases: boolean;
  mutedPrices: boolean;
};
type Senders = { send: Send; sendExpo: ExpoSend };

// whether this device shows alerts of this kind: a kind muted in Android's
// settings on a phone isn't sent there (an older build, with no "prices"
// channel, shows prices on "releases"). Known as of the phone's last
// registration (the app tells the server each time it comes to the
// front): a kind muted from the notification shade with the app never
// opened since can still be sent one alert, counted as told
export const deviceShows = (
  device: Pick<Device, "priceChannel" | "mutedReleases" | "mutedPrices">,
  kind: Alert["kind"],
) =>
  kind === "prices" && device.priceChannel
    ? !device.mutedPrices
    : !device.mutedReleases;

// What each device is sent: the alert, or (for the day's batch) the alerts
// it shows made into one. Null: nothing for it
type ForDevice = (device: Device) => Alert | null;

// To every device of theirs, what's for it. The alerts that reached at least
// one device, and how many devices turned out to be gone (forgotten, and
// taken out of `devices`). Kept by a phone that's off until 8pm their time
async function deliver(
  userId: number,
  devices: Device[],
  forDevice: ForDevice,
  { send, sendExpo }: Senders,
  keepForSeconds: number,
) {
  // the items that reached a device that shows them
  const reachedKeys = new Set<string>();
  const took = (alert: Alert) => alert.keys.forEach((k) => reachedKeys.add(k));
  let gone = 0;
  let failed = 0;
  for (const device of [...devices]) {
    const alert = forDevice(device);
    if (!alert) continue;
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
          keepForSeconds,
        );
        if (answer === "gone") await forget();
        else took(alert);
        continue;
      }
      await send(
        {
          endpoint: device.endpoint,
          keys: { p256dh: device.p256dh, auth: device.auth },
        },
        payloadOf(alert),
        { TTL: keepForSeconds, urgency: "normal", timeout: 10_000 },
      );
      took(alert);
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      // the device switched alerts off, or the app was removed: its
      // address is no good, and goes
      if (status === 404 || status === 410) await forget();
      else {
        failed++;
        console.error(`alert for user ${userId} failed:`, status ?? e);
        notePushTrouble(
          isExpoToken(device.endpoint) ? "expo" : "browser",
          e instanceof ExpoRefused
            ? e.code
            : (status ?? (e instanceof Error ? e.name : "unknown")),
        );
      }
    }
  }
  return {
    reached: reachedKeys.size > 0,
    keys: [...reachedKeys],
    gone,
    failed,
  };
}

// Takes one item as told, before it's sent, so two servers (or the hourly
// run and a price check) never send the same thing: an alert's first key,
// or the day's batch. A price is told again after a month, as the email's.
// False when it was told already. (A server stopped between the claim and
// the send, a redeploy mid-send, leaves the claim: that price waits for the
// next month, the day's batch for tomorrow. Rare, and never sent twice)
async function claim(userId: number, item: string, now: Date) {
  const againAfter = new Date(now.getTime() - DROP_AGAIN_DAYS * DAY_MS);
  const won = await prisma.$executeRaw`
    INSERT INTO digest_items (user_id, item, sent_at)
    VALUES (${userId}, ${item}, ${now})
    ON CONFLICT (user_id, item) DO UPDATE SET sent_at = ${now}
    WHERE digest_items.sent_at < ${againAfter}`;
  return won > 0;
}

// a claim given back: it reached nobody, so the next look tries again
// (only this claim: its own time, never one made since)
const unclaim = (userId: number, item: string, now: Date) =>
  prisma.digestItem.deleteMany({ where: { userId, item, sentAt: now } });

// items as told now, once an alert has reached a device (one told already,
// by another alert or another server, just gets the new time)
const told = (userId: number, items: string[], now: Date) =>
  items.length
    ? prisma.$executeRaw`
        INSERT INTO digest_items (user_id, item, sent_at)
        SELECT ${userId}, item, ${now}
        FROM (SELECT DISTINCT unnest(${items}::text[]) AS item) AS items
        ON CONFLICT (user_id, item) DO UPDATE SET sent_at = EXCLUDED.sent_at`
    : Promise.resolve(0);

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
  // nothing now: price alerts switched off, night where they are, or no
  // device that shows them (muted on every phone; delivering would skip
  // each one anyway, this only saves a claim and its undo)
  const quiet =
    !wantedKinds(prefs).has("prices") ||
    !isAwake(prefs.timeZone, now) ||
    !devices.some((d) => deviceShows(d, "prices"));
  if (quiet) return { sent: 0, gone: 0, failed: 0 };
  const keep = secondsUntilEvening(prefs.timeZone, now);
  const country = prefs.country === "ca" ? "ca" : "us";
  let sent = 0;
  let gone = 0;
  let failed = 0;
  for (const item of targets) {
    if (!devices.length) break;
    const alert = targetAlert(item, country);
    // its own key claimed first; the rest (the same book's plain drop) only
    // once it's reached a device, so a failed send leaves them as they were
    const [first, ...rest] = alert.keys;
    if (!first || !(await claim(user.id, first, now))) continue;
    const result = await deliver(
      user.id,
      devices,
      (device) => (deviceShows(device, "prices") ? alert : null),
      senders,
      keep,
    );
    gone += result.gone;
    failed += result.failed;
    // reached nobody: not told, so the next look tries again
    if (!result.reached) {
      await unclaim(user.id, first, now);
      continue;
    }
    sent++;
    await told(user.id, rest, now);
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
    notePushTrouble("expo receipt", "couldn't be read");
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
      const alerts = alertsFrom(
        news,
        today,
        country,
        now,
        wantedKinds(prefs),
        isShelfOnly(prefs),
      );
      if (!alerts.length || !devices.length) continue;
      // no device shows any of it (every kind muted where it's on): nothing
      // to claim, it waits for an unmute
      const shown = devices.some((device) =>
        alerts.some((alert) => deviceShows(device, alert.kind)),
      );
      if (!shown) continue;
      // today's batch marked before it's sent, as the weekly email is: two
      // servers never both send it, and a note that fails after sending
      // can't send it again
      const batchItem = `${PUSH_PREFIX}${batchKey(today)}`;
      if (!(await claim(user.id, batchItem, now))) continue;
      // each device its own one alert, of the kinds it shows: a kind muted
      // on a phone isn't told there, and isn't used up unless another
      // device showed it
      const result = await deliver(
        user.id,
        devices,
        (device) => batchOf(alerts.filter((a) => deviceShows(device, a.kind))),
        senders,
        secondsUntilEvening(prefs.timeZone, now),
        // (deliver catches each device's trouble; this is for the database
        // failing while it forgets a gone device)
      ).catch(async (e: unknown) => {
        await unclaim(user.id, batchItem, now);
        throw e;
      });
      gone += result.gone;
      failed += result.failed;
      if (!result.reached) {
        await unclaim(user.id, batchItem, now);
        continue;
      }
      sent++;
      // told: not sent again (a price again after a month, as the email)
      await told(user.id, result.keys, now);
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
      where: {
        ...(userIds && { userId: { in: userIds } }),
        // never to an account the owner closed or suspended
        user: {
          deletingAt: null,
          OR: [
            { suspendedUntil: null },
            { suspendedUntil: { lt: new Date() } },
          ],
        },
      },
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
      // only copies asked about lately: the ones an alert can tell
      getCheapestCopies([isbn13], undefined, country, alertFreshSince(now)),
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

// ---------- the owner's announcements (owner area, Push) ----------

// Who an announcement reaches: readers with a device for alerts, among
// `userIds` (null: everyone), who haven't switched release alerts off (an
// announcement rides that kind and its phone channel), on their devices
// that show it. Closed and suspended accounts never (devicesByReader)
async function announcementAudience(userIds: number[] | null) {
  if (userIds && !userIds.length) return [];
  const byUser = await devicesByReader(userIds ?? undefined);
  return [...byUser.values()].filter(
    ({ user, devices }) =>
      wantedKinds((user.prefs ?? {}) as Prefs).has("releases") &&
      devices.some((d) => deviceShows(d, "releases")),
  );
}

// The owner's alerts to one reader: at most one in this long (one already
// on its way counts too), so personal messages never pile up on someone.
// In a survey, a quarter of people who switched alerts off said there were
// too many of them
export const OWNER_ALERTS_APART_MS = 3 * DAY_MS;
const ANNOUNCE_PREFIX = "announce:";

// of `userIds`, the ones who had another of the owner's alerts lately
async function heardLately(userIds: number[], id: string, now: Date) {
  if (!userIds.length) return new Set<number>();
  const rows = await prisma.digestItem.findMany({
    where: {
      userId: { in: userIds },
      item: { startsWith: ANNOUNCE_PREFIX, not: `${ANNOUNCE_PREFIX}${id}` },
      sentAt: { gte: new Date(now.getTime() - OWNER_ALERTS_APART_MS) },
    },
    select: { userId: true },
  });
  return new Set(rows.map((r) => r.userId));
}

// how many readers and devices an announcement would reach, and how many of
// its readers are left out for having had one of the owner's alerts lately
export async function countAnnouncement(
  userIds: number[] | null,
  now = new Date(),
) {
  const everyone = await announcementAudience(userIds);
  const lately = await heardLately(
    everyone.map((a) => a.user.id),
    "",
    now,
  );
  const audience = everyone.filter((a) => !lately.has(a.user.id));
  return {
    readers: audience.length,
    heardLately: lately.size,
    devices: audience.reduce(
      (n, { devices }) =>
        n + devices.filter((d) => deviceShows(d, "releases")).length,
      0,
    ),
  };
}

// Sends announcement `id` to whoever of its readers hasn't had it and is
// awake now (9am to 8pm their time, as every alert): each claimed first,
// so a second server, a second run, or a run after a restart never sends
// it to them twice. Readers asleep now are left for a later run (the
// owner-alerts job, every 15 minutes, for a day). Kept a day for a phone
// that's off. Never throws for one reader
export async function sendAnnouncement(
  id: string,
  userIds: number[] | null,
  message: { title: string; body: string; url: string; tag: string },
  {
    send = realSend,
    sendExpo = sendToExpo,
    now = new Date(),
  }: Partial<Senders> & { now?: Date } = {},
) {
  if (!pushSwitchOn()) return { readers: 0, failed: 0, asleep: 0 };
  const everyone = await announcementAudience(userIds);
  const lately = await heardLately(
    everyone.map((a) => a.user.id),
    id,
    now,
  );
  // had another of the owner's alerts lately: left out of this one
  const audience = everyone.filter((a) => !lately.has(a.user.id));
  const item = `${ANNOUNCE_PREFIX}${id}`;
  // (its link says it came from the owner's alert: stats/messageVisits.ts)
  const alert: Alert = {
    kind: "releases",
    keys: [item],
    ...message,
    url: withVia(message.url, "push-news"),
  };
  let readers = 0;
  let failed = 0;
  let asleep = 0;
  for (const { user, devices } of audience) {
    const prefs = (user.prefs ?? {}) as Prefs;
    if (!isAwake(prefs.timeZone, now)) {
      asleep++;
      continue;
    }
    // one buzz a day, theirs and ours together: an alert today already, and
    // this waits for tomorrow (the owner-alerts job looks again for two days)
    const today = readerClock(prefs.timeZone, now).day;
    const batch = `${PUSH_PREFIX}${batchKey(today)}`;
    // today's buzz taken first, so the automatic alerts' job (which takes
    // the same) can't buzz them too in the moment this one goes
    if (!(await claim(user.id, batch, now).catch(() => false))) {
      asleep++;
      continue;
    }
    if (!(await claim(user.id, item, now).catch(() => false))) {
      await unclaim(user.id, batch, now).catch(() => {});
      continue;
    }
    try {
      const sent = await deliver(
        user.id,
        devices,
        (d) => (deviceShows(d, "releases") ? alert : null),
        { send, sendExpo },
        secondsUntilEvening(prefs.timeZone, now),
      );
      failed += sent.failed;
      if (sent.reached) readers++;
      // it reached none of their devices: tried again on a later run, and
      // today's buzz is theirs again
      else
        await Promise.all([
          unclaim(user.id, item, now),
          unclaim(user.id, batch, now),
        ]);
    } catch (e) {
      failed++;
      await unclaim(user.id, item, now).catch(() => {});
      await unclaim(user.id, batch, now).catch(() => {});
      console.error(`announcement for user ${user.id}:`, (e as Error).message);
    }
  }
  return { readers, failed, asleep };
}
