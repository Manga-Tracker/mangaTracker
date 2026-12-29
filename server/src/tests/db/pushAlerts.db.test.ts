// Alerts on readers' phones with a real database (src/push/): switching a
// device on and off, and sending, with a fake push service in place of the
// real one
import request from "supertest";
import { app } from "../../app.js";
import config from "../../config/config.js";
import {
  alertNamedPrices,
  forgetLookedForAlerts,
  sendDueAlerts,
} from "../../push/pushSender.js";
import priceQueries from "../../models/priceQueries.js";
import userQueries from "../../models/userQueries.js";
import { generateVAPIDKeys } from "web-push";
import { volumesKey } from "../../prices/volumesKey.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const SERIES = "Zzpush Alert Series";
const DAY = 24 * 60 * 60 * 1000;
// today, at 11am in California and 2pm in New York: when every reader whose
// time zone isn't known yet is awake (push/readerTime.ts)
const now = new Date(`${new Date().toISOString().slice(0, 10)}T19:00:00Z`);
const day = (offset: number) =>
  new Date(now.getTime() + offset * DAY).toISOString().slice(0, 10);
// the series' saved list: one volume for each day given (days from now)
const listOf = (offsets: number[]) =>
  offsets.map((offset, i) => ({
    volume: i + 1,
    isbn13: `979000000010${i}`,
    title: `${SERIES}, Vol. ${i + 1}`,
    published: day(offset),
  }));
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/device-one";
const OTHER = "https://web.push.apple.com/device-two";
const keys = { p256dh: "B".repeat(87), auth: "a".repeat(22) };
const pair = generateVAPIDKeys();
const savedConfig = {
  VAPID_PUBLIC_KEY: config.VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY: config.VAPID_PRIVATE_KEY,
};

// the To buy book whose price a reader names
const NAMED = "9790000001009";
// a store's prices for it, as found at a time by the tests' clock (saving
// stamps the real clock, which can be hours from `now`)
async function checkedAt(source: string, at: Date) {
  await prisma.priceSample.updateMany({
    where: { isbn13: NAMED, source },
    data: { fetchedAt: at },
  });
  await prisma.priceSourceCheck.updateMany({
    where: { isbn13: NAMED, source },
    data: { checkedAt: at },
  });
}

// what the fake push service was asked to deliver, and what it answers
type Sent = { endpoint: string; payload: string };
let delivered: Sent[] = [];
let answer: (endpoint: string) => number = () => 201;
const fakeSend = (async (
  subscription: { endpoint: string },
  payload?: string,
) => {
  const status = answer(subscription.endpoint);
  if (status >= 400)
    throw Object.assign(new Error("push"), { statusCode: status });
  delivered.push({ endpoint: subscription.endpoint, payload: payload ?? "" });
  return { statusCode: status, headers: {}, body: "" };
}) as never;

beforeEach(async () => {
  await emptyDb();
  delivered = [];
  answer = () => 201;
  forgetLookedForAlerts();
  // no store's copy of the named book left from another test
  await prisma.priceSample.deleteMany({ where: { isbn13: NAMED } });
  await prisma.priceSourceCheck.deleteMany({ where: { isbn13: NAMED } });
  // a real key pair, made for the tests
  Object.assign(config, {
    VAPID_PUBLIC_KEY: pair.publicKey,
    VAPID_PRIVATE_KEY: pair.privateKey,
  });
  // the series as every test starts: three volumes, the third out today
  // (a test that changes the list doesn't leave it changed for the next)
  const volumes = listOf([-400, -200, 0]);
  await prisma.seriesVolumes.upsert({
    where: { key: volumesKey(SERIES) },
    update: { volumes },
    create: { key: volumesKey(SERIES), volumes },
  });
});
afterAll(async () => {
  Object.assign(config, savedConfig);
  await prisma.seriesVolumes.deleteMany({ where: { key: volumesKey(SERIES) } });
  await prisma.priceSample.deleteMany({ where: { isbn13: "9790000001009" } });
  await prisma.priceSourceCheck.deleteMany({
    where: { isbn13: "9790000001009" },
  });
  await prisma.book.deleteMany({ where: { isbn13: "9790000001009" } });
  await closeDb();
});

async function reader(name = "reader") {
  const id = (await userQueries.addUser(name, "a long password"))!;
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: name, password: "a long password" });
  await prisma.manga.create({
    data: { userId: id, name: SERIES, volumesOwned: 2 },
  });
  return { agent, id };
}
// each device switched on from its own address, as readers' are: the
// route's limit is per address, and the tests together pass it
let visitor = 0;
const on = (agent: ReturnType<typeof request.agent>, endpoint = ENDPOINT) =>
  agent
    .post("/api/push/subscribe")
    .set(
      "CF-Connecting-IP",
      `10.9.${Math.floor(++visitor / 250)}.${visitor % 250}`,
    )
    .send({ endpoint, keys });

