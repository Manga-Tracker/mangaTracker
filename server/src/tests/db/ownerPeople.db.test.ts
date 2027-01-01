// The owner area's People (src/owner/people*.ts), with a real database:
// finding readers, one reader's page, and every change to them going into
// the log and coming back out of it when undone
import request from "supertest";
import { app } from "../../app.js";
import config from "../../config/config.js";
import userQueries from "../../models/userQueries.js";
import { purgeDeleted } from "../../owner/purgeDeleted.js";
import { forgetStanding } from "../../owner/standing.js";
import { volumeList } from "../../owner/peopleRouter.js";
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
type Agent = ReturnType<typeof request.agent>;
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
const signIn = (name: string) =>
  request(app)
    .post("/api/auth/login")
    .send({ username: name, password: PASSWORD });
const lastLine = async () =>
  (await prisma.ownerAction.findFirst({ orderBy: { id: "desc" } }))!;
const undoLast = async (boss: Agent) =>
  boss
    .post(`/api/owner/log/${(await lastLine()).id}/undo`)
    .send({ reason: "undoing it" });
const why = { reason: "asked by email" };

test("readers are found, filtered and counted", async () => {
  const boss = await reader(OWNER);
  const amy = await reader("amyreads");
  await reader("benbrowses");
  await prisma.manga.create({
    data: { userId: amy.id, name: "Frieren", ownedList: [1, 2, 3] },
  });
  await prisma.user.update({
    where: { id: amy.id },
    data: { recoveryEmail: "amy@example.com" },
  });
  const all = (await boss.agent.get("/api/owner/people")).body;
  expect(all.people.map((p: { name: string }) => p.name).sort()).toEqual([
    "amyreads",
    "benbrowses",
    OWNER,
  ]);
  expect(all.counts.all).toBe(3);
  expect(all.counts.never).toBe(2);
  const never = (
    await boss.agent.get("/api/owner/people").query({ filter: "never" })
  ).body.people.map((p: { name: string }) => p.name);
  expect(never).not.toContain("amyreads");
  const amyRow = all.people.find(
    (p: { name: string }) => p.name === "amyreads",
  );
  expect(amyRow).toMatchObject({ series: 1, volumes: 3, signIn: "password" });
  // by part of a name, and by a whole email
  const byName = await boss.agent.get("/api/owner/people").query({ q: "ben" });
  expect(byName.body.people).toHaveLength(1);
  const byEmail = await boss.agent
    .get("/api/owner/people")
    .query({ q: "AMY@example.com" });
  expect(byEmail.body.people[0].name).toBe("amyreads");
  // a % in the search is a %, not "anything"
  const percent = await boss.agent.get("/api/owner/people").query({ q: "%" });
  expect(percent.body.people).toHaveLength(0);
});

test("a reader's page has their shelf, reviews and follows", async () => {
  const boss = await reader(OWNER);
  const amy = await reader("amyreads");
  await prisma.manga.create({
    data: { userId: amy.id, name: "Frieren", bookmark: 40 },
  });
  await prisma.manga.create({
    data: { userId: amy.id, name: "Vagabond", planned: true },
  });
  await prisma.manga.create({
    data: { userId: amy.id, name: "Monster", status: true },
  });
  await prisma.volumeReview.create({
    data: { userId: amy.id, seriesSlug: "frieren", volume: 1, rating: 5 },
  });
  const page = (await boss.agent.get(`/api/owner/people/${amy.id}`)).body;
  expect(page.name).toBe("amyreads");
  // where they are with each series: reading (and the chapter), To read,
  // finished
  const where = Object.fromEntries(
    page.shelf.map(
      (m: { name: string; reading: string; bookmark: number | null }) => [
        m.name,
        [m.reading, m.bookmark],
      ],
    ),
  );
  expect(where).toEqual({
    Frieren: ["reading", 40],
    Vagabond: ["toRead", null],
    Monster: ["finished", null],
  });
  expect(page.reviews).toHaveLength(1);
  expect(page.sessions).toBe(1);
  await boss.agent.get("/api/owner/people/999999").expect(404);
});

