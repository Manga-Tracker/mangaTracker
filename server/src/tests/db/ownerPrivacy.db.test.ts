// Privacy requests (src/owner/privacyRouter.ts) and the phone apps'
// controls (owner/siteSettings.ts appControls, /api/site/app), with a real
// database: a request noted, due in 30 days, answered with what was done,
// undone; the owner's alone; the apps told the oldest version they may run
import request from "supertest";
import { app } from "../../app.js";
import config from "../../config/config.js";
import userQueries from "../../models/userQueries.js";
import { forgetSettings } from "../../owner/siteSettings.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const OWNER = "chiefowner";
const savedOwner = config.ADMIN_USERNAME;
beforeEach(async () => {
  await emptyDb();
  await prisma.ownerAction.deleteMany();
  await prisma.privacyRequest.deleteMany();
  await prisma.siteSetting.deleteMany();
  forgetSettings();
  config.ADMIN_USERNAME = OWNER;
});
afterEach(() => {
  forgetSettings();
  config.ADMIN_USERNAME = savedOwner;
});
afterAll(async () => {
  await prisma.siteSetting.deleteMany();
  await closeDb();
});

const PASSWORD = "a long password";
async function reader(name: string, role?: string) {
  const id = (await userQueries.addUser(name, PASSWORD))!;
  if (role) await prisma.user.update({ where: { id }, data: { role } });
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: name, password: PASSWORD })
    .expect(200);
  return { agent, id };
}
const why = { reason: "they emailed" };

test("a request noted, due in 30 days, answered, and undone", async () => {
  const boss = await reader(OWNER);
  const amy = await reader("amyreads");
  const add = (over: object) =>
    boss.agent.post("/api/owner/privacy").send({
      kind: "export",
      contact: "Email to support",
      ...over,
      ...why,
    });
  await add({ kind: "sell" }).expect(400);
  await add({ username: "nobodyhere" }).expect(404);
  await add({ receivedOn: "2999-01-01" }).expect(400);
  const made = await add({
    username: "AMYREADS",
    receivedOn: "2026-12-01",
  }).expect(201);
  const list = (await boss.agent.get("/api/owner/privacy").expect(200)).body;
  expect(list.open[0]).toMatchObject({
    kind: "export",
    user: { id: amy.id, username: "amyreads" },
    status: "open",
  });
  expect(
    new Date(list.open[0].dueAt).getTime() -
      new Date(list.open[0].receivedAt).getTime(),
  ).toBe(30 * 86_400_000);
  await boss.agent
    .put(`/api/owner/privacy/${made.body.id}`)
    .send({ status: "done", outcome: "Sent their file", ...why })
    .expect(204);
  await boss.agent
    .put(`/api/owner/privacy/${made.body.id}`)
    .send({ status: "done", ...why })
    .expect(409);
  const line = (await prisma.ownerAction.findFirst({
    where: { action: "privacy.status" },
  }))!;
  await boss.agent.post(`/api/owner/log/${line.id}/undo`).send(why).expect(204);
  expect(
    (await prisma.privacyRequest.findUnique({ where: { id: made.body.id } }))!
      .status,
  ).toBe("open");
  // the reader erased: the request stays, as the record it was answered
  await prisma.user.delete({ where: { id: amy.id } });
  expect(
    (await prisma.privacyRequest.findUnique({ where: { id: made.body.id } }))!
      .userId,
  ).toBeNull();
});

test("the owner's alone", async () => {
  await reader(OWNER);
  const mia = await reader("miamoderates", "moderator");
  await mia.agent.get("/api/owner/privacy").expect(403);
});

test("the phone apps are told the oldest version they may run", async () => {
  const boss = await reader(OWNER);
  const set = (key: string, value: string) =>
    boss.agent.put(`/api/owner/settings/${key}`).send({ value, ...why });
  await set("APP_MIN_IOS", "three").expect(400);
  await set("APP_MIN_IOS", "3.0.7").expect(200);
  await set("APP_NOTICE", "New: box sets").expect(200);
  const told = (await request(app).get("/api/site/app").expect(200)).body;
  expect(told).toMatchObject({
    minVersion: { ios: "3.0.7", android: null },
    notice: { text: "New: box sets" },
  });
});