test("the key is given only when alerts are set up", async () => {
  expect((await request(app).get("/api/push/key")).body).toEqual({
    publicKey: pair.publicKey,
  });
  // none: not offered
  Object.assign(config, { VAPID_PUBLIC_KEY: undefined });
  expect((await request(app).get("/api/push/key")).status).toBe(404);
  // a wrong one: not offered either, and nothing is sent
  Object.assign(config, { VAPID_PUBLIC_KEY: "not-a-key" });
  expect((await request(app).get("/api/push/key")).status).toBe(404);
  expect(await sendDueAlerts(now, 50, fakeSend)).toMatchObject({ sent: 0 });
});

test("a device switched on and off, only by its reader", async () => {
  const { agent, id } = await reader();
  expect((await on(agent)).status).toBe(204);
  expect(await prisma.pushSubscription.count({ where: { userId: id } })).toBe(
    1,
  );
  // switched on again: still one
  await on(agent);
  expect(await prisma.pushSubscription.count()).toBe(1);
  // signed out: refused
  const signedOut = await request(app)
    .post("/api/push/subscribe")
    .send({ endpoint: ENDPOINT, keys });
  expect(signedOut.status).toBe(401);
  // someone else can't switch this device off
  const other = await reader("other");
  await other.agent.post("/api/push/unsubscribe").send({ endpoint: ENDPOINT });
  expect(await prisma.pushSubscription.count()).toBe(1);
  // its reader can
  await agent.post("/api/push/unsubscribe").send({ endpoint: ENDPOINT });
  expect(await prisma.pushSubscription.count()).toBe(0);
});

test("an address that isn't a push service is refused", async () => {
  const { agent } = await reader();
  for (const endpoint of [
    "http://mangatracker.railway.internal:8080/api/manga",
    "https://example.com/push",
    "https://fcm.googleapis.com.evil.example/x",
  ]) {
    const res = await on(agent, endpoint);
    expect([endpoint, res.status]).toEqual([endpoint, 400]);
  }
  expect(await prisma.pushSubscription.count()).toBe(0);
});

test("today's volume goes to every device once, and never again", async () => {
  const { agent } = await reader();
  await on(agent);
  await on(agent, OTHER);
  const first = await sendDueAlerts(now, 50, fakeSend);
  expect(first).toMatchObject({ sent: 1, gone: 0, failed: 0 });
  expect(delivered.map((d) => d.endpoint).sort()).toEqual(
    [OTHER, ENDPOINT].sort(),
  );
  expect(JSON.parse(delivered[0]!.payload)).toMatchObject({
    title: `${SERIES} Vol. 3 is out`,
    body: "Out today. Tap to see where to buy it.",
  });
  // the next run: nothing new
  forgetLookedForAlerts();
  delivered = [];
  expect(await sendDueAlerts(now, 50, fakeSend)).toMatchObject({ sent: 0 });
  expect(delivered).toEqual([]);
});

test("the weekly email still has the news an alert told", async () => {
  const { agent, id } = await reader();
  await on(agent);
  await sendDueAlerts(now, 50, fakeSend);
  const { digestFor } = await import("../../digest/digestData.js");
  const user = await prisma.user.findUniqueOrThrow({
    where: { id },
    select: { id: true, prefs: true },
  });
  expect((await digestFor(user, now)).out).toHaveLength(1);
});

test("a device that's gone is let go; one that fails stays, and is tried again", async () => {
  const { agent } = await reader();
  await on(agent);
  await on(agent, OTHER);
  answer = (endpoint) => (endpoint === OTHER ? 410 : 201);
  const result = await sendDueAlerts(now, 50, fakeSend);
  expect(result).toMatchObject({ sent: 1, gone: 1 });
  expect(
    (await prisma.pushSubscription.findMany()).map((s) => s.endpoint),
  ).toEqual([ENDPOINT]);
  // every device failing: nothing counts as told, so it goes next time
  await prisma.digestItem.deleteMany();
  forgetLookedForAlerts();
  answer = () => 500;
  expect(await sendDueAlerts(now, 50, fakeSend)).toMatchObject({
    sent: 0,
    failed: 1,
  });
  // (but for the mark that their preorders have been looked at)
  expect(
    await prisma.digestItem.count({
      where: { item: { not: "push:preorder:seen" } },
    }),
  ).toBe(0);
  expect(await prisma.pushSubscription.count()).toBe(1);
});

test("an account deleted takes its devices with it", async () => {
  const { agent, id } = await reader();
  await on(agent);
  await prisma.user.delete({ where: { id } });
  expect(await prisma.pushSubscription.count()).toBe(0);
});

// ---------- the phone app (push/expoPush.ts) ----------
const PHONE = "ExponentPushToken[abcdefghijklmnopqrstuv]";

