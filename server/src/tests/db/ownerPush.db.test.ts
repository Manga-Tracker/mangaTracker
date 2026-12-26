// The owner's alerts to readers (src/owner/pushRouter.ts, push/pushSender.ts
// sendAnnouncement), with a real database and pretend senders: who gets
// one (alerts on, a device that shows it, never closed or suspended), the
// count named before sending, one at a time, the owner's alone
import request from "supertest";
import { app } from "../../app.js";
import config from "../../config/config.js";
import userQueries from "../../models/userQueries.js";
import { countAnnouncement, sendAnnouncement } from "../../push/pushSender.js";
import {
  sendAnnouncements,
  useSendersForTests,
} from "../../owner/pushRouter.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";
import { todayInPacificAt } from "./testClock.js";

const OWNER = "chiefowner";
const saved = { owner: config.ADMIN_USERNAME, push: config.PUSH_ALERTS };
beforeEach(async () => {
  await emptyDb();
  await prisma.ownerAction.deleteMany();
  config.ADMIN_USERNAME = OWNER;
  // nothing leaves the test: sends go to pretend senders, or nowhere
  config.PUSH_ALERTS = "off";
});
afterEach(() => {
  config.ADMIN_USERNAME = saved.owner;
  config.PUSH_ALERTS = saved.push;
  useSendersForTests({});
});
afterAll(closeDb);

const PASSWORD = "a long password";
async function account(name: string, phone = true) {
  const id = (await userQueries.addUser(name, PASSWORD))!;
  if (phone)
    await prisma.pushSubscription.create({
      data: {
        userId: id,
        endpoint: `ExponentPushToken[${name}-device-token]`,
        p256dh: "",
        auth: "",
      },
    });
  return id;
}
async function signedIn(name: string) {
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: name, password: PASSWORD })
    .expect(200);
  return agent;
}
const why = { reason: "telling readers" };
const message = { title: "Hello", body: "Box sets are here.", url: "/deals" };

async function readers() {
  const amy = await account("amyreads");
  const ben = await account("benbrowses");
  // release alerts off: never
  await prisma.user.update({
    where: { id: ben },
    data: { prefs: { alertReleases: "off" } },
  });
  const cat = await account("catmuted");
  // the channel muted on the phone: never
  await prisma.pushSubscription.updateMany({
    where: { userId: cat },
    data: { mutedReleases: true },
  });
  const dan = await account("dansuspended");
  await prisma.user.update({
    where: { id: dan },
    data: { suspendedUntil: new Date(Date.now() + 86_400_000) },
  });
  const eve = await account("evecloses");
  await prisma.user.update({
    where: { id: eve },
    data: { deletingAt: new Date() },
  });
  await account("fernophone", false);
  return { amy, ben, cat, dan, eve };
}

test("only readers with alerts on, on a device that shows them, never closed or suspended", async () => {
  const { amy } = await readers();
  expect(await countAnnouncement(null)).toEqual({
    readers: 1,
    heardLately: 0,
    devices: 1,
  });
  config.PUSH_ALERTS = "on";
  const sentTo: string[] = [];
  const sendExpo = async (
    token: string,
    alert: { title: string; url: string },
  ) => {
    sentTo.push(`${token}:${alert.title}:${alert.url}`);
    return "sent" as const;
  };
  // 3am in New York (their clock when unknown): nobody is woken
  const night = new Date("2026-12-15T08:00:00Z");
  expect(
    await sendAnnouncement(
      "1",
      null,
      { ...message, tag: "t" },
      { sendExpo, now: night },
    ),
  ).toMatchObject({ readers: 0, asleep: 1 });
  expect(sentTo).toEqual([]);
  // their morning: sent, and a second run never sends it again
  const noon = new Date("2026-12-15T17:00:00Z");
  const result = await sendAnnouncement(
    "1",
    null,
    { ...message, tag: "t" },
    { sendExpo, now: noon },
  );
  expect(sentTo).toEqual([
    `ExponentPushToken[amyreads-device-token]:Hello:/deals?via=push-news`,
  ]);
  expect(result).toMatchObject({ readers: 1, failed: 0 });
  await sendAnnouncement(
    "1",
    null,
    { ...message, tag: "t" },
    { sendExpo, now: noon },
  );
  expect(sentTo).toHaveLength(1);
  // one reader named: them only
  expect(await countAnnouncement([amy])).toMatchObject({ readers: 1 });
  expect(await countAnnouncement([])).toMatchObject({ readers: 0 });
});

