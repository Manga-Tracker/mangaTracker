// The owner's stats page on a real database (stats/): only the owner reads
// it, a visit is kept once a day, and a store click is counted without a name
import request from "supertest";
import { app } from "../../app.js";
import config from "../../config/config.js";
import { siteStats } from "../../models/siteStats.js";
import { readerStats } from "../../owner/ownerStats.js";
import { siteUse } from "../../stats/siteUse.js";
import { noteVisit, statsDay } from "../../stats/visits.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";
import { member, signedIn } from "./reviewHelpers.js";

const savedOwner = config.ADMIN_USERNAME;
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);

let owner: number;
let reader: number;
beforeEach(async () => {
  await emptyDb();
  await prisma.storeClick.deleteMany();
  config.ADMIN_USERNAME = "theowner";
  owner = await member("theowner", null);
  reader = await member("reader", null);
});
afterAll(async () => {
  await prisma.storeClick.deleteMany();
  config.ADMIN_USERNAME = savedOwner;
  await closeDb();
});

test("only the owner can read the stats", async () => {
  await request(app).get("/api/stats").expect(404);
  await (await signedIn("reader")).get("/api/stats").expect(404);
  const res = await (await signedIn("theowner")).get("/api/stats").expect(200);
  expect(res.headers["cache-control"]).toBe("no-store");
  expect(res.body.days).toHaveLength(30);
  expect(JSON.stringify(res.body)).not.toContain("password");
});

test("opening the site keeps one visit a day", async () => {
  const agent = await signedIn("reader");
  await agent.get("/api/auth/me").expect(200);
  await agent.get("/api/auth/me").expect(200);
  const kept = await prisma.userVisit.findMany();
  expect(kept).toEqual([{ userId: reader, day: statsDay() }]);
});

// opened in the phone app (its header on every request): noted on the
// account, so emails don't ask them to download it (digest/hasApp.ts)
test("opening the app notes it on the account; the website doesn't", async () => {
  const agent = await signedIn("reader");
  await agent.get("/api/auth/me").expect(200);
  const seen = async () =>
    (await prisma.user.findUniqueOrThrow({ where: { id: reader } })).appSeenAt;
  expect(await seen()).toBeNull();
  await agent.get("/api/auth/me").set("X-App", "ios").expect(200);
  const first = await seen();
  expect(first).not.toBeNull();
  // again the same day: not written again
  await agent.get("/api/auth/me").set("X-App-Pass", "anything").expect(200);
  expect(await seen()).toEqual(first);
  // a day on, it is
  await noteVisit(reader, new Date(Date.now() + DAY + 60_000), true);
  expect((await seen())!.getTime()).toBeGreaterThan(first!.getTime());
});

test("a visit's day is the Pacific one", () => {
  expect(statsDay(new Date("2026-12-14T07:59:00Z")).toISOString()).toMatch(
    /^2026-12-13/,
  );
  expect(statsDay(new Date("2026-12-14T08:00:00Z")).toISOString()).toMatch(
    /^2026-12-14/,
  );
});

test("who joined, came back and is active, without the owner", async () => {
  await prisma.user.update({
    where: { id: reader },
    data: { createdAt: ago(9) },
  });
  await noteVisit(reader, ago(9));
  await noteVisit(reader, ago(1));
  await noteVisit(owner);
  const newcomer = await member("newcomer", {});
  await noteVisit(newcomer);

  const use = await siteUse(owner);
  expect(use.people).toMatchObject({
    total: 2,
    joinedToday: 1,
    joinedWeek: 1,
    joinedWeekBefore: 1,
    activeToday: 1,
    activeWeek: 2,
    // visits have only been kept for nine days
    activeWeekBefore: null,
  });
  // the newcomer added a series but hasn't had another day yet
  expect(use.steps).toEqual({ joined: 2, added: 1, cameBack: 1, week: 2 });
  expect(use.days.at(-1)).toMatchObject({ joined: 1, active: 1 });
  expect(use.readers.find((one) => one.id === owner)?.isOwner).toBe(true);
  expect(use.readers.find((one) => one.id === reader)).toMatchObject({
    activeDays: 2,
    lastActive: statsDay(ago(1)).toISOString().slice(0, 10),
  });
});