test("the app's phone gets the alert through Expo, with no browser keys set", async () => {
  // no VAPID pair: browsers get nothing, the phone still does
  Object.assign(config, {
    VAPID_PUBLIC_KEY: undefined,
    VAPID_PRIVATE_KEY: undefined,
  });
  const { agent } = await reader();
  expect(
    (await agent.post("/api/push/device").send({ token: PHONE })).status,
  ).toBe(204);
  const told: { token: string; title: string; url: string }[] = [];
  const result = await sendDueAlerts(
    now,
    50,
    fakeSend,
    async (token, alert) => {
      told.push({ token, title: alert.title, url: alert.url });
      return "sent";
    },
  );
  expect(result).toMatchObject({ sent: 1, gone: 0, failed: 0 });
  expect(told).toHaveLength(1);
  expect(told[0]).toMatchObject({
    token: PHONE,
    title: `${SERIES} Vol. 3 is out`,
  });
  // nothing went to the browsers' push service
  expect(delivered).toHaveLength(0);
});

test("a phone whose app is gone is forgotten", async () => {
  const { agent } = await reader();
  await agent.post("/api/push/device").send({ token: PHONE });
  const result = await sendDueAlerts(now, 50, fakeSend, async () => "gone");
  expect(result).toMatchObject({ sent: 0, gone: 1 });
  expect(await prisma.pushSubscription.count()).toBe(0);
});

test("only a real phone token is taken, and the phone holding it forgets it", async () => {
  const { agent } = await reader();
  for (const token of ["hello", "ExponentPushToken[]", "https://example.com"])
    expect((await agent.post("/api/push/device").send({ token })).status).toBe(
      400,
    );
  await agent.post("/api/push/device").send({ token: PHONE });
  // another phone's token forgets nothing of this one
  await request(app)
    .post("/api/push/device/forget")
    .send({ token: "ExponentPushToken[someone-elses-phone]" });
  expect(await prisma.pushSubscription.count()).toBe(1);
  // the session lapsed (or the next person is signing in): the phone,
  // holding its token, still stops the last account's alerts
  const signedOut = await request(app)
    .post("/api/push/device/forget")
    .send({ token: PHONE });
  expect(signedOut.status).toBe(204);
  expect(await prisma.pushSubscription.count()).toBe(0);
});

// ---------- no spam ----------
const FAR = 40;
// volume 4 is given a day: far off, up for preorder
const announce = (offset: number) =>
  prisma.seriesVolumes.update({
    where: { key: volumesKey(SERIES) },
    data: { volumes: listOf([-400, -200, -30, offset]) },
  });
const tomorrow = new Date(now.getTime() + DAY);
const titles = () =>
  delivered.map((d) => JSON.parse(d.payload).title as string);

test("a preorder known before their first look is never sent; one that turns up after is, once", async () => {
  const { agent, id } = await reader();
  // they have all three, and volume 4 already has its day
  await prisma.manga.updateMany({
    where: { userId: id, name: SERIES },
    data: { volumesOwned: 3 },
  });
  await announce(FAR);
  await on(agent);
  expect(await sendDueAlerts(now, 50, fakeSend)).toMatchObject({ sent: 0 });
  expect(delivered).toEqual([]);
  // later, volume 4 is theirs and volume 5 gets a day
  await prisma.manga.updateMany({
    where: { userId: id, name: SERIES },
    data: { volumesOwned: 4 },
  });
  await prisma.seriesVolumes.update({
    where: { key: volumesKey(SERIES) },
    data: { volumes: listOf([-400, -200, -100, -30, FAR]) },
  });
  forgetLookedForAlerts();
  expect(await sendDueAlerts(now, 50, fakeSend)).toMatchObject({ sent: 1 });
  expect(titles()).toEqual([`${SERIES} Vol. 5 is up for preorder`]);
  // and never again
  forgetLookedForAlerts();
  delivered = [];
  expect(await sendDueAlerts(tomorrow, 50, fakeSend)).toMatchObject({
    sent: 0,
  });
});

test("one batch a day: more news the same day waits for tomorrow", async () => {
  const { agent, id } = await reader();
  await on(agent);
  expect(await sendDueAlerts(now, 50, fakeSend)).toMatchObject({ sent: 1 });
  // an hour later they have volume 3, and volume 4 is given a day
  await prisma.manga.updateMany({
    where: { userId: id, name: SERIES },
    data: { volumesOwned: 3 },
  });
  await announce(FAR);
  forgetLookedForAlerts();
  delivered = [];
  expect(await sendDueAlerts(now, 50, fakeSend)).toMatchObject({ sent: 0 });
  expect(delivered).toEqual([]);
  // tomorrow it goes
  forgetLookedForAlerts();
  expect(await sendDueAlerts(tomorrow, 50, fakeSend)).toMatchObject({
    sent: 1,
  });
  expect(titles()).toEqual([`${SERIES} Vol. 4 is up for preorder`]);
});

