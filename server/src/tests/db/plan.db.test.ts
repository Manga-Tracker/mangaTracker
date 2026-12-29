// The Collector tier through the real routes and a real database: a free
// account on a device where the limits are on can't add past them, and
// nothing changes anywhere else (src/plan/)
import request from "supertest";
import { app } from "../../app.js";
import config from "../../config/config.js";
import userQueries from "../../models/userQueries.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const PASSWORD = "a good password";
// a light novel with its genre given: adding it asks AniList nothing, so the
// tests stay on this computer
const NOVEL = { lightNovel: true, genre: "Action" };
const before = config.COLLECTOR_LIMITS_ON;
const fromBefore = config.FREE_SHELF_25_FROM;

async function reader(plan = "free") {
  const userId = (await userQueries.addUser("reader", PASSWORD))!;
  await prisma.user.update({ where: { id: userId }, data: { plan } });
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: "reader", password: PASSWORD })
    .expect(200);
  return { userId, agent };
}

// a full free shelf: the limit's worth of series, made straight in the database
const fillShelf = (userId: number, count: number, planned = false) =>
  prisma.manga.createMany({
    data: Array.from({ length: count }, (_, i) => ({
      userId,
      name: `${planned ? "Later" : "Series"} ${i + 1}`,
      planned,
    })),
  });

beforeEach(async () => {
  await emptyDb();
  config.COLLECTOR_LIMITS_ON = "ios";
  // begun long ago: every account made here has the 25
  config.FREE_SHELF_25_FROM = "2020-01-01";
});
afterAll(async () => {
  config.COLLECTOR_LIMITS_ON = before;
  config.FREE_SHELF_25_FROM = fromBefore;
  await closeDb();
});

test("a new account starts free", async () => {
  const userId = (await userQueries.addUser("newcomer", PASSWORD))!;
  const user = await prisma.user.findUnique({ where: { id: userId } });
  expect(user?.plan).toBe("free");
});

test("the plan says what's used and what the limits are, on the iPhone only", async () => {
  const { userId, agent } = await reader();
  await fillShelf(userId, 3);
  const ios = (
    await agent.get("/api/account/plan").set("X-App", "ios").expect(200)
  ).body;
  expect(ios).toMatchObject({
    plan: "free",
    limited: true,
    used: { series: 3 },
    calendar: false,
  });
  const web = (await agent.get("/api/account/plan").expect(200)).body;
  expect(web).toMatchObject({
    plan: "free",
    limited: false,
    limits: null,
    calendar: true,
  });
});

test("a full free shelf can't take another series on the iPhone, and keeps what it has", async () => {
  const { userId, agent } = await reader();
  await fillShelf(userId, 25);
  const refused = await agent
    .post("/api/manga")
    .set("X-App", "ios")
    .send({ ...NOVEL, name: "One More", status: false });
  expect(refused.status).toBe(402);
  expect(refused.body).toMatchObject({ code: "collector", what: "series" });
  expect(await prisma.manga.count({ where: { userId } })).toBe(25);
  // the same account on the website: no limit
  await agent
    .post("/api/manga")
    .send({ ...NOVEL, name: "One More", status: false })
    .expect(201);
});

test("a Collector and an early member have no limit", async () => {
  for (const plan of ["collector", "early"]) {
    await emptyDb();
    const { userId, agent } = await reader(plan);
    if (plan === "collector")
      await prisma.user.update({
        where: { id: userId },
        data: { planUntil: new Date(Date.now() + 86_400_000) },
      });
    await fillShelf(userId, 25);
    await agent
      .post("/api/manga")
      .set("X-App", "ios")
      .send({ ...NOVEL, name: "One More", status: false })
      .expect(201);
  }
});