test("accounts from before join dates were kept aren't counted as joining", async () => {
  const other = await member("other", null);
  await prisma.user.updateMany({
    where: { id: { in: [reader, other] } },
    data: { createdAt: ago(2) },
  });
  const use = await siteUse(owner);
  expect(use.people).toMatchObject({ total: 2, joinedWeek: 0 });
  expect(use.days.every((one) => one.joined === 0)).toBe(true);
  expect(use.readers.find((one) => one.id === reader)?.joinedEarlier).toBe(
    true,
  );
});

test("a deleted account waiting to be erased is in none of the numbers", async () => {
  await noteVisit(reader);
  const numbers = async () => {
    const [use, stats, site] = await Promise.all([
      siteUse(owner),
      readerStats(owner),
      siteStats(),
    ]);
    return { use, stats, site };
  };
  const before = await numbers();
  const gone = await member("gone", {});
  await noteVisit(gone);
  await prisma.volumeReview.create({
    data: { userId: gone, seriesSlug: "x", volume: 1, rating: 1 },
  });
  expect((await numbers()).use.people.total).toBe(2);

  await prisma.user.update({
    where: { id: gone },
    data: { deletingAt: new Date() },
  });
  expect(await numbers()).toEqual(before);

  // undone: back in
  await prisma.user.update({ where: { id: gone }, data: { deletingAt: null } });
  const back = await numbers();
  expect(back.use.readers.map((one) => one.id)).toContain(gone);
  expect(back.stats.active.day).toBe(2);
  expect(back.site.reviews.total).toBe(1);
});

test("a store click is counted by store; other links and the owner's aren't", async () => {
  const click = (agent: ReturnType<typeof request>, url: string) =>
    agent.post("/api/stats/click").send({ url }).expect(204);
  await click(request(app), "https://www.walmart.com/search?q=1");
  await click(request(app), "https://www.walmart.com/search?q=2");
  await click(request(app), "https://anilist.co/manga/1");
  await click(request(app), "https://notwalmart.com/");
  await click(
    (await signedIn("theowner")) as never,
    "https://www.walmart.com/",
  );
  await request(app).post("/api/stats/click").send({}).expect(400);

  const { clicks } = await siteUse(owner);
  expect(clicks.week).toBe(2);
  expect(clicks.stores).toMatchObject([{ store: "Walmart", clicks: 2 }]);
});

test("what waits for the owner is counted, for the owner only", async () => {
  await prisma.animeFix.deleteMany();
  const fix = { slug: "x", name: "X", label: "Season 1", source: "https://x" };
  await prisma.animeFix.createMany({
    data: [fix, { ...fix, status: "accepted" }],
  });
  const review = await prisma.volumeReview.create({
    data: { userId: reader, seriesSlug: "x", volume: 1, rating: 1 },
  });
  await prisma.reviewFlag.create({
    data: { reviewId: review.id, userId: owner, kind: "report" },
  });

  const asReader = await signedIn("reader");
  await asReader.get("/api/stats/waiting").expect(404);
  expect((await asReader.get("/api/account")).body.isSiteOwner).toBeUndefined();

  const asOwner = await signedIn("theowner");
  const { body } = await asOwner.get("/api/stats/waiting").expect(200);
  expect(body).toEqual({ reviews: 1, fixes: 1, books: 0 });
  expect((await asOwner.get("/api/account")).body.isSiteOwner).toBe(true);
  await prisma.animeFix.deleteMany();
});

test("a tester's account and Google's robots are in none of the numbers", async () => {
  await noteVisit(reader);
  const numbers = () =>
    Promise.all([siteUse(owner), readerStats(owner), siteStats()]);
  const before = await numbers();
  const tester = await member("tester", {});
  const robot = await member("robot", {});
  await noteVisit(tester);
  await noteVisit(robot);
  await prisma.user.update({
    where: { id: tester },
    data: { notCounted: true },
  });
  await prisma.user.update({
    where: { id: robot },
    data: { recoveryEmail: "a.b.123@cloudtestlabaccounts.com" },
  });
  expect(await numbers()).toEqual(before);
});
