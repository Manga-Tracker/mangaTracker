// The owner area's Settings and Operations (src/owner/siteSettings.ts,
// operationsRouter.ts), with a real database: switches and limits changed
// without a deploy, read-only mode, the notice, background jobs run and
// paused, redirects, and the restart
import { jest } from "@jest/globals";
import request from "supertest";
import { app } from "../../app.js";
import config from "../../config/config.js";
import { jobs, startEvery } from "../../collector/fillShared.js";
import userQueries from "../../models/userQueries.js";
import { forgetSettings, loadSettings } from "../../owner/siteSettings.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const OWNER = "chiefowner";
const savedOwner = config.ADMIN_USERNAME;
beforeEach(async () => {
  await emptyDb();
  await prisma.ownerAction.deleteMany();
  await prisma.siteSetting.deleteMany();
  await prisma.siteRedirect.deleteMany();
  forgetSettings();
  config.ADMIN_USERNAME = OWNER;
});
afterEach(() => {
  forgetSettings();
  config.ADMIN_USERNAME = savedOwner;
  jest.restoreAllMocks();
});
afterAll(closeDb);

const PASSWORD = "a long password";
async function reader(name: string) {
  const id = (await userQueries.addUser(name, PASSWORD))!;
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: name, password: PASSWORD })
    .expect(200);
  return { agent, id };
}
const why = { reason: "trying it out" };
const lastLine = async () =>
  (await prisma.ownerAction.findFirst({ orderBy: { id: "desc" } }))!;

test("a limit changes at once, is logged, refuses nonsense, and is undone", async () => {
  const boss = await reader(OWNER);
  const railways = config.EBAY_DAILY_LIMIT;
  const saved = await boss.agent
    .put("/api/owner/settings/EBAY_DAILY_LIMIT")
    .send({ value: "1234", ...why })
    .expect(200);
  expect(saved.body.applies).toBe("now");
  expect(config.EBAY_DAILY_LIMIT).toBe(1234);
  const line = await lastLine();
  expect(line.after).toEqual({ key: "EBAY_DAILY_LIMIT", value: "1234" });
  await boss.agent
    .put("/api/owner/settings/EBAY_DAILY_LIMIT")
    .send({ value: "lots", ...why })
    .expect(400);
  await boss.agent
    .put("/api/owner/settings/NOT_A_SETTING")
    .send({ value: "1", ...why })
    .expect(404);
  await boss.agent.post(`/api/owner/log/${line.id}/undo`).send(why).expect(204);
  expect(config.EBAY_DAILY_LIMIT).toBe(railways);
});

test("what the owner set outlives a restart, and Railway's comes back when cleared", async () => {
  const boss = await reader(OWNER);
  const railways = config.PRICE_FILL_DAILY;
  await boss.agent
    .put("/api/owner/settings/PRICE_FILL_DAILY")
    .send({ value: "7", ...why })
    .expect(200);
  forgetSettings();
  expect(config.PRICE_FILL_DAILY).toBe(railways);
  await loadSettings();
  expect(config.PRICE_FILL_DAILY).toBe(7);
  await boss.agent
    .put("/api/owner/settings/PRICE_FILL_DAILY")
    .send({ value: null, ...why })
    .expect(200);
  expect(config.PRICE_FILL_DAILY).toBe(railways);
});

test("settings are the owner's alone", async () => {
  await reader(OWNER);
  const amy = await reader("amyreads");
  await prisma.user.update({
    where: { id: amy.id },
    data: { role: "moderator" },
  });
  await amy.agent.get("/api/owner/settings").expect(403);
});

test("read-only mode stops readers' changes, not looking, signing in or the owner", async () => {
  const boss = await reader(OWNER);
  const amy = await reader("amyreads");
  await boss.agent
    .put("/api/owner/settings/READ_ONLY")
    .send({ value: "on", ...why })
    .expect(200);
  const refused = await amy.agent.post("/api/manga").send({ name: "Frieren" });
  expect(refused.status).toBe(503);
  expect(refused.body.error[0].msg).toMatch(/read-only/);
  await amy.agent.get("/api/manga").expect(200);
  await request(app)
    .post("/api/auth/login")
    .send({ username: "amyreads", password: PASSWORD })
    .expect(200);
  // and the owner turns it off again
  await boss.agent
    .put("/api/owner/settings/READ_ONLY")
    .send({ value: "off", ...why })
    .expect(200);
  expect((await request(app).get("/api/site/notice")).body.readOnly).toBe(
    false,
  );
});

test("the notice is shown to everyone", async () => {
  const boss = await reader(OWNER);
  expect((await request(app).get("/api/site/notice")).body.notice).toBeNull();
  await boss.agent
    .put("/api/owner/settings/SITE_NOTICE")
    .send({ value: "Prices are slow today.", ...why })
    .expect(200);
  await boss.agent
    .put("/api/owner/settings/SITE_NOTICE_TONE")
    .send({ value: "warning", ...why })
    .expect(200);
  expect((await request(app).get("/api/site/notice")).body.notice).toEqual({
    text: "Prices are slow today.",
    tone: "warning",
  });
});