test("a phone Expo later says is gone is forgotten before anything is sent to it", async () => {
  const { agent } = await reader();
  await agent.post("/api/push/device").send({ token: PHONE });
  const reached: string[] = [];
  const result = await sendDueAlerts(
    now,
    50,
    fakeSend,
    async (token) => {
      reached.push(token);
      return "sent";
    },
    async () => [PHONE],
  );
  expect(result).toMatchObject({ sent: 0, gone: 1 });
  expect(reached).toEqual([]);
  expect(await prisma.pushSubscription.count()).toBe(0);
  // nothing counted as told: it goes when they switch alerts on again
  expect(await prisma.digestItem.count()).toBe(0);
});

test("the price to be told at is theirs to set and to take off", async () => {
  const { agent, id } = await reader();
  const isbn13 = "9790000001009";
  // (books outlast a test: made once, and taken away at the end)
  await prisma.book.upsert({
    where: { isbn13 },
    update: {},
    create: { isbn13, title: "Zzpush Other, Vol. 9" },
  });
  await prisma.toBuy.create({ data: { userId: id, isbn13, note: "a gift" } });
  const set = (alertCents: unknown) =>
    agent.patch(`/api/to-buy/${isbn13}`).send({ alertCents });
  expect((await set(2500)).status).toBe(200);
  const row = () =>
    prisma.toBuy.findUniqueOrThrow({
      where: { userId_isbn13: { userId: id, isbn13 } },
    });
  // the note is left alone
  expect(await row()).toMatchObject({ alertCents: 2500, note: "a gift" });
  for (const bad of [0, -5, 12.5, "cheap", 10_000_000])
    expect((await set(bad)).status).toBe(400);
  expect((await set(null)).status).toBe(200);
  expect((await row()).alertCents).toBeNull();
  // someone else's list isn't touched
  const other = await reader("another");
  expect(
    (await other.agent.patch(`/api/to-buy/${isbn13}`).send({ alertCents: 100 }))
      .status,
  ).toBe(200);
  expect((await row()).alertCents).toBeNull();
});

test("alerts switched on in the phone app take the place of the same reader's Chrome ones", async () => {
  const { agent } = await reader();
  // Chrome (ENDPOINT) and Safari (OTHER), then the app
  await on(agent);
  await on(agent, OTHER);
  const endpoints = async () =>
    (await prisma.pushSubscription.findMany()).map((s) => s.endpoint).sort();
  // the token given again as the app starts changes nothing
  await agent.post("/api/push/device").send({ token: PHONE });
  expect(await endpoints()).toEqual([PHONE, ENDPOINT, OTHER].sort());
  // switched on by hand: Chrome's goes, Safari's stays
  await agent
    .post("/api/push/device")
    .send({ token: PHONE, replaceChrome: true });
  expect(await endpoints()).toEqual([PHONE, OTHER].sort());
  // another reader's Chrome is never touched
  const other = await reader("another");
  await on(other.agent);
  await agent
    .post("/api/push/device")
    .send({ token: PHONE, replaceChrome: true });
  expect(await endpoints()).toEqual([PHONE, ENDPOINT, OTHER].sort());
});

// ---------- prices they named: at once ----------
// a reader who named a price for a To buy book, and a store's copy of it
async function watching(alertCents: number, prefs: object = {}) {
  const { agent, id } = await reader();
  await on(agent);
  if (Object.keys(prefs).length)
    await prisma.user.update({ where: { id }, data: { prefs } });
  await prisma.book.upsert({
    where: { isbn13: NAMED },
    update: {},
    create: { isbn13: NAMED, title: "Zzpush Other, Vol. 9" },
  });
  await prisma.toBuy.create({
    data: { userId: id, isbn13: NAMED, alertCents },
  });
  return { agent, id };
}
const storeHas = async (priceCents: number) => {
  await priceQueries.saveCheck(
    NAMED,
    ["ebay"],
    new Map([
      [
        "ebay",
        [
          {
            store: "eBay",
            format: "print",
            condition: "new",
            priceCents,
            shippingCents: 0,
            currency: "USD",
            inStock: true,
            url: "https://www.ebay.com/itm/1",
          },
        ],
      ],
    ]),
  );
  // found an hour before now
  await checkedAt("ebay", new Date(now.getTime() - 60 * 60 * 1000));
};
const withAlertsOn = async <T>(run: () => Promise<T>) => {
  const saved = config.PUSH_ALERTS;
  Object.assign(config, { PUSH_ALERTS: "on" });
  try {
    return await run();
  } finally {
    Object.assign(config, { PUSH_ALERTS: saved });
  }
};
const named = () =>
  withAlertsOn(() => alertNamedPrices(NAMED, "us", now, fakeSend));