test("a viewer sees readers but changes none, and nobody else gets in", async () => {
  await reader(OWNER);
  const vic = await reader("vicviews", "viewer");
  const amy = await reader("amyreads");
  await vic.agent.get("/api/owner/people").expect(200);
  // the steps a new reader reached are the owner's to see
  await prisma.firstStep.create({ data: { userId: amy.id, step: "shelf" } });
  const page = await vic.agent.get(`/api/owner/people/${amy.id}`).expect(200);
  expect(page.body.firstSteps).toEqual([]);
  await vic.agent
    .patch(`/api/owner/people/${amy.id}/username`)
    .send({ username: "amynew", ...why })
    .expect(403);
  await amy.agent.get("/api/owner/people").expect(404);
});

test("the owner's own account isn't changed from here", async () => {
  const boss = await reader(OWNER);
  await boss.agent
    .post(`/api/owner/people/${boss.id}/suspend`)
    .send({ until: "2099-01-01", ...why })
    .expect(409);
});

test("renaming is logged, refuses a taken or kept name, and is undone", async () => {
  const boss = await reader(OWNER);
  const amy = await reader("amyreads");
  await reader("benbrowses");
  await boss.agent
    .patch(`/api/owner/people/${amy.id}/username`)
    .send({ username: "BenBrowses", ...why })
    .expect(409);
  await boss.agent
    .patch(`/api/owner/people/${amy.id}/username`)
    .send({ username: "admin", ...why })
    .expect(409);
  await boss.agent
    .patch(`/api/owner/people/${amy.id}/username`)
    .send({ username: "amynew", ...why })
    .expect(204);
  expect((await lastLine()).before).toEqual({ username: "amyreads" });
  expect((await undoLast(boss.agent)).status).toBe(204);
  const back = await prisma.user.findUnique({ where: { id: amy.id } });
  expect(back!.username).toBe("amyreads");
});

test("Premium is given until a day and taken back; a store's is left to it", async () => {
  const boss = await reader(OWNER);
  const amy = await reader("amyreads");
  await boss.agent
    .put(`/api/owner/people/${amy.id}/premium`)
    .send({ until: "2099-06-30", ...why })
    .expect(204);
  let user = await prisma.user.findUnique({ where: { id: amy.id } });
  expect(user!.plan).toBe("collector");
  expect(user!.planUntil!.getUTCFullYear()).toBe(2099);
  expect((await undoLast(boss.agent)).status).toBe(204);
  user = await prisma.user.findUnique({ where: { id: amy.id } });
  expect(user!.plan).toBe("free");
  expect(user!.planUntil).toBeNull();
  // paid through the App Store: taking it away is the store's to do
  await prisma.user.update({
    where: { id: amy.id },
    data: {
      plan: "collector",
      planUntil: new Date("2099-01-01"),
      appleSubscription: "tx-1",
    },
  });
  await boss.agent
    .put(`/api/owner/people/${amy.id}/premium`)
    .send({ until: null, ...why })
    .expect(409);
});

test("a suspended reader is signed out, told why at sign-in, and let back in", async () => {
  const boss = await reader(OWNER);
  const amy = await reader("amyreads");
  await boss.agent
    .post(`/api/owner/people/${amy.id}/suspend`)
    .send({ until: "2099-01-01", message: "Spam in reviews.", ...why })
    .expect(204);
  // their open session is gone
  await amy.agent.get("/api/account").expect(401);
  const refused = await signIn("amyreads");
  expect(refused.status).toBe(403);
  expect(refused.body.error[0].msg).toMatch(
    /suspended until .*2099.*Spam in reviews/,
  );
  await boss.agent
    .post(`/api/owner/people/${amy.id}/unsuspend`)
    .send(why)
    .expect(204);
  await signIn("amyreads").then((res) => expect(res.status).toBe(200));
});

