// Other readers' flags on a review, and the site owner's decisions, with a
// real database: two readers make a review a spoiler, three reports hide it,
// and only the owner (ADMIN_USERNAME) sees the reported ones or decides.
import request from "supertest";
import { app } from "../../app.js";
import config from "../../config/config.js";
import { flagReview, writeReview } from "../../reviews/reviews.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";
import {
  cleanReviewSeries,
  good,
  ISBN,
  member,
  saveReviewSeries,
  signedIn,
} from "./reviewHelpers.js";

const savedOwner = config.ADMIN_USERNAME;
beforeEach(async () => {
  await emptyDb();
  await cleanReviewSeries();
  await saveReviewSeries();
  config.ADMIN_USERNAME = "theowner";
});
afterAll(async () => {
  await cleanReviewSeries();
  config.ADMIN_USERNAME = savedOwner;
  await closeDb();
});

// a reader whose account is over a week old: only their reports count
const settled = async (name: string) => {
  const id = await member(name, null);
  await prisma.user.update({
    where: { id },
    data: { createdAt: new Date(Date.now() - 8 * 86_400_000) },
  });
  return id;
};

const page = async (n: number) =>
  (
    await request(app)
      .get(`/api/reviews/volume/${ISBN(n)}`)
      .expect(200)
  ).body;

test("a spoiler: said by the writer, or by two other readers", async () => {
  const writer = await member("writer", { owned: [1, 2] });
  const told = await writeReview(writer, ISBN(1), { ...good, spoiler: true });
  expect(told.spoiler).toBe(true);

  const plain = await writeReview(writer, ISBN(2), good);
  const flagOverTheRoute = (agent: ReturnType<typeof request.agent>) =>
    agent.post(`/api/reviews/${plain.id}/flag`).send({ kind: "spoiler" });
  // not your own, and not signed out
  await flagOverTheRoute(await signedIn("writer")).expect(400);
  await flagOverTheRoute(request.agent(app)).expect(401);
  await member("flagone", null);
  const one = await signedIn("flagone");
  await flagOverTheRoute(one).expect(204);
  // the same reader twice is still one
  await flagOverTheRoute(one).expect(204);
  expect((await page(2)).reviews[0].spoiler).toBe(false);
  await flagReview(plain.id, await member("flagtwo", null), "spoiler");
  expect((await page(2)).reviews[0].spoiler).toBe(true);
  // a flag has to be one of the two kinds
  await one
    .post(`/api/reviews/${plain.id}/flag`)
    .send({ kind: "boring" })
    .expect(400);
});

test("three reports hide a review until the site's owner keeps or removes it", async () => {
  const writerId = await member("writer", { owned: [1] });
  const { id } = await writeReview(writerId, ISBN(1), good);
  // accounts made today report, and nothing happens
  for (const name of ["freshone", "freshtwo", "freshthree"])
    await flagReview(id, await member(name, null), "report");
  expect((await page(1)).reviews).toHaveLength(1);
  const reporters: number[] = [];
  for (const name of ["reportone", "reporttwo", "reportthree"]) {
    expect((await page(1)).reviews).toHaveLength(1);
    reporters.push(await settled(name));
    await flagReview(id, reporters.at(-1)!, "report");
  }
  // gone for everyone but its writer, who is told
  expect(await page(1)).toMatchObject({ count: 0, reviews: [] });
  const writer = await signedIn("writer");
  const theirs = await writer.get(`/api/reviews/volume/${ISBN(1)}`);
  expect(theirs.body.yours).toMatchObject({ hidden: true });
  // and it can't be flagged again while it's hidden
  await expect(
    flagReview(id, await member("late", null), "report"),
  ).rejects.toThrow("gone");

  // only the owner sees the list or decides
  await writer.get("/api/reviews/reported").expect(404);
  await writer
    .post(`/api/reviews/${id}/decide`)
    .send({ keep: true })
    .expect(404);
  await request(app).get("/api/reviews/reported").expect(404);
  await member("theowner", null);
  const owner = await signedIn("theowner");
  const list = (await owner.get("/api/reviews/reported").expect(200)).body;
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({ id, reports: 6, hidden: true });

  // kept: it shows again, with a clean slate
  await owner
    .post(`/api/reviews/${id}/decide`)
    .send({ keep: true })
    .expect(204);
  expect((await page(1)).reviews).toHaveLength(1);
  expect((await owner.get("/api/reviews/reported")).body).toEqual([]);
  // the same readers can't report it away again
  for (const reader of reporters) await flagReview(id, reader, "report");
  expect((await page(1)).reviews).toHaveLength(1);
  expect((await owner.get("/api/reviews/reported")).body).toEqual([]);
  // removed: gone for good
  await owner
    .post(`/api/reviews/${id}/decide`)
    .send({ keep: false })
    .expect(204);
  expect(await prisma.volumeReview.count()).toBe(0);
  await owner
    .post(`/api/reviews/${id}/decide`)
    .send({ keep: true })
    .expect(404);
});

test("the site's numbers are the owner's alone", async () => {
  const writerId = await member("writer", { owned: [1] });
  await writeReview(writerId, ISBN(1), good);
  await member("theowner", null);
  // a reader, and someone signed out, are told there's nothing here
  await (await signedIn("writer")).get("/api/reviews/stats").expect(404);
  await request(app).get("/api/reviews/stats").expect(404);
  const stats = (
    await (await signedIn("theowner")).get("/api/reviews/stats").expect(200)
  ).body;
  expect(stats).toMatchObject({
    readers: 2,
    reviews: { total: 1, week: 1 },
  });
  expect(stats.prices.total).toBeGreaterThanOrEqual(stats.prices.week);
});

test("readers the writer blocked can't report a review away; blocking and reporting still counts", async () => {
  const writerId = await member("writer", { owned: [1] });
  const { id } = await writeReview(writerId, ISBN(1), good);
  const blocked = await Promise.all(
    ["pestone", "pesttwo", "pestthree"].map((name) => settled(name)),
  );
  await prisma.userBlock.createMany({
    data: blocked.map((blockedId) => ({ blockerId: writerId, blockedId })),
  });
  for (const reader of blocked) await flagReview(id, reader, "report");
  expect((await page(1)).reviews).toHaveLength(1);

  // a reader who blocked the writer: their report counts
  const reporters = await Promise.all(
    ["fairone", "fairtwo", "fairthree"].map((name) => settled(name)),
  );
  await prisma.userBlock.create({
    data: { blockerId: reporters[0]!, blockedId: writerId },
  });
  for (const reader of reporters) await flagReview(id, reader, "report");
  expect((await page(1)).reviews).toHaveLength(0);
});