test("a price they named goes at once, after the day's batch too, and once", async () => {
  await watching(1000);
  // the day's one batch (today's volume) has gone
  expect(await sendDueAlerts(now, 50, fakeSend)).toMatchObject({ sent: 1 });
  delivered = [];
  await storeHas(900);
  expect(await named()).toBe(1);
  expect(delivered.map((d) => JSON.parse(d.payload).title)).toEqual([
    "Zzpush Other, Vol. 9: $9.00",
  ]);
  // told: never again at that price, by either way
  delivered = [];
  expect(await named()).toBe(0);
  forgetLookedForAlerts();
  await sendDueAlerts(now, 50, fakeSend);
  expect(delivered).toEqual([]);
});

test("not over their price, not at night their time, not if they chose no price alerts", async () => {
  await watching(800);
  await storeHas(900);
  expect(await named()).toBe(0);
  await emptyDb();
  // 7pm UTC is 4am in Tokyo
  await watching(1000, { timeZone: "Asia/Tokyo" });
  await storeHas(900);
  expect(await named()).toBe(0);
  expect(await sendDueAlerts(now, 50, fakeSend)).toMatchObject({ sent: 0 });
  await emptyDb();
  await watching(1000, { alertPrices: "off" });
  await storeHas(900);
  expect(await named()).toBe(0);
});

test("release alerts switched off: no volume alerts", async () => {
  const { id } = await reader();
  await on((await reader("second")).agent);
  await prisma.user.update({
    where: { id },
    data: { prefs: { alertReleases: "off" } },
  });
  await prisma.pushSubscription.updateMany({ data: { userId: id } });
  expect(await sendDueAlerts(now, 50, fakeSend)).toMatchObject({ sent: 0 });
});

test("the phone app gives its time zone, and says if it has the price channel", async () => {
  const { agent, id } = await watching(1000);
  await prisma.pushSubscription.deleteMany();
  await agent.post("/api/push/device").send({
    token: PHONE,
    priceChannel: true,
    timeZone: "America/Toronto",
  });
  expect(
    await prisma.pushSubscription.findFirstOrThrow({ where: { userId: id } }),
  ).toMatchObject({ priceChannel: true });
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id } })).prefs,
  ).toMatchObject({ timeZone: "America/Toronto" });
  await storeHas(900);
  const asked: { kind: string; priceChannel?: boolean }[] = [];
  const sentCount = await withAlertsOn(() =>
    alertNamedPrices(NAMED, "us", now, fakeSend, async (_t, alert, channel) => {
      asked.push({ kind: alert.kind, priceChannel: channel });
      return "sent";
    }),
  );
  expect(sentCount).toBe(1);
  expect(asked).toEqual([{ kind: "prices", priceChannel: true }]);
});

// ---------- what reaches them, and only once ----------
test("two servers finding the same price at once: told once", async () => {
  await watching(1000);
  await storeHas(900);
  const both = await Promise.all([named(), named()]);
  expect(both[0] + both[1]).toBe(1);
  expect(delivered).toHaveLength(1);
});

test("a price told is told again only after about a month", async () => {
  const { id } = await watching(1000);
  await storeHas(900);
  expect(await named()).toBe(1);
  expect(await named()).toBe(0);
  // not before: four weeks on is still the same news
  await prisma.digestItem.updateMany({
    where: { userId: id },
    data: { sentAt: new Date(now.getTime() - 27 * DAY) },
  });
  expect(await named()).toBe(0);
  // a month on (the same price still under theirs): told again, once
  await prisma.digestItem.updateMany({
    where: { userId: id },
    data: { sentAt: new Date(now.getTime() - 29 * DAY) },
  });
  expect(await named()).toBe(1);
  expect(await named()).toBe(0);
});

test("a price alert that reaches nobody leaves the drop told before as it was", async () => {
  const { id } = await watching(1000);
  const toldThen = new Date(now.getTime() - 3 * DAY);
  await prisma.digestItem.create({
    data: { userId: id, item: `push:drop:${NAMED}`, sentAt: toldThen },
  });
  await storeHas(900);
  answer = () => 500;
  expect(await named()).toBe(0);
  const drop = await prisma.digestItem.findUnique({
    where: { userId_item: { userId: id, item: `push:drop:${NAMED}` } },
  });
  expect(drop?.sentAt).toEqual(toldThen);
});

test("the day's batch is marked told before it's sent", async () => {
  const { agent, id } = await reader();
  await on(agent);
  let markedFirst = false;
  const watchingSend = (async (
    subscription: { endpoint: string },
    payload?: string,
  ) => {
    markedFirst =
      (await prisma.digestItem.count({
        where: { userId: id, item: { startsWith: "push:batch:" } },
      })) === 1;
    return (fakeSend as (s: { endpoint: string }, p?: string) => unknown)(
      subscription,
      payload,
    );
  }) as never;
  expect(await sendDueAlerts(now, 50, watchingSend)).toMatchObject({ sent: 1 });
  expect(markedFirst).toBe(true);
});

