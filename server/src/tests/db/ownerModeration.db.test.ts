// Moderation from the owner area: moderators acting on readers (suspend,
// rename, shared shelf) but never on the team, and every review found,
// taken down and put back (src/owner/reviewsRouter.ts)
import request from "supertest";
import { app } from "../../app.js";
import config from "../../config/config.js";
import userQueries from "../../models/userQueries.js";
import { forgetStanding } from "../../owner/standing.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const OWNER = "chiefowner";
const savedOwner = config.ADMIN_USERNAME;
beforeEach(async () => {
  await emptyDb();
  await prisma.ownerAction.deleteMany();
  config.ADMIN_USERNAME = OWNER;
});
afterEach(() => {
  config.ADMIN_USERNAME = savedOwner;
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
const why = { reason: "breaks the rules" };
const day = (fromNow: number) =>
  new Date(Date.now() + fromNow * 86_400_000).toLocaleDateString("en-CA", {
    timeZone: "America/Los_Angeles",
  });

test("a moderator suspends, renames and turns off sharing, for readers only", async () => {
  await reader(OWNER);
  const mod = await reader("helpmod", "moderator");
  const view = await reader("helpview", "viewer");
  const other = await reader("othermod", "moderator");
  const amy = await reader("amyreads");
  await prisma.user.update({
    where: { id: amy.id },
    data: { shareEnabled: true },
  });

  // a viewer can't
  await view.agent
    .post(`/api/owner/people/${amy.id}/suspend`)
    .send({ until: day(3), ...why })
    .expect(403);
  // a moderator: up to 30 days
  await mod.agent
    .post(`/api/owner/people/${amy.id}/suspend`)
    .send({ until: day(60), ...why })
    .expect(403);
  await mod.agent
    .post(`/api/owner/people/${amy.id}/suspend`)
    .send({ until: day(7), ...why })
    .expect(204);
  forgetStanding(amy.id);
  expect(
    (await prisma.user.findUnique({ where: { id: amy.id } }))!.suspendedUntil,
  ).not.toBeNull();
  await mod.agent
    .post(`/api/owner/people/${amy.id}/unsuspend`)
    .send(why)
    .expect(204);
  // a rude name changed; their shared shelf off
  await mod.agent
    .patch(`/api/owner/people/${amy.id}/username`)
    .send({ username: "reader4821", ...why })
    .expect(204);
  await mod.agent
    .put(`/api/owner/people/${amy.id}/sharing`)
    .send({ on: false, ...why })
    .expect(204);
  expect(await prisma.user.findUnique({ where: { id: amy.id } })).toMatchObject(
    { username: "reader4821", shareEnabled: false },
  );

  // never someone on the team
  await mod.agent
    .post(`/api/owner/people/${other.id}/suspend`)
    .send({ until: day(3), ...why })
    .expect(403);
  await mod.agent
    .patch(`/api/owner/people/${view.id}/username`)
    .send({ username: "renamedview", ...why })
    .expect(403);

  // a moderator sees a shared shelf's link; a viewer doesn't
  await prisma.user.update({
    where: { id: amy.id },
    data: { shareEnabled: true, shareCode: "abc123def" },
  });
  const seenByMod = (await mod.agent.get(`/api/owner/people/${amy.id}`)).body;
  expect(seenByMod.sharing.code).toBe("abc123def");
  expect(seenByMod.email).toBeNull();
  const seenByView = (await view.agent.get(`/api/owner/people/${amy.id}`)).body;
  expect(seenByView.sharing.code).toBeNull();

  // and finds the readers sharing a shelf
  const sharing = (
    await mod.agent.get("/api/owner/people").query({ filter: "sharing" })
  ).body.people.map((p: { name: string }) => p.name);
  expect(sharing).toEqual(["reader4821"]);
});

test("every review is found, taken down, put back and undone", async () => {
  const boss = await reader(OWNER);
  const mod = await reader("helpmod", "moderator");
  const view = await reader("helpview", "viewer");
  const amy = await reader("amyreads");
  const ben = await reader("benbrowses");
  const write = (userId: number, isbn13: string, text: string) =>
    prisma.volumeReview.create({
      data: {
        userId,
        isbn13,
        seriesSlug: "frieren",
        volume: 1,
        rating: 4,
        body: text,
      },
    });
  const rude = await write(amy.id, "9781974725762", "Buy cheap pills here");
  await write(ben.id, "9781974725762", "Lovely art");
  await write(ben.id, "9781974725779", "Slow but kind");

  // viewers don't moderate
  await view.agent.get("/api/owner/reviews").expect(403);
  // newest first; by words, by writer, by series
  const all = (await mod.agent.get("/api/owner/reviews").expect(200)).body;
  expect(all.reviews).toHaveLength(3);
  expect(all.reviews[0].body).toBe("Slow but kind");
  const byWords = (
    await mod.agent.get("/api/owner/reviews").query({ q: "PILLS" })
  ).body.reviews;
  expect(byWords.map((r: { id: number }) => r.id)).toEqual([rude.id]);
  const byWriter = (
    await mod.agent.get("/api/owner/reviews").query({ writer: "BenBrowses" })
  ).body.reviews;
  expect(byWriter).toHaveLength(2);
  const bySeries = (
    await mod.agent.get("/api/owner/reviews").query({ series: "frier" })
  ).body.reviews;
  expect(bySeries).toHaveLength(3);
  // a search's % or _ is just a letter
  const oddWords = (await mod.agent.get("/api/owner/reviews").query({ q: "%" }))
    .body.reviews;
  expect(oddWords).toHaveLength(0);

  // reported, then taken down: gone from pages and from To review
  await prisma.reviewFlag.create({
    data: { reviewId: rude.id, userId: ben.id, kind: "report" },
  });
  const takenDown = await mod.agent
    .post(`/api/owner/reviews/${rude.id}/remove`)
    .send(why)
    .expect(204);
  expect(
    (await prisma.volumeReview.findUnique({ where: { id: rude.id } }))!.status,
  ).toBe("removed");
  // the answer names the log line it wrote, and that it can be undone
  const written = await prisma.ownerAction.findFirst({
    orderBy: { id: "desc" },
  });
  expect(takenDown.headers["x-owner-line"]).toBe(`${written!.id};undo`);
  const shown = (
    await request(app).get("/api/reviews/volume/9781974725762").expect(200)
  ).body;
  expect(JSON.stringify(shown)).not.toContain("pills");
  const waiting = (await boss.agent.get("/api/stats/waiting").expect(200)).body;
  expect(waiting.reviews).toBe(0);
  const removed = (
    await mod.agent.get("/api/owner/reviews").query({ status: "removed" })
  ).body.reviews;
  expect(removed).toEqual([
    expect.objectContaining({ id: rude.id, reports: 1 }),
  ]);

  // the log has it, against its writer; the owner undoes it
  const line = (await prisma.ownerAction.findFirst({
    orderBy: { id: "desc" },
  }))!;
  expect(line).toMatchObject({
    action: "review.takedown",
    targetUserId: amy.id,
    target: `review:${rude.id}`,
  });
  await boss.agent
    .post(`/api/owner/log/${line.id}/undo`)
    .send({ reason: "a mistake" })
    .expect(204);
  expect(
    (await prisma.volumeReview.findUnique({ where: { id: rude.id } }))!.status,
  ).toBe("shown");

  // put back by hand works too, and taking down twice is no change
  await mod.agent
    .post(`/api/owner/reviews/${rude.id}/remove`)
    .send(why)
    .expect(204);
  await mod.agent
    .post(`/api/owner/reviews/${rude.id}/remove`)
    .send(why)
    .expect(204);
  expect(
    await prisma.ownerAction.count({ where: { action: "review.takedown" } }),
  ).toBe(2);
  await mod.agent
    .post(`/api/owner/reviews/${rude.id}/show`)
    .send(why)
    .expect(204);
  // a reason is needed; a review that's gone says so
  await mod.agent.post(`/api/owner/reviews/${rude.id}/remove`).expect(400);
  await mod.agent
    .post(`/api/owner/reviews/999999/remove`)
    .send(why)
    .expect(404);
});

test("a moderator's limits: shelves on, the owner's suspensions, the team's reviews", async () => {
  const boss = await reader(OWNER);
  const mod = await reader("helpmod", "moderator");
  const amy = await reader("amyreads");
  const ben = await reader("benbrowses");

  // turning a shelf on is the reader's (or the owner's), never a moderator's
  await mod.agent
    .put(`/api/owner/people/${amy.id}/sharing`)
    .send({ on: true, ...why })
    .expect(403);
  // and never for an account being deleted
  await prisma.user.update({
    where: { id: ben.id },
    data: { deletingAt: new Date() },
  });
  await boss.agent
    .put(`/api/owner/people/${ben.id}/sharing`)
    .send({ on: true, ...why })
    .expect(409);
  await prisma.user.update({
    where: { id: ben.id },
    data: { deletingAt: null },
  });

  // the owner's year-long suspension: a moderator can't lift or shorten it
  await boss.agent
    .post(`/api/owner/people/${amy.id}/suspend`)
    .send({ until: day(365), ...why })
    .expect(204);
  await mod.agent
    .post(`/api/owner/people/${amy.id}/unsuspend`)
    .send(why)
    .expect(403);
  await mod.agent
    .post(`/api/owner/people/${amy.id}/suspend`)
    .send({ until: day(3), ...why })
    .expect(403);
  // a short one, a moderator can
  await boss.agent
    .post(`/api/owner/people/${amy.id}/suspend`)
    .send({ until: day(10), ...why })
    .expect(204);
  await mod.agent
    .post(`/api/owner/people/${amy.id}/unsuspend`)
    .send(why)
    .expect(204);
  forgetStanding(amy.id);

  const write = (userId: number, isbn13: string, text: string) =>
    prisma.volumeReview.create({
      data: {
        userId,
        isbn13,
        seriesSlug: "frieren",
        volume: 1,
        rating: 3,
        body: text,
      },
    });
  const byBoss = await write(
    (await prisma.user.findFirst({ where: { username: OWNER } }))!.id,
    "9781974725762",
    "The owner's own",
  );
  const byMod = await write(mod.id, "9781974725762", "A moderator's");
  // the team's reviews, and their own, aren't a moderator's to change
  for (const review of [byBoss, byMod])
    await mod.agent
      .post(`/api/owner/reviews/${review.id}/remove`)
      .send(why)
      .expect(403);

  // put back is only for one taken down: a reported one goes to To review,
  // one hidden by a deletion stays hidden
  const reported = await prisma.volumeReview.create({
    data: {
      userId: amy.id,
      isbn13: "9781974725779",
      seriesSlug: "frieren",
      volume: 2,
      rating: 1,
      body: "Reported",
      status: "hidden",
    },
  });
  await mod.agent
    .post(`/api/owner/reviews/${reported.id}/show`)
    .send(why)
    .expect(409);
  const benReview = await write(ben.id, "9781974725786", "Ben's words");
  await mod.agent
    .post(`/api/owner/reviews/${benReview.id}/remove`)
    .send(why)
    .expect(204);
  await prisma.user.update({
    where: { id: ben.id },
    data: { deletingAt: new Date() },
  });
  await boss.agent
    .post(`/api/owner/reviews/${benReview.id}/show`)
    .send(why)
    .expect(409);
});

test("a review taken down stays down when its writer deletes it and writes again", async () => {
  await reader(OWNER);
  const mod = await reader("helpmod", "moderator");
  const amy = await reader("amyreads");
  const review = await prisma.volumeReview.create({
    data: {
      userId: amy.id,
      isbn13: "9781974725762",
      seriesSlug: "frieren",
      volume: 1,
      rating: 1,
      body: "Buy cheap pills here",
    },
  });
  await mod.agent
    .post(`/api/owner/reviews/${review.id}/remove`)
    .send(why)
    .expect(204);
  // their delete leaves it; writing over it keeps it down
  const { deleteReview } = await import("../../reviews/reviews.js");
  const { saveReview } = await import("../../reviews/reviewStore.js");
  await deleteReview(amy.id, "9781974725762");
  await saveReview({
    userId: amy.id,
    isbn13: "9781974725762",
    seriesSlug: "frieren",
    volume: 1,
    rating: 5,
    body: "Buy cheap pills here again",
    spoiler: false,
  });
  const rows = await prisma.volumeReview.findMany({
    where: { userId: amy.id },
  });
  expect(rows).toEqual([
    expect.objectContaining({ id: review.id, status: "removed" }),
  ]);
});

test("the old decide route keeps the same rules", async () => {
  const boss = await reader(OWNER);
  const mod = await reader("helpmod", "moderator");
  const amy = await reader("amyreads");
  const make = (userId: number, isbn13: string, status = "hidden") =>
    prisma.volumeReview.create({
      data: {
        userId,
        isbn13,
        seriesSlug: "frieren",
        volume: 1,
        rating: 2,
        body: "x",
        status,
      },
    });
  const decide = (agent: typeof mod.agent, id: number, keep: boolean) =>
    agent.post(`/api/reviews/${id}/decide`).send({ keep });

  // one taken down isn't brought back from here, by anyone
  const down = await make(amy.id, "9781974725762", "removed");
  await decide(mod.agent, down.id, true).expect(409);
  await decide(boss.agent, down.id, true).expect(409);
  // a moderator never removes one for good, nor decides the team's
  const reported = await make(amy.id, "9781974725779");
  await decide(mod.agent, reported.id, false).expect(403);
  const theirs = await make(mod.id, "9781974725786");
  await decide(mod.agent, theirs.id, true).expect(403);
  // one hidden with an account being deleted stays hidden
  const closing = await reader("cleocloses");
  const closingReview = await make(closing.id, "9781974725793");
  await prisma.user.update({
    where: { id: closing.id },
    data: { deletingAt: new Date() },
  });
  await decide(boss.agent, closingReview.id, true).expect(409);
  // keeping a reader's reported review still works for them; the owner may
  // remove one for good
  await decide(mod.agent, reported.id, true).expect(204);
  await decide(boss.agent, theirs.id, false).expect(204);
  expect(
    await prisma.volumeReview.findUnique({ where: { id: theirs.id } }),
  ).toBeNull();
  expect(
    (await prisma.volumeReview.findUnique({ where: { id: down.id } }))!.status,
  ).toBe("removed");
});
