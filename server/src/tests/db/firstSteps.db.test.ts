// How far new readers get towards a first series (stats/firstSteps.ts), on a
// real database: what's kept, for whom, and how the owner's page counts it
import request from "supertest";
import { app } from "../../app.js";
import config from "../../config/config.js";
import { personPage } from "../../owner/people.js";
import {
  firstSteps,
  forgetOldSteps,
  noteStep,
  STEPS,
} from "../../stats/firstSteps.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";
import { member, signedIn } from "./reviewHelpers.js";

const savedOwner = config.ADMIN_USERNAME;
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
const kept = async (userId: number) =>
  (await prisma.firstStep.findMany({ where: { userId } }))
    .map((s) => s.step)
    .sort();

let owner: number;
beforeEach(async () => {
  await emptyDb();
  config.ADMIN_USERNAME = "theowner";
  owner = await member("theowner", null);
});
afterAll(async () => {
  config.ADMIN_USERNAME = savedOwner;
  await closeDb();
});

test("each step is kept once, for someone signed in, and only a step we know", async () => {
  const id = await member("newcomer", null);
  const agent = await signedIn("newcomer");
  const say = (who: typeof agent, step: unknown, status = 204) =>
    who.post("/api/stats/step").send({ step }).expect(status);
  await say(agent, "add");
  await say(agent, "add");
  await say(agent, "Berserk", 400);
  await say(request.agent(app), "scanner");
  expect(await prisma.firstStep.count()).toBe(1);
  expect(await kept(id)).toEqual(["add"]);
});

test("nothing is kept after their first week, or once they have a series", async () => {
  const old = await member("old", null);
  await prisma.user.update({ where: { id: old }, data: { createdAt: ago(8) } });
  const collector = await member("collector", {});
  await noteStep(old, "shelf");
  await noteStep(collector, "shelf");
  expect(await prisma.firstStep.count()).toBe(0);
});

test("the owner sees how many reached each step and added a series", async () => {
  const stuck = await member("stuck", null);
  const added = await member("added", null);
  await member("oldapp", null);
  const tester = await member("tester", null);
  for (const id of [stuck, added, tester]) await noteStep(id, "shelf");
  await noteStep(stuck, "searched");
  await noteStep(stuck, "nothing");
  await noteStep(added, "searched");
  await prisma.manga.create({ data: { userId: added, name: "Frieren" } });
  await prisma.user.update({
    where: { id: tester },
    data: { notCounted: true },
  });

  const got = await firstSteps(owner);
  // "oldapp" said nothing: joined, but not followed
  expect(got).toMatchObject({ joined: 3, followed: 2, added: 1 });
  expect(got.steps.map((s) => s.step)).toEqual([...STEPS]);
  const of = (step: string) => got.steps.find((s) => s.step === step);
  expect(of("shelf")).toMatchObject({ people: 2, added: 1 });
  expect(of("searched")).toMatchObject({ people: 2, added: 1 });
  expect(of("nothing")).toMatchObject({ people: 1, added: 0 });
  expect(of("import")).toMatchObject({ people: 0, added: 0 });

  await (await signedIn("stuck")).get("/api/stats/steps").expect(404);
  await (await signedIn("theowner")).get("/api/stats/steps").expect(200);
});

test("before anyone's first step there's nothing to show", async () => {
  await member("newcomer", null);
  expect(await firstSteps(owner)).toEqual({
    since: null,
    joined: 0,
    followed: 0,
    added: 0,
    steps: [],
  });
});

test("steps go after 90 days, and with the account; their data has them", async () => {
  const id = await member("newcomer", null);
  await noteStep(id, "shelf");
  await noteStep(id, "add");
  expect((await personPage(id))?.firstSteps.map((s) => s.step).sort()).toEqual([
    "add",
    "shelf",
  ]);
  await prisma.firstStep.updateMany({
    where: { step: "shelf" },
    data: { at: ago(91) },
  });
  expect(await forgetOldSteps()).toBe(1);
  expect(await kept(id)).toEqual(["add"]);
  await prisma.user.delete({ where: { id } });
  expect(await prisma.firstStep.count()).toBe(0);
});