test("a free account's fourth price alert waits for Collector; changing one never does", async () => {
  const { userId, agent } = await reader();
  const isbns = [
    "9781974700011",
    "9781974700028",
    "9781974700035",
    "9781974700042",
  ];
  await prisma.toBuy.createMany({
    data: isbns.map((isbn13) => ({ userId, isbn13 })),
  });
  for (const isbn of isbns.slice(0, 3))
    await agent
      .patch(`/api/to-buy/${isbn}`)
      .set("X-App", "ios")
      .send({ alertCents: 800 })
      .expect(200);
  const fourth = await agent
    .patch(`/api/to-buy/${isbns[3]}`)
    .set("X-App", "ios")
    .send({ alertCents: 800 });
  expect(fourth.status).toBe(402);
  // one already watched: its price can change, and it can be taken off
  await agent
    .patch(`/api/to-buy/${isbns[0]}`)
    .set("X-App", "ios")
    .send({ alertCents: 650 })
    .expect(200);
  await agent
    .patch(`/api/to-buy/${isbns[0]}`)
    .set("X-App", "ios")
    .send({ alertCents: null })
    .expect(200);
});

test("To read isn't counted: it's never refused, and doesn't fill the shelf", async () => {
  const { userId, agent } = await reader();
  await fillShelf(userId, 40, true);
  await fillShelf(userId, 24);
  const plan = await agent.get("/api/account/plan").set("X-App", "ios");
  expect(plan.body).toMatchObject({
    used: { series: 24 },
    limits: { series: 25 },
  });
  // the 25th they're reading fits, and with the shelf full To read still grows
  await agent
    .post("/api/manga")
    .set("X-App", "ios")
    .send({ ...NOVEL, name: "The Last One", status: false })
    .expect(201);
  await agent
    .post("/api/manga")
    .set("X-App", "ios")
    .send({ ...NOVEL, name: "For Later", status: false, planned: true })
    .expect(201);
});

test("starting a To read series needs room; moving to To read, and undoing, never do", async () => {
  const { userId, agent } = await reader();
  await fillShelf(userId, 25);
  await fillShelf(userId, 2, true);
  const [a, b] = await prisma.manga.findMany({
    where: { userId, planned: true },
    orderBy: { id: "asc" },
  });
  const ios = (call: request.Test) => call.set("X-App", "ios");
  await ios(agent.patch(`/api/manga/${a!.id}/planned`))
    .send({ planned: false })
    .expect(402);
  await ios(agent.patch(`/api/manga/${a!.id}/status`))
    .send({ status: true })
    .expect(402);
  await ios(agent.put(`/api/manga/${a!.id}`))
    .send({ name: a!.name, status: false, planned: false })
    .expect(402);
  await ios(agent.post("/api/manga/move-many"))
    .send({ ids: [a!.id, b!.id], to: "reading" })
    .expect(402);
  expect(await prisma.manga.count({ where: { userId, planned: true } })).toBe(
    2,
  );
  // one finished that was already on the shelf: nothing new, never refused
  const on = await prisma.manga.findFirst({
    where: { userId, planned: false },
  });
  await ios(agent.patch(`/api/manga/${on!.id}/status`))
    .send({ status: true })
    .expect(204);
  // one put off for later makes room for one, not for two
  await ios(agent.patch(`/api/manga/${on!.id}/planned`))
    .send({ planned: true })
    .expect(204);
  await ios(agent.post("/api/manga/move-many"))
    .send({ ids: [a!.id, b!.id], to: "finished" })
    .expect(402);
  await ios(agent.patch(`/api/manga/${a!.id}/planned`))
    .send({ planned: false })
    .expect(204);
  // the undo of a move puts back what was there, room or not
  await ios(agent.post("/api/manga/place-many"))
    .send({
      places: [{ id: b!.id, status: false, planned: false, bookmark: 1 }],
    })
    .expect(200);
  // and on the website, starting one is free
  await agent
    .patch(`/api/manga/${on!.id}/planned`)
    .send({ planned: false })
    .expect(204);
});