test("a price found in the US isn't news to a reader in Canada", async () => {
  await watching(1000, { country: "ca" });
  await storeHas(900);
  expect(await named()).toBe(0);
  expect(delivered).toEqual([]);
});

// a cheaper copy at another store, asked about `daysAgo`: still shown on
// the site, too old for an alert
async function amazonHadDaysAgo(priceCents: number, daysAgo: number) {
  await priceQueries.saveCheck(
    NAMED,
    ["amazon"],
    new Map([
      [
        "amazon",
        [
          {
            store: "Amazon",
            format: "print",
            condition: "new",
            priceCents,
            currency: "USD",
            inStock: true,
            url: "https://www.amazon.com/dp/1",
          },
        ],
      ],
    ]),
  );
  await checkedAt("amazon", new Date(now.getTime() - daysAgo * DAY));
}

test("an older, cheaper copy doesn't hide a fresh one under their price", async () => {
  await watching(1000);
  await amazonHadDaysAgo(850, 3);
  await storeHas(900);
  expect(await named()).toBe(1);
  expect(delivered.map((d) => JSON.parse(d.payload).title)).toEqual([
    "Zzpush Other, Vol. 9: $9.00",
  ]);
});

test("a price found at night their time goes in their morning, from the hourly run", async () => {
  // 7pm UTC is 4am in Tokyo; six hours on, 10am there
  await watching(1000, { timeZone: "Asia/Tokyo" });
  await amazonHadDaysAgo(850, 3);
  await storeHas(900);
  expect(await named()).toBe(0);
  const morning = new Date(now.getTime() + 6 * 60 * 60 * 1000);
  await withAlertsOn(() => sendDueAlerts(morning, 50, fakeSend));
  const said = delivered.map((d) => d.payload).join(" ");
  expect(said).toContain("$9.00");
  expect(said).not.toContain("$8.50");
});

test("a price found in Canada isn't news to a reader in the US", async () => {
  await watching(1000);
  await prisma.caPriceSample.deleteMany({ where: { isbn13: NAMED } });
  await prisma.caPriceSourceCheck.deleteMany({ where: { isbn13: NAMED } });
  await priceQueries.saveCheck(
    NAMED,
    ["ebay"],
    new Map([
      [
        "ebay",
        [
          {
            store: "eBay",
            format: "print",
            condition: "new",
            priceCents: 900,
            shippingCents: 0,
            currency: "CAD",
            inStock: true,
            url: "https://www.ebay.ca/itm/1",
          },
        ],
      ],
    ]),
    "ca",
  );
  try {
    expect(
      await withAlertsOn(() => alertNamedPrices(NAMED, "ca", now, fakeSend)),
    ).toBe(0);
    expect(delivered).toEqual([]);
    // the same copy, for a reader in Canada: told
    await prisma.user.updateMany({ data: { prefs: { country: "ca" } } });
    expect(
      await withAlertsOn(() => alertNamedPrices(NAMED, "ca", now, fakeSend)),
    ).toBe(1);
  } finally {
    await prisma.caPriceSample.deleteMany({ where: { isbn13: NAMED } });
    await prisma.caPriceSourceCheck.deleteMany({ where: { isbn13: NAMED } });
  }
});

test("release alerts switched off: their price alerts still go", async () => {
  await watching(1000, { alertReleases: "off" });
  await storeHas(900);
  // today's volume isn't sent, the price they named is
  await withAlertsOn(() => sendDueAlerts(now, 50, fakeSend));
  const said = delivered.map((d) => d.payload).join(" ");
  expect(delivered).toHaveLength(1);
  expect(said).toContain("$9.00");
  expect(said).not.toContain(`${SERIES}, Vol. 3`);
});

// ---------- a kind muted on the phone ----------
const phoneSends: { kind: string; ttl?: number }[] = [];
const fakeExpo = async (
  _token: string,
  alert: { kind: string },
  _channel?: boolean,
  ttl?: number,
) => {
  phoneSends.push({ kind: alert.kind, ttl });
  return "sent" as const;
};
// their only device: the app's phone, with these kinds muted
async function phoneOnly(
  id: number,
  muted: { mutedReleases?: boolean; mutedPrices?: boolean },
) {
  await prisma.pushSubscription.deleteMany();
  await prisma.pushSubscription.create({
    data: {
      userId: id,
      endpoint: PHONE,
      p256dh: "",
      auth: "",
      priceChannel: true,
      ...muted,
    },
  });
}