test("sending names the count, waits a few minutes between, and is the owner's alone", async () => {
  await readers();
  await account(OWNER, false);
  const boss = await signedIn(OWNER);
  const to = { audience: "everyone" };
  const sent: string[] = [];
  useSendersForTests({
    sendExpo: async (token) => {
      sent.push(token);
      return "sent";
    },
  });
  const counted = await boss.post("/api/owner/push/count").send(to).expect(200);
  expect(counted.body).toEqual({ readers: 1, heardLately: 0, devices: 1 });
  const send = (over: object = {}) =>
    boss
      .post("/api/owner/push/send")
      .send({ ...to, ...message, expectReaders: 1, ...why, ...over });
  // a count that's out of date, an address elsewhere, a title too long
  await send({ expectReaders: 5 }).expect(409);
  await send({ url: "https://evil.example/" }).expect(400);
  await send({ url: "//evil.example" }).expect(400);
  await send({ title: "x".repeat(66) }).expect(400);
  // alerts switched off on this server: refused, not "sent" to nobody
  await send().expect(409);
  config.PUSH_ALERTS = "on";
  await send().expect(202);
  // the run goes out (whoever is awake now gets it once). Sending started a
  // run of its own, on the real clock: if it's daytime in New York it
  // reached Amy already, and if not this one does, at noon Pacific today
  // (3pm in New York). Today, not a fixed date: when she got it decides
  // who a second alert would reach
  await sendAnnouncements(new Date(todayInPacificAt(12)));
  expect(sent).toEqual(["ExponentPushToken[amyreads-device-token]"]);
  const line = await prisma.ownerAction.findFirst({
    where: { action: "push.send" },
  });
  expect(line?.after).toMatchObject({ title: "Hello", readers: 1, reached: 1 });
  // a second press: Amy has just had one, so nobody would get it
  expect(
    (await boss.post("/api/owner/push/count").send(to).expect(200)).body,
  ).toEqual({ readers: 0, heardLately: 1, devices: 0 });
  await send().expect(400);
  // and with a reader who hasn't had one: refused, it's too soon
  await account("gusjoined");
  await send().expect(429);
  expect(sent).toHaveLength(1);
  expect(
    await prisma.ownerAction.count({ where: { action: "push.send" } }),
  ).toBe(1);

  // a moderator can't send, or count
  await account("miamoderates", false);
  await prisma.user.update({
    where: { username: "miamoderates" },
    data: { role: "moderator" },
  });
  const mia = await signedIn("miamoderates");
  await mia.post("/api/owner/push/count").send(to).expect(403);
});

test("Premium readers, one series' readers, one reader", async () => {
  const { amy } = await readers();
  const gus = await account("guspremium");
  await prisma.user.update({
    where: { id: gus },
    data: { plan: "collector", planUntil: new Date(Date.now() + 86_400_000) },
  });
  await prisma.manga.create({ data: { userId: amy, name: "Frieren" } });
  await account(OWNER, false);
  const boss = await signedIn(OWNER);
  const count = async (to: object) =>
    (await boss.post("/api/owner/push/count").send(to).expect(200)).body
      .readers;
  expect(await count({ audience: "premium" })).toBe(1);
  expect(await count({ audience: "series", series: "frieren" })).toBe(1);
  expect(await count({ audience: "reader", username: "GUSPREMIUM" })).toBe(1);
  await boss
    .post("/api/owner/push/count")
    .send({ audience: "reader", username: "nobodyhere" })
    .expect(404);
});

test("a username or series with _ or % in it finds only itself", async () => {
  await readers();
  await account("a_bc_reader");
  await account("axbcxreader");
  await account(OWNER, false);
  const boss = await signedIn(OWNER);
  // (alerts on for the two new readers: no prefs, so yes)
  const count = async (to: object) =>
    (await boss.post("/api/owner/push/count").send(to).expect(200)).body
      .readers;
  expect(await count({ audience: "reader", username: "a_bc_reader" })).toBe(1);
  await boss
    .post("/api/owner/push/count")
    .send({ audience: "reader", username: "a%" })
    .expect(404);
  const amy = await prisma.user.findFirst({ where: { username: "amyreads" } });
  await prisma.manga.create({ data: { userId: amy!.id, name: "100% Pure" } });
  expect(await count({ audience: "series", series: "100% Pure" })).toBe(1);
  expect(await count({ audience: "series", series: "100%" })).toBe(0);
});

// one buzz a day, the owner's and the reader's own alerts together, and the
// owner's at most one in three days to anyone (pushSender.ts)
test("an alert today already: the owner's waits for tomorrow, and then theirs waits", async () => {
  const amy = await account("amyreads");
  config.PUSH_ALERTS = "on";
  const sentTo: string[] = [];
  const sendExpo = async (_token: string, alert: { title: string }) => {
    sentTo.push(alert.title);
    return "sent" as const;
  };
  // noon in New York, Dec 15: they had their own alert this morning
  const noon = new Date("2026-12-15T17:00:00Z");
  await prisma.digestItem.create({
    data: { userId: amy, item: "push:batch:2026-12-15", sentAt: noon },
  });
  const send = (id: string, at: Date) =>
    sendAnnouncement(id, null, { ...message, tag: "t" }, { sendExpo, now: at });
  expect(await send("1", noon)).toMatchObject({ readers: 0 });
  expect(sentTo).toEqual([]);
  // the next day: it goes, and counts as that day's buzz
  const tomorrow = new Date("2026-12-16T17:00:00Z");
  expect(await send("1", tomorrow)).toMatchObject({ readers: 1 });
  expect(
    await prisma.digestItem.findFirst({
      where: { userId: amy, item: "push:batch:2026-12-16" },
    }),
  ).not.toBeNull();
  // another of the owner's two days on: left out, and the count says so
  const later = new Date("2026-12-18T17:00:00Z");
  expect(await countAnnouncement(null, later)).toMatchObject({
    readers: 0,
    heardLately: 1,
  });
  expect(await send("2", later)).toMatchObject({ readers: 0 });
  // after three days, it goes
  const after = new Date("2026-12-19T18:00:00Z");
  expect(await send("3", after)).toMatchObject({ readers: 1 });
  expect(sentTo).toEqual(["Hello", "Hello"]);
});