test("an account made before the 25 began keeps 100", async () => {
  const { userId, agent } = await reader();
  await prisma.user.update({
    where: { id: userId },
    data: { createdAt: new Date("2019-06-01") },
  });
  await fillShelf(userId, 25);
  const plan = await agent.get("/api/account/plan").set("X-App", "ios");
  expect(plan.body.limits.series).toBe(100);
  await agent
    .post("/api/manga")
    .set("X-App", "ios")
    .send({ ...NOVEL, name: "One More", status: false })
    .expect(201);
});

test("already on a full shelf: said so, not offered Premium", async () => {
  const { userId, agent } = await reader();
  await fillShelf(userId, 25);
  await prisma.manga.updateMany({
    where: { userId },
    data: { lightNovel: true },
  });
  const again = await agent
    .post("/api/manga")
    .set("X-App", "ios")
    .send({ ...NOVEL, name: "Series 3", status: false })
    .expect(409);
  expect(again.body.id).toBeTruthy();
});

test("several at once can't share the last place", async () => {
  const { userId, agent } = await reader();
  await fillShelf(userId, 24);
  await fillShelf(userId, 30, true);
  const later = await prisma.manga.findMany({
    where: { userId, planned: true },
    orderBy: { id: "asc" },
  });
  const counted = () =>
    prisma.manga.count({ where: { userId, planned: false } });
  const ids = later.map((m) => m.id);
  await Promise.all([
    ...ids.slice(0, 5).map((id) =>
      agent.patch(`/api/manga/${id}/planned`).set("X-App", "ios").send({
        planned: false,
      }),
    ),
    ...ids.slice(5, 10).map((id) =>
      agent.patch(`/api/manga/${id}/status`).set("X-App", "ios").send({
        status: true,
      }),
    ),
    ...["A", "B", "C"].map((name) =>
      agent
        .post("/api/manga")
        .set("X-App", "ios")
        .send({ ...NOVEL, name: `New ${name}`, status: false }),
    ),
  ]);
  expect(await counted()).toBe(25);
  // and bulk moves, each of which would fit alone
  await prisma.manga.deleteMany({ where: { userId, planned: false } });
  await fillShelf(userId, 13);
  await Promise.all(
    [10, 16, 22].map((from) =>
      agent
        .post("/api/manga/move-many")
        .set("X-App", "ios")
        .send({ ids: ids.slice(from, from + 6), to: "reading" }),
    ),
  );
  expect(await counted()).toBe(25);
});

test("a bulk move bigger than the room says how many would fit", async () => {
  const { userId, agent } = await reader();
  await fillShelf(userId, 20);
  await fillShelf(userId, 10, true);
  const later = await prisma.manga.findMany({
    where: { userId, planned: true },
  });
  const refused = await agent
    .post("/api/manga/move-many")
    .set("X-App", "ios")
    .send({ ids: later.map((m) => m.id), to: "reading" })
    .expect(402);
  expect(refused.body).toMatchObject({ what: "series", room: 5 });
});

test("finished with nothing said of To read: off that list, so it needs room", async () => {
  const { userId, agent } = await reader();
  await fillShelf(userId, 25);
  await fillShelf(userId, 1, true);
  const later = await prisma.manga.findFirst({
    where: { userId, planned: true },
  });
  await agent
    .put(`/api/manga/${later!.id}`)
    .set("X-App", "ios")
    .send({ name: later!.name, status: true })
    .expect(402);
  // only renamed: it stays on To read
  await agent
    .put(`/api/manga/${later!.id}`)
    .set("X-App", "ios")
    .send({ name: "Renamed", status: false })
    .expect(204);
  expect(
    (await prisma.manga.findUnique({ where: { id: later!.id } }))?.planned,
  ).toBe(true);
});

test("a scan for a new series on a full shelf is refused before it's used", async () => {
  const { userId, agent } = await reader();
  await fillShelf(userId, 25);
  const refused = await agent
    .get("/api/prices/scan/9781974700011?new=1")
    .set("X-App", "ios")
    .expect(402);
  expect(refused.body).toMatchObject({ what: "series", room: 0 });
  const user = await prisma.user.findUnique({ where: { id: userId } });
  expect(user?.scansUsed).toBe(0);
});