test("price drops muted on their phone: kept for when they're unmuted", async () => {
  phoneSends.length = 0;
  const { id } = await watching(1000);
  await phoneOnly(id, { mutedPrices: true });
  await storeHas(900);
  const instantly = () =>
    withAlertsOn(() => alertNamedPrices(NAMED, "us", now, fakeSend, fakeExpo));
  expect(await instantly()).toBe(0);
  expect(phoneSends).toEqual([]);
  // unmuted: the price was never used up, and goes now
  await prisma.pushSubscription.updateMany({ data: { mutedPrices: false } });
  expect(await instantly()).toBe(1);
  expect(phoneSends.map((s) => s.kind)).toEqual(["prices"]);
});

test("new volumes muted on their phone: their prices still go, the volume waits", async () => {
  phoneSends.length = 0;
  const { id } = await watching(1000);
  await phoneOnly(id, { mutedReleases: true });
  await storeHas(900);
  const hourly = (at: Date) =>
    withAlertsOn(() =>
      sendDueAlerts(at, 50, fakeSend, fakeExpo, async () => []),
    );
  expect(await hourly(now)).toMatchObject({ sent: 1 });
  expect(phoneSends.map((s) => s.kind)).toEqual(["prices"]);
  // unmuted, the next day: today's volume was never used up
  await prisma.pushSubscription.updateMany({ data: { mutedReleases: false } });
  forgetLookedForAlerts();
  phoneSends.length = 0;
  expect(await hourly(new Date(now.getTime() + DAY))).toMatchObject({
    sent: 1,
  });
  expect(phoneSends.map((s) => s.kind)).toEqual(["releases"]);
});

test("an alert waits for a phone that's off only until 8pm their time", async () => {
  phoneSends.length = 0;
  const { id } = await watching(1000, { timeZone: "America/New_York" });
  await phoneOnly(id, {});
  await storeHas(900);
  await withAlertsOn(() =>
    alertNamedPrices(NAMED, "us", now, fakeSend, fakeExpo),
  );
  // 7pm UTC is 2pm in New York in winter, 3pm in summer: until 8pm there
  const hourThere = Number(
    now.toLocaleString("en-US", {
      timeZone: "America/New_York",
      hour: "numeric",
      hourCycle: "h23",
    }),
  );
  expect(phoneSends[0]?.ttl).toBe((20 - hourThere) * 60 * 60);
});

// what was told apart from the drop and the day's markers (the batch, and
// the first look at preorders): today's volume, if it was used up
// a plain price drop on their To buy book (no price named that it meets):
// a bookstore asks $20, and now eBay has it at $10
async function plainDropFor(id: number) {
  // (other tests' prices for it aren't cleared between tests)
  await prisma.priceSample.deleteMany({ where: { isbn13: NAMED } });
  await prisma.priceSourceCheck.deleteMany({ where: { isbn13: NAMED } });
  await prisma.book.upsert({
    where: { isbn13: NAMED },
    update: {},
    create: { isbn13: NAMED, title: "Zzpush Other, Vol. 9" },
  });
  await prisma.toBuy.create({ data: { userId: id, isbn13: NAMED } });
  await usuallyTwenty();
  await storeHas(1000);
}

test("a mixed day's news on a phone with new volumes muted: the drop goes, the volume isn't used up", async () => {
  phoneSends.length = 0;
  const { id } = await reader();
  await plainDropFor(id);
  await phoneOnly(id, { mutedReleases: true });
  const hourly = () =>
    withAlertsOn(() =>
      sendDueAlerts(now, 50, fakeSend, fakeExpo, async () => []),
    );
  expect(await hourly()).toMatchObject({ sent: 1 });
  expect(phoneSends.map((s) => s.kind)).toEqual(["prices"]);
  // told: the drop and today's batch, never today's volume
  const told = (
    await prisma.digestItem.findMany({ where: { userId: id } })
  ).map((t) => t.item);
  expect(told.some((item) => item.includes("drop:"))).toBe(true);
  expect(
    told.filter(
      (item) =>
        !item.includes("drop:") &&
        !item.includes("batch:") &&
        !item.includes("preorder:seen"),
    ),
  ).toEqual([]);
  // the day's batch waits for 8pm their time (New York's, unknown zone)
  const hourThere = Number(
    now.toLocaleString("en-US", {
      timeZone: "America/New_York",
      hour: "numeric",
      hourCycle: "h23",
    }),
  );
  expect(phoneSends[0]?.ttl).toBe((20 - hourThere) * 60 * 60);
});

test("muted on the phone but shown in their browser: told, once", async () => {
  phoneSends.length = 0;
  const { agent, id } = await reader();
  await plainDropFor(id);
  await phoneOnly(id, { mutedReleases: true });
  await on(agent);
  await withAlertsOn(() =>
    sendDueAlerts(now, 50, fakeSend, fakeExpo, async () => []),
  );
  // the browser had the whole batch: nothing is kept back for the phone
  const told = (
    await prisma.digestItem.findMany({ where: { userId: id } })
  ).map((t) => t.item);
  expect(
    told.filter(
      (item) =>
        !item.includes("drop:") &&
        !item.includes("batch:") &&
        !item.includes("preorder:seen"),
    ).length,
  ).toBeGreaterThan(0);
});