test("a deleted account is closed at once, undone within 30 days, erased after", async () => {
  const boss = await reader(OWNER);
  const amy = await reader("amyreads");
  await prisma.user.update({
    where: { id: amy.id },
    data: { shareEnabled: true, shareCode: "amycode123" },
  });
  const review = await prisma.volumeReview.create({
    data: { userId: amy.id, seriesSlug: "frieren", volume: 1, rating: 5 },
  });
  await boss.agent
    .post(`/api/owner/people/${amy.id}/delete`)
    .send(why)
    .expect(200);
  let user = await prisma.user.findUnique({ where: { id: amy.id } });
  expect(user!.deletingAt).not.toBeNull();
  expect(user!.shareEnabled).toBe(false);
  expect(
    (await prisma.volumeReview.findUnique({ where: { id: review.id } }))!
      .status,
  ).toBe("hidden");
  expect((await signIn("amyreads")).status).toBe(403);
  // undone: open again, as it was
  expect((await undoLast(boss.agent)).status).toBe(204);
  user = await prisma.user.findUnique({ where: { id: amy.id } });
  expect(user!.deletingAt).toBeNull();
  expect(user!.shareEnabled).toBe(true);
  expect(
    (await prisma.volumeReview.findUnique({ where: { id: review.id } }))!
      .status,
  ).toBe("shown");
  // deleted again: kept for 30 days, erased after
  await boss.agent
    .post(`/api/owner/people/${amy.id}/delete`)
    .send(why)
    .expect(200);
  expect(await purgeDeleted(new Date(Date.now() + 29 * 86_400_000))).toBe(0);
  expect(await purgeDeleted(new Date(Date.now() + 31 * 86_400_000))).toBe(1);
  expect(await prisma.user.findUnique({ where: { id: amy.id } })).toBeNull();
});

test("their shelf is added to, changed and taken from, and put back", async () => {
  const boss = await reader(OWNER);
  const amy = await reader("amyreads");
  const added = await boss.agent
    .post(`/api/owner/people/${amy.id}/shelf`)
    .send({ name: "Frieren", ...why })
    .expect(201);
  const mangaId = added.body.id;
  await boss.agent
    .patch(`/api/owner/people/${amy.id}/shelf/${mangaId}`)
    .send({ owned: "1-3, 5", rating: 5, ...why })
    .expect(204);
  let row = await prisma.manga.findUnique({ where: { id: mangaId } });
  expect(row!.ownedList).toEqual([1, 2, 3, 5]);
  expect(row!.rating).toBe(5);
  await boss.agent
    .patch(`/api/owner/people/${amy.id}/shelf/${mangaId}`)
    .send({ owned: "one to three", ...why })
    .expect(400);
  await boss.agent
    .delete(`/api/owner/people/${amy.id}/shelf/${mangaId}`)
    .send(why)
    .expect(204);
  expect(await prisma.manga.findUnique({ where: { id: mangaId } })).toBeNull();
  expect((await undoLast(boss.agent)).status).toBe(204);
  row = await prisma.manga.findUnique({ where: { id: mangaId } });
  expect(row).toMatchObject({ name: "Frieren", ownedList: [1, 2, 3, 5] });
  // a series on someone else's shelf isn't theirs to change
  const ben = await reader("benbrowses");
  await boss.agent
    .delete(`/api/owner/people/${ben.id}/shelf/${mangaId}`)
    .send(why)
    .expect(404);
});

test("signing a reader out ends their sessions; exporting is logged", async () => {
  const boss = await reader(OWNER);
  const amy = await reader("amyreads");
  const out = await boss.agent
    .post(`/api/owner/people/${amy.id}/sign-out`)
    .send(why)
    .expect(200);
  expect(out.body.ended).toBe(1);
  await amy.agent.get("/api/account").expect(401);
  await boss.agent
    .post(`/api/owner/people/${amy.id}/export`)
    .send({ reason: "they asked for their data" })
    .expect(200)
    .expect("Content-Disposition", /attachment/);
  // never as a GET a link on another site could set off
  await boss.agent.get(`/api/owner/people/${amy.id}/export`).expect(404);
  expect((await lastLine()).action).toBe("user.export");
});

test("volume lists are read the way they're written", () => {
  expect(volumeList("1-4, 6")).toEqual([1, 2, 3, 4, 6]);
  expect(volumeList("3,1,1")).toEqual([1, 3]);
  expect(volumeList("")).toEqual([]);
  expect(volumeList("4-1")).toBeNull();
  expect(volumeList("1-9999")).toBeNull();
  expect(volumeList("vol 2")).toBeNull();
});

