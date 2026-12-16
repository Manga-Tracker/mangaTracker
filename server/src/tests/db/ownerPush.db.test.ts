// The owner's alerts to readers (src/owner/pushRouter.ts, push/pushSender.ts
// sendAnnouncement), with a real database and pretend senders: who gets
// one (alerts on, a device that shows it, never closed or suspended), the
// count named before sending, one at a time, the owner's alone
import request from "supertest";
import { app } from "../../app.js";
import config from "../../config/config.js";
import userQueries from "../../models/userQueries.js";
import { countAnnouncement, sendAnnouncement } from "../../push/pushSender.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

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
  expect(await countAnnouncement(null)).toEqual({ readers: 1, devices: 1 });
  config.PUSH_ALERTS = "on";
  const sentTo: string[] = [];
  const result = await sendAnnouncement(
    null,
    { ...message, tag: "t" },
    {
      sendExpo: async (token, alert) => {
        sentTo.push(`${token}:${alert.title}:${alert.url}`);
        return "sent";
      },
    },
  );
  expect(sentTo).toEqual([`ExponentPushToken[amyreads-device-token]:Hello:/deals`]);
  expect(result).toMatchObject({ readers: 1, failed: 0 });
  // one reader named: them only
  expect(await countAnnouncement([amy])).toMatchObject({ readers: 1 });
  expect(await countAnnouncement([])).toMatchObject({ readers: 0 });
});

test("sending names the count, waits a few minutes between, and is the owner's alone", async () => {
  await readers();
  await account(OWNER, false);
  const boss = await signedIn(OWNER);
  const to = { audience: "everyone" };
  const counted = await boss.post("/api/owner/push/count").send(to).expect(200);
  expect(counted.body).toEqual({ readers: 1, devices: 1 });
  const send = (over: object = {}) =>
    boss
      .post("/api/owner/push/send")
      .send({ ...to, ...message, expectReaders: 1, ...why, ...over });
  // a count that's out of date, an address elsewhere, a title too long
  await send({ expectReaders: 5 }).expect(409);
  await send({ url: "https://evil.example/" }).expect(400);
  await send({ url: "//evil.example" }).expect(400);
  await send({ title: "x".repeat(66) }).expect(400);
  await send().expect(202);
  const line = await prisma.ownerAction.findFirst({
    where: { action: "push.send" },
  });
  expect(line?.after).toMatchObject({ title: "Hello", readers: 1 });
  // a second press: refused
  await send().expect(429);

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
