// The owner area's foundation (src/owner/): who gets in and how far, the
// recent sign-in its riskiest changes want, and the log every change goes
// into, written with the change or not at all, and undone from it
import { jest } from "@jest/globals";
import request from "supertest";
import { app } from "../../app.js";
import config from "../../config/config.js";
import userQueries from "../../models/userQueries.js";
import { ownerChange } from "../../owner/ownerLog.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const savedOwner = config.ADMIN_USERNAME;
beforeEach(async () => {
  await emptyDb();
  await prisma.ownerAction.deleteMany();
  config.ADMIN_USERNAME = "chiefowner";
});
afterEach(() => {
  config.ADMIN_USERNAME = savedOwner;
  jest.restoreAllMocks();
});
afterAll(closeDb);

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
const giveRole = (
  agent: ReturnType<typeof request.agent>,
  username: string,
  role: string | null,
  reason = "helping with reviews",
) => agent.put("/api/owner/team").send({ username, role, reason });

test("only the owner and those given a role get in", async () => {
  const boss = await reader("chiefowner");
  const mod = await reader("miamoderates", "moderator");
  const someone = await reader("samreads");
  expect((await boss.agent.get("/api/owner/me")).body.role).toBe("owner");
  expect((await mod.agent.get("/api/owner/me")).body.role).toBe("moderator");
  // anyone else is told there's nothing here, as before
  await someone.agent.get("/api/owner/me").expect(404);
  await request(app).get("/api/owner/log").expect(404);
});

test("a viewer sees the log but changes nothing", async () => {
  await reader("chiefowner");
  const viewer = await reader("vicviews", "viewer");
  await reader("samreads");
  await viewer.agent.get("/api/owner/log").expect(200);
  await giveRole(viewer.agent, "samreads", "moderator").expect(403);
  expect(
    (await prisma.user.findFirst({ where: { username: "samreads" } }))!.role,
  ).toBeNull();
});

test("giving a role needs a reason, and is logged with before and after", async () => {
  const boss = await reader("chiefowner");
  const sam = await reader("samreads");
  const noReason = await giveRole(boss.agent, "samreads", "moderator", " ");
  expect(noReason.status).toBe(400);
  await giveRole(boss.agent, "samreads", "moderator").expect(204);
  expect((await prisma.user.findUnique({ where: { id: sam.id } }))!.role).toBe(
    "moderator",
  );
  const log = (await boss.agent.get("/api/owner/log")).body;
  expect(log.lines).toHaveLength(1);
  expect(log.lines[0]).toMatchObject({
    actor: "chiefowner",
    action: "user.role",
    targetUserId: sam.id,
    targetName: "samreads",
    reason: "helping with reviews",
    before: { role: null },
    after: { role: "moderator" },
    canUndo: true,
  });
  // and the reader's own log page finds it
  const theirs = await boss.agent
    .get("/api/owner/log")
    .query({ userId: sam.id });
  expect(theirs.body.lines).toHaveLength(1);
});

test("the owner's role can't be given away or changed", async () => {
  const boss = await reader("chiefowner");
  await giveRole(boss.agent, "chiefowner", "viewer").expect(409);
});

test("a risky change wants a sign-in in the last 30 minutes", async () => {
  const boss = await reader("chiefowner");
  await reader("samreads");
  const now = Date.now();
  jest.spyOn(Date, "now").mockReturnValue(now + 31 * 60 * 1000);
  const late = await giveRole(boss.agent, "samreads", "moderator");
  expect(late.status).toBe(403);
  expect(late.body.signInAgain).toBe(true);
  // seeing still works
  await boss.agent.get("/api/owner/log").expect(200);
  expect((await boss.agent.get("/api/owner/me")).body.freshUntil).toBeNull();
});

test("a change is undone from the log, once", async () => {
  const boss = await reader("chiefowner");
  const sam = await reader("samreads");
  await giveRole(boss.agent, "samreads", "moderator").expect(204);
  const [line] = (await boss.agent.get("/api/owner/log")).body.lines;
  await boss.agent
    .post(`/api/owner/log/${line.id}/undo`)
    .send({ reason: "gave it by mistake" })
    .expect(204);
  expect(
    (await prisma.user.findUnique({ where: { id: sam.id } }))!.role,
  ).toBeNull();
  const lines = (await boss.agent.get("/api/owner/log")).body.lines;
  expect(lines.map((l: { action: string }) => l.action)).toEqual([
    "user.role.undo",
    "user.role",
  ]);
  expect(lines[1].undoneBy).toBe("chiefowner");
  expect(lines[1].canUndo).toBe(false);
  await boss.agent
    .post(`/api/owner/log/${line.id}/undo`)
    .send({ reason: "again" })
    .expect(409);
});

test("a change that fails leaves no line, and a line is never left without its change", async () => {
  const actor = { id: 1, name: "chiefowner" };
  await expect(
    ownerChange(actor, { action: "test.fail", reason: "trying" }, async () => {
      throw new Error("the change failed");
    }),
  ).rejects.toThrow("the change failed");
  expect(await prisma.ownerAction.count()).toBe(0);
  await expect(
    ownerChange(
      actor,
      { action: "test.noreason", reason: "  " },
      async () => 1,
    ),
  ).rejects.toThrow(/reason/);
  expect(await prisma.ownerAction.count()).toBe(0);
});