test("a session left open is ended on its next request once suspended", async () => {
  const boss = await reader(OWNER);
  const amy = await reader("amyreads");
  await amy.agent.get("/api/account").expect(200);
  // suspended straight in the database, as a session restored by a request
  // in flight would leave it: the next request still ends it
  await prisma.user.update({
    where: { id: amy.id },
    data: { suspendedUntil: new Date("2099-01-01") },
  });
  forgetStanding(amy.id);
  await amy.agent.get("/api/account").expect(401);
  void boss;
});

test("undoing an old change never overwrites a newer one", async () => {
  const boss = await reader(OWNER);
  const amy = await reader("amyreads");
  await boss.agent
    .put(`/api/owner/people/${amy.id}/premium`)
    .send({ until: "2099-06-30", ...why })
    .expect(204);
  const first = await lastLine();
  await boss.agent
    .put(`/api/owner/people/${amy.id}/premium`)
    .send({ until: "2099-12-31", ...why })
    .expect(204);
  const refused = await boss.agent
    .post(`/api/owner/log/${first.id}/undo`)
    .send(why);
  expect(refused.status).toBe(409);
  expect(refused.body.error[0].msg).toMatch(/changed again/);
  const user = await prisma.user.findUnique({ where: { id: amy.id } });
  expect(user!.planUntil!.getUTCFullYear()).toBe(2100);
});

test("Premium is never given to an early or lifetime account", async () => {
  const boss = await reader(OWNER);
  const amy = await reader("amyreads");
  await prisma.user.update({ where: { id: amy.id }, data: { plan: "early" } });
  await boss.agent
    .put(`/api/owner/people/${amy.id}/premium`)
    .send({ until: "2099-06-30", ...why })
    .expect(409);
  expect((await prisma.user.findUnique({ where: { id: amy.id } }))!.plan).toBe(
    "early",
  );
});

test("days are Pacific in summer too, and a day that doesn't exist is refused", async () => {
  const boss = await reader(OWNER);
  const amy = await reader("amyreads");
  await boss.agent
    .post(`/api/owner/people/${amy.id}/suspend`)
    .send({ until: "2099-07-04", ...why })
    .expect(204);
  const user = await prisma.user.findUnique({ where: { id: amy.id } });
  // the last moment of July 4 in Los Angeles: 06:59:59.999 on the 5th, UTC
  expect(user!.suspendedUntil!.toISOString()).toBe("2099-07-05T06:59:59.999Z");
  await boss.agent
    .put(`/api/owner/people/${amy.id}/premium`)
    .send({ until: "2099-02-31", ...why })
    .expect(400);
});

test("a series put back comes with its owned books, and only what was changed changes", async () => {
  const boss = await reader(OWNER);
  const amy = await reader("amyreads");
  const series = await prisma.manga.create({
    data: { userId: amy.id, name: "Frieren", volumesOwned: 12, rating: 4 },
  });
  await prisma.ownedBook.create({
    data: { mangaId: series.id, number: 1, isbn13: "9781974725762" },
  });
  // only the rating: the count of 12 stays
  await boss.agent
    .patch(`/api/owner/people/${amy.id}/shelf/${series.id}`)
    .send({ rating: "5", ...why })
    .expect(204);
  let row = await prisma.manga.findUnique({ where: { id: series.id } });
  expect(row).toMatchObject({ volumesOwned: 12, rating: 5 });
  await boss.agent
    .delete(`/api/owner/people/${amy.id}/shelf/${series.id}`)
    .send(why)
    .expect(204);
  expect(await prisma.ownedBook.count({ where: { mangaId: series.id } })).toBe(
    0,
  );
  await undoLast(boss.agent).then((res) => expect(res.status).toBe(204));
  row = await prisma.manga.findUnique({ where: { id: series.id } });
  expect(row).toMatchObject({ name: "Frieren", volumesOwned: 12, rating: 5 });
  expect(await prisma.ownedBook.count({ where: { mangaId: series.id } })).toBe(
    1,
  );
});