test("a background job is run now, paused, and stays paused across a restart", async () => {
  const boss = await reader(OWNER);
  let runs = 0;
  const timer = startEvery(
    "Test job",
    async () => {
      runs++;
    },
    { everyMs: 3_600_000, firstAfterMs: 3_600_000 },
  );
  try {
    const listed = (await boss.agent.get("/api/owner/jobs")).body.jobs;
    expect(listed.map((j: { name: string }) => j.name)).toContain("Test job");
    await boss.agent
      .post(`/api/owner/jobs/${encodeURIComponent("Test job")}/run`)
      .send(why)
      .expect(202);
    await new Promise((done) => setTimeout(done, 50));
    expect(runs).toBe(1);
    expect(jobs.get("Test job")!.lastEnd).not.toBeNull();
    await boss.agent
      .put(`/api/owner/jobs/${encodeURIComponent("Test job")}`)
      .send({ paused: true, ...why })
      .expect(204);
    expect(jobs.get("Test job")!.paused).toBe(true);
    // the setting is what a restart reads
    forgetSettings();
    await loadSettings();
    const again = startEvery("Test job", async () => {}, {
      everyMs: 3_600_000,
      firstAfterMs: 3_600_000,
    });
    expect(jobs.get("Test job")!.paused).toBe(true);
    clearInterval(again);
    await boss.agent.post("/api/owner/jobs/nope/run").send(why).expect(404);
  } finally {
    clearInterval(timer);
    jobs.delete("Test job");
  }
});

test("old addresses are sent on, only to this site, never the site's own", async () => {
  const boss = await reader(OWNER);
  const put = (from: string, to: string) =>
    boss.agent.put("/api/owner/redirects").send({ from, to, ...why });
  await put("/Terms/", "/privacy").expect(204);
  // another website, however it's written
  for (const to of ["//evil.com", "/\\evil.com", "https://evil.com", "/a\\b"])
    await put("/contact", to).expect(400);
  // the site's own routes and files, in any capitals
  for (const from of [
    "/api/manga",
    "/OWNER",
    "/owner/people",
    "/assets/x.js",
    "/sw.js",
    "/signin",
  ])
    await put(from, "/").expect(400);
  await put("/terms", "/terms/").expect(400);
  // no chains
  await put("/legal", "/terms").expect(400);
  expect(
    (await request(app).get("/api/site/redirects")).body.redirects,
  ).toEqual([["/terms", "/privacy"]]);
  // removed however it's written
  await boss.agent
    .delete("/api/owner/redirects")
    .send({ from: "/TERMS/", ...why })
    .expect(204);
  expect(
    (await request(app).get("/api/site/redirects")).body.redirects,
  ).toEqual([]);
  await boss.agent
    .post(`/api/owner/log/${(await lastLine()).id}/undo`)
    .send(why)
    .expect(204);
  expect(
    (await request(app).get("/api/site/redirects")).body.redirects,
  ).toEqual([["/terms", "/privacy"]]);
});

test("a switch Railway leaves unset still reaches the jobs that read it", async () => {
  const boss = await reader(OWNER);
  const had = "PUSH_ALERTS" in config;
  const before = config.PUSH_ALERTS;
  delete (config as Record<string, unknown>).PUSH_ALERTS;
  try {
    await boss.agent
      .put("/api/owner/settings/PUSH_ALERTS")
      .send({ value: "off", ...why })
      .expect(200);
    expect(config.PUSH_ALERTS).toBe("off");
    const shown = (
      await boss.agent.get("/api/owner/settings")
    ).body.settings.find((s: { key: string }) => s.key === "PUSH_ALERTS");
    expect(shown).toMatchObject({ value: "off", fromOwner: true });
    await boss.agent
      .put("/api/owner/settings/PUSH_ALERTS")
      .send({ value: null, ...why })
      .expect(200);
    expect("PUSH_ALERTS" in config).toBe(false);
  } finally {
    if (had) config.PUSH_ALERTS = before;
  }
});

test("read-only mode still lets the phone apps earn passes, and the team work", async () => {
  const boss = await reader(OWNER);
  const mia = await reader("miamoderates");
  await prisma.user.update({
    where: { id: mia.id },
    data: { role: "moderator" },
  });
  await boss.agent
    .put("/api/owner/settings/READ_ONLY")
    .send({ value: "on", ...why })
    .expect(200);
  const app_ = await request(app).post("/api/app/challenge").send({});
  expect(JSON.stringify(app_.body)).not.toMatch(/read-only/);
  const decided = await mia.agent
    .post("/api/reviews/999999/decide")
    .send({ keep: true });
  expect(JSON.stringify(decided.body)).not.toMatch(/read-only/);
});

test("restarting is logged, answered, then the server stops for Railway to start", async () => {
  const boss = await reader(OWNER);
  const exit = jest
    .spyOn(process, "exit")
    .mockImplementation((() => undefined) as never);
  await boss.agent.post("/api/owner/restart").send(why).expect(202);
  expect((await lastLine()).action).toBe("server.restart");
  await new Promise((done) => setTimeout(done, 1100));
  expect(exit).toHaveBeenCalledWith(1);
});

test("no redirect loop or chain, however it's reached", async () => {
  const boss = await reader(OWNER);
  const put = (from: string, to: string) =>
    boss.agent.put("/api/owner/redirects").send({ from, to, ...why });
  // a target that lands back on itself once a browser tidies it
  for (const to of ["/old/.", "/x/../old", "/x/%2e%2e/old"])
    await put("/old", to).expect(400);
  // a prefix is not a chain: /a may go somewhere while /about is a target
  await put("/b", "/about").expect(204);
  await put("/a", "/help").expect(204);
  // the loop through Undo: /c -> /d, removed, /d -> /c, then the removal
  // undone. Refused, as it would loop
  await put("/c", "/d").expect(204);
  await boss.agent
    .delete("/api/owner/redirects")
    .send({ from: "/c", ...why })
    .expect(204);
  const removal = await lastLine();
  await put("/d", "/c").expect(204);
  await boss.agent
    .post(`/api/owner/log/${removal.id}/undo`)
    .send(why)
    .expect(400);
  const pairs = (await request(app).get("/api/site/redirects")).body.redirects;
  expect(pairs).toContainEqual(["/d", "/c"]);
  expect(pairs.find((p: string[]) => p[0] === "/c")).toBeUndefined();
});
