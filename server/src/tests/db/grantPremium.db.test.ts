// Premium given away (src/plan/grantPremium.ts): a free account gets a year
// that ends on its own; early members, Premium members and store
// subscribers are left as they are; a dry run writes nothing
import request from "supertest";
import { app } from "../../app.js";
import { grantPremium } from "../../plan/grantPremium.js";
import { membershipFor } from "../../plan/membership.js";
import userQueries from "../../models/userQueries.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const PASSWORD = "a good password";
const DAY_MS = 24 * 60 * 60_000;

const account = async (name: string, data = {}) => {
  const id = (await userQueries.addUser(name, PASSWORD))!;
  await prisma.user.update({ where: { id }, data });
  return id;
};
const planOfUser = (id: number) =>
  prisma.user.findUniqueOrThrow({
    where: { id },
    select: {
      plan: true,
      planUntil: true,
      planRenews: true,
      collectorSince: true,
    },
  });

beforeEach(emptyDb);
afterAll(closeDb);

test("a dry run says who would get it and writes nothing", async () => {
  const id = await account("winner");
  const [result] = await grantPremium(["winner"], { months: 12, apply: false });
  expect(result!.outcome).toBe("would grant");
  expect((await planOfUser(id)).plan).toBe("free");
});

test("a free account gets a year that doesn't renew, whatever the capitals", async () => {
  const id = await account("Winner");
  const now = new Date();
  const [result] = await grantPremium(["wINNER"], {
    months: 12,
    apply: true,
    now,
  });
  expect(result!.outcome).toBe("granted");
  const plan = await planOfUser(id);
  expect(plan.plan).toBe("collector");
  expect(plan.planRenews).toBe(false);
  expect(plan.collectorSince?.getTime()).toBe(now.getTime());
  // a year on, give or take a leap day
  const days = (plan.planUntil!.getTime() - now.getTime()) / DAY_MS;
  expect(days).toBeGreaterThanOrEqual(365);
  expect(days).toBeLessThanOrEqual(366);
  // the member card: Premium since now, ends (doesn't renew), no store plan
  const card = await membershipFor(id);
  expect(card).toMatchObject({
    sinceKind: "collector",
    renews: false,
    period: null,
  });
});

test("the account is Premium on the routes, and free again once it ends", async () => {
  const id = await account("winner");
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: "winner", password: PASSWORD })
    .expect(200);
  await grantPremium(["winner"], { months: 12, apply: true });
  expect(
    (await agent.get("/api/account/plan").set("X-App", "ios")).body.plan,
  ).toBe("collector");
  await prisma.user.update({
    where: { id },
    data: { planUntil: new Date(Date.now() - DAY_MS) },
  });
  expect(
    (await agent.get("/api/account/plan").set("X-App", "ios")).body.plan,
  ).toBe("free");
});

test("early members, Premium members, store subscribers and strangers are skipped", async () => {
  const later = new Date(Date.now() + 30 * DAY_MS);
  const early = await account("early", { plan: "early" });
  const paying = await account("paying", {
    plan: "collector",
    planUntil: later,
    appleSubscription: "2000000000000001",
  });
  const lapsed = await account("lapsed", {
    plan: "collector",
    planUntil: new Date(Date.now() - DAY_MS),
    googlePurchaseToken: "old-token",
  });
  const results = await grantPremium(["early", "paying", "lapsed", "nobody"], {
    months: 12,
    apply: true,
  });
  expect(results.map((r) => r.outcome)).toEqual([
    "early member",
    "already Premium",
    "store subscription",
    "not found",
  ]);
  expect((await planOfUser(early)).plan).toBe("early");
  expect((await planOfUser(paying)).planUntil).toEqual(later);
  expect((await planOfUser(lapsed)).planUntil!.getTime()).toBeLessThan(
    Date.now(),
  );
});

test("running it twice gives nothing twice", async () => {
  await account("winner");
  await grantPremium(["winner"], { months: 12, apply: true });
  const [again] = await grantPremium(["winner"], { months: 12, apply: true });
  expect(again!.outcome).toBe("already Premium");
});