test("an older app with new volumes muted gets no price alert: its prices come on that channel", async () => {
  phoneSends.length = 0;
  const { id } = await watching(1000);
  await phoneOnly(id, { mutedReleases: true });
  await prisma.pushSubscription.updateMany({ data: { priceChannel: false } });
  await storeHas(900);
  expect(
    await withAlertsOn(() =>
      alertNamedPrices(NAMED, "us", now, fakeSend, fakeExpo),
    ),
  ).toBe(0);
  expect(phoneSends).toEqual([]);
});

test("the phone app says which kinds are muted in Android's settings", async () => {
  const { agent, id } = await reader();
  await agent
    .post("/api/push/device")
    .send({ token: PHONE, mutedReleases: true, mutedPrices: false });
  expect(
    await prisma.pushSubscription.findFirstOrThrow({ where: { userId: id } }),
  ).toMatchObject({ mutedReleases: true, mutedPrices: false });
  // unmuted: said on the next registration
  await agent
    .post("/api/push/device")
    .send({ token: PHONE, mutedReleases: false, mutedPrices: true });
  expect(
    await prisma.pushSubscription.findFirstOrThrow({ where: { userId: id } }),
  ).toMatchObject({ mutedReleases: false, mutedPrices: true });
  // a yes or no as words isn't one: refused, not quietly read as no
  const words = await agent
    .post("/api/push/device")
    .send({ token: PHONE, mutedPrices: "true" });
  expect(words.status).toBe(400);
});

test("a named price that reached nobody is tried again at the next look", async () => {
  await watching(1000);
  await storeHas(900);
  answer = () => 500;
  expect(await named()).toBe(0);
  answer = () => 201;
  expect(await named()).toBe(1);
});

// what a bookstore asks for the named book: $20.00, three weeks back
async function usuallyTwenty() {
  const old = new Date(now.getTime() - 20 * DAY);
  await prisma.priceSample.createMany({
    data: [0, 1, 2].map((i) => ({
      isbn13: NAMED,
      store: "Books-A-Million",
      source: "books-a-million",
      priceCents: 2000,
      fetchedAt: new Date(old.getTime() + i * DAY),
    })),
  });
}

test("a drop told a month ago and told again is stamped now, not sent every day", async () => {
  const { id } = await watching(5000);
  await prisma.toBuy.updateMany({ data: { alertCents: null } });
  // usually $20.00 there, $9.00 now: a plain drop
  await usuallyTwenty();
  await storeHas(900);
  const monthAgo = new Date(now.getTime() - 40 * DAY);
  await prisma.digestItem.create({
    data: { userId: id, item: `push:drop:${NAMED}`, sentAt: monthAgo },
  });
  await withAlertsOn(() => sendDueAlerts(now, 50, fakeSend));
  const row = await prisma.digestItem.findFirst({
    where: { userId: id, item: `push:drop:${NAMED}` },
  });
  expect(row?.sentAt.getTime()).toBe(now.getTime());
});

test("a book whose named price is met is never a plain drop, even while that alert is on its way", async () => {
  const { id } = await watching(1000);
  // usually $20.00: a plain drop too, were it not named
  await usuallyTwenty();
  await storeHas(900);
  // another server has claimed the named price and is still sending it
  await prisma.digestItem.create({
    data: { userId: id, item: `push:target:${NAMED}:1000`, sentAt: now },
  });
  await withAlertsOn(() => sendDueAlerts(now, 50, fakeSend));
  expect(delivered.map((d) => d.payload).join(" ")).not.toContain("$9.00");
});

test("a named price that reached them also counts that book's plain drop as told", async () => {
  const { id } = await watching(1000);
  await storeHas(900);
  expect(await named()).toBe(1);
  const drop = await prisma.digestItem.findFirst({
    where: { userId: id, item: `push:drop:${NAMED}` },
  });
  expect(drop?.sentAt.getTime()).toBe(now.getTime());
});

test("a reader two books behind hears of the newest, once", async () => {
  const { agent, id } = await reader();
  await prisma.manga.updateMany({
    where: { userId: id, name: SERIES },
    data: { volumesOwned: 1 },
  });
  await prisma.seriesVolumes.update({
    where: { key: volumesKey(SERIES) },
    data: { volumes: listOf([-400, -90, -60, 0]) },
  });
  await on(agent);
  expect(await sendDueAlerts(now, 50, fakeSend)).toMatchObject({ sent: 1 });
  expect(titles()).toEqual([`${SERIES} Vol. 4 is out`]);
  // the days after, still in its week: not again
  delivered = [];
  forgetLookedForAlerts();
  expect(await sendDueAlerts(tomorrow, 50, fakeSend)).toMatchObject({
    sent: 0,
  });
  expect(delivered).toEqual([]);
});