test("a helper never sees the owner's notes; erasing scrubs the log's copies", async () => {
  const boss = await reader(OWNER);
  const vic = await reader("vicviews", "viewer");
  const amy = await reader("amyreads");
  await boss.agent
    .put(`/api/owner/people/${amy.id}/note`)
    .send({ note: "Found us on Reddit" })
    .expect(204);
  expect((await boss.agent.get(`/api/owner/people/${amy.id}`)).body.note).toBe(
    "Found us on Reddit",
  );
  expect((await vic.agent.get(`/api/owner/people/${amy.id}`)).body.note).toBe(
    "",
  );
  await boss.agent
    .patch(`/api/owner/people/${amy.id}/username`)
    .send({ username: "amynew", ...why })
    .expect(204);
  await boss.agent
    .post(`/api/owner/people/${amy.id}/delete`)
    .send(why)
    .expect(200);
  await purgeDeleted(new Date(Date.now() + 31 * 86_400_000));
  const lines = await prisma.ownerAction.findMany({
    where: { targetUserId: amy.id },
  });
  expect(lines.map((l) => l.action)).toContain("user.erase");
  expect(lines.every((l) => l.before === null && l.after === null)).toBe(true);
});

test("a moderator works the review queues, a viewer doesn't", async () => {
  await reader(OWNER);
  const mia = await reader("miamoderates", "moderator");
  const vic = await reader("vicviews", "viewer");
  await mia.agent.get("/api/reviews/reported").expect(200);
  await mia.agent.get("/api/stats/waiting").expect(200);
  await vic.agent.get("/api/reviews/reported").expect(403);
  // the owner's own pages stay the owner's
  await mia.agent.get("/api/stats").expect(404);
});

test("an erased account's lines can't be undone; history isn't counted twice", async () => {
  const boss = await reader(OWNER);
  const amy = await reader("amyreads");
  const series = await prisma.manga.create({
    data: { userId: amy.id, name: "Frieren", ownedList: [1, 2] },
  });
  const eventsBefore = await prisma.shelfEvent.count({
    where: { userId: amy.id },
  });
  await boss.agent
    .delete(`/api/owner/people/${amy.id}/shelf/${series.id}`)
    .send(why)
    .expect(204);
  await undoLast(boss.agent).then((res) => expect(res.status).toBe(204));
  expect(await prisma.shelfEvent.count({ where: { userId: amy.id } })).toBe(
    eventsBefore,
  );
  expect(
    await prisma.shelfEvent.count({
      where: { userId: amy.id, mangaId: series.id },
    }),
  ).toBe(eventsBefore);
  // the highest volume, not how many
  await boss.agent
    .patch(`/api/owner/people/${amy.id}/shelf/${series.id}`)
    .send({ owned: "1, 4", ...why })
    .expect(204);
  expect(
    (await prisma.manga.findUnique({ where: { id: series.id } }))!.volumesOwned,
  ).toBe(4);
  // erased: the lines stay, with nothing to put back
  await boss.agent
    .post(`/api/owner/people/${amy.id}/delete`)
    .send(why)
    .expect(200);
  await purgeDeleted(new Date(Date.now() + 31 * 86_400_000));
  const edit = (await prisma.ownerAction.findFirst({
    where: { targetUserId: amy.id, action: "shelf.edit" },
  }))!;
  await boss.agent.post(`/api/owner/log/${edit.id}/undo`).send(why).expect(409);
  const shown = (await boss.agent.get("/api/owner/log")).body.lines.find(
    (l: { id: string }) => l.id === edit.id.toString(),
  );
  expect(shown.canUndo).toBe(false);
});

test("an account is left out of the stats, logged, and undone", async () => {
  const boss = await reader(OWNER);
  const { id } = await reader("testeramy");
  const counted = (value: unknown, status: number) =>
    boss.agent
      .put(`/api/owner/people/${id}/counted`)
      .send({ counted: value, ...why })
      .expect(status);
  const left = async () =>
    (await prisma.user.findUniqueOrThrow({ where: { id } })).notCounted;
  await counted("no", 400);
  await counted(false, 204);
  expect(await left()).toBe(true);
  expect(await lastLine()).toMatchObject({
    action: "user.counted",
    targetUserId: id,
  });
  // again changes nothing and logs nothing
  const line = (await lastLine()).id;
  await counted(false, 204);
  expect((await lastLine()).id).toBe(line);
  await undoLast(boss.agent).then((r) => expect(r.status).toBeLessThan(300));
  expect(await left()).toBe(false);
});
