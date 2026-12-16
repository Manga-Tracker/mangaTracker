// The owner area's Health and Stats numbers (src/owner/health.ts,
// ownerStats.ts), with a real database: errors and crawlers counted by name
// and path only, readers active today, this week and this month, and the
// weeks they come back after joining. The owner's alone
import request from "supertest";
import { app } from "../../app.js";
import config from "../../config/config.js";
import userQueries from "../../models/userQueries.js";
import {
  crawlerName,
  healthNow,
  noteCrawler,
  noteServerError,
} from "../../owner/health.js";
import { readerStats } from "../../owner/ownerStats.js";
import { statsDay } from "../../stats/visits.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const OWNER = "chiefowner";
const savedOwner = config.ADMIN_USERNAME;
beforeEach(async () => {
  await emptyDb();
  config.ADMIN_USERNAME = OWNER;
});
afterEach(() => {
  config.ADMIN_USERNAME = savedOwner;
});
afterAll(closeDb);

test("errors by path only, crawlers by name, the day's alone", async () => {
  noteServerError("GET", "/api/manga/12", new Error("boom\nat line 3"));
  // nothing personal shown: an address, a long token, a share code
  noteServerError(
    "GET",
    "/api/share/AbCdEf123",
    new Error(
      "no row for amy@example.com with token abcdefghijklmnopqrstuvwxyz123",
    ),
  );
  noteCrawler("Mozilla/5.0 (compatible; Applebot/0.1)");
  noteCrawler("Mozilla/5.0 (compatible; Applebot/0.1)");
  // a name made up for the occasion: "Other", never a new name each time
  noteCrawler("SomeNewCrawlerBot/2.0");
  // a day ago: not counted
  noteCrawler("Googlebot/2.1", Date.now() - 26 * 60 * 60 * 1000);
  const health = await healthNow();
  expect(health.errors[1]).toMatchObject({
    where: "GET /api/manga/12",
    message: "boom at line 3",
  });
  expect(health.errors[0]).toMatchObject({
    where: "GET /api/share/[code]",
    message: "no row for [email] with token [token]",
  });
  expect(health.crawlers).toEqual(
    expect.arrayContaining([
      { name: "Applebot", requests: 2 },
      { name: "Other", requests: 1 },
    ]),
  );
  expect(health.crawlers.find((c) => c.name === "Googlebot")).toBeUndefined();
  expect(crawlerName("curl/8")).toBe("Other");
});

test("readers active, sign-ups, coming back, most shelved", async () => {
  const today = statsDay(new Date());
  const ago = (days: number) => new Date(today.getTime() - days * 86_400_000);
  const amy = (await userQueries.addUser("amyreads", "a long password"))!;
  const ben = (await userQueries.addUser("benbrowses", "a long password"))!;
  // joined two weeks ago; Amy came back this week, Ben didn't
  // (each its own moment: accounts sharing one have no known join day)
  for (const [id, hour] of [
    [amy, 20],
    [ben, 21],
  ] as const)
    await prisma.user.update({
      where: { id },
      data: { createdAt: new Date(ago(14).getTime() + hour * 3600_000) },
    });
  await prisma.userVisit.createMany({
    data: [
      { userId: amy, day: today },
      { userId: amy, day: ago(14) },
      { userId: ben, day: ago(14) },
    ],
  });
  await prisma.manga.createMany({
    data: [
      { userId: amy, name: "Frieren" },
      { userId: ben, name: "frieren" },
      { userId: ben, name: "Dandadan" },
    ],
  });
  // (adding a series is a day on the site: Ben's were two weeks ago)
  await prisma.shelfEvent.updateMany({
    where: { userId: ben },
    data: { at: new Date(ago(14).getTime() + 20 * 3600_000) },
  });
  // the owner, active today too: left out of every count
  const owner = (await userQueries.addUser(OWNER, "a long password"))!;
  await prisma.userVisit.create({ data: { userId: owner, day: today } });
  await prisma.manga.create({ data: { userId: owner, name: "Dandadan" } });
  const stats = await readerStats(owner);
  expect(stats.active).toMatchObject({ day: 1, month: 2 });
  expect(stats.stickiness).toBe(50);
  expect(stats.shelved[0]).toMatchObject({ readers: 2 });
  const cohort = stats.cohorts.find((c) => c.size === 2)!;
  // week 0 both; the week they're in now, one of two
  expect(cohort.back[0]).toBe(100);
  expect(cohort.back.at(-1)).toBe(50);
});

test("the owner's alone", async () => {
  await userQueries.addUser("amyreads", "a long password");
  const amy = request.agent(app);
  await amy
    .post("/api/auth/login")
    .send({ username: "amyreads", password: "a long password" })
    .expect(200);
  await amy.get("/api/owner/health").expect(404);
  await amy.get("/api/owner/stats/readers").expect(404);
});
