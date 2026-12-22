// Where a reader first came from: sent once by the site after signing up, or
// known from the phone app's header, kept only on the account's first day
// and never changed after (stats/cameFrom.ts)
import request from "supertest";
import { app } from "../../app.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";
import transporter from "../../config/smtp.js";
import { noteCameFrom } from "../../stats/cameFrom.js";

(transporter as { sendMail: unknown }).sendMail = async () => {};

beforeEach(emptyDb);
afterAll(closeDb);

const signedUp = async (username = "newreader") => {
  const agent = request.agent(app);
  const res = await agent
    .post("/api/auth/signup")
    .send({ username, password: "a good password" });
  expect(res.status).toBe(201);
  return agent;
};
const keptFor = async (username: string) =>
  (await prisma.user.findUnique({ where: { username } }))?.cameFrom;

test("the site's first visit is kept once: the linking site's name, tags and landing path only", async () => {
  const agent = await signedUp();
  await agent
    .post("/api/account/came-from")
    .send({
      referrer: "https://www.reddit.com/r/manga/comments/abc/secret-thread",
      source: "reddit<script>",
      medium: "post",
      landing: "/after-anime/kingdom?email=someone@example.com",
    })
    .expect(204);
  expect(await keptFor("newreader")).toEqual({
    via: "web",
    site: "reddit.com",
    source: "redditscript",
    medium: "post",
    landing: "/after-anime/kingdom",
  });
  // never changed after
  await agent
    .post("/api/account/came-from")
    .send({ referrer: "https://google.com/" })
    .expect(204);
  expect((await keptFor("newreader")) as { site: string }).toMatchObject({
    site: "reddit.com",
  });
});

test("our own site as the referrer, and the Google Play app", async () => {
  const agent = await signedUp("playreader");
  await agent
    .post("/api/account/came-from")
    .send({ referrer: "android-app://xyz.mangatracker.app/", landing: "/" })
    .expect(204);
  expect(await keptFor("playreader")).toEqual({ via: "play", landing: "/" });
});

test("the phone app is known by its header", async () => {
  const agent = await signedUp("appreader");
  await agent.get("/api/auth/me").set("X-App", "ios").expect(200);
  expect(await keptFor("appreader")).toEqual({ via: "ios" });
});

test("only on the account's first day", async () => {
  const agent = await signedUp("oldreader");
  await prisma.user.update({
    where: { username: "oldreader" },
    data: { createdAt: new Date(Date.now() - 2 * 24 * 60 * 60_000) },
  });
  await agent
    .post("/api/account/came-from")
    .send({ referrer: "https://google.com/" })
    .expect(204);
  expect(await keptFor("oldreader")).toBeNull();
  const user = await prisma.user.findUniqueOrThrow({
    where: { username: "oldreader" },
  });
  await noteCameFrom(user.id, { via: "web" });
  expect(await keptFor("oldreader")).toBeNull();
});

test("signed out: refused", async () => {
  await request(app)
    .post("/api/account/came-from")
    .send({ referrer: "https://google.com/" })
    .expect(401);
});

test("the People page groups readers by where they came from, and shows a group's readers", async () => {
  const { cameFromCounts, findPeople } = await import("../../owner/people.js");
  const make = async (username: string, cameFrom: object | null, series = 0) =>
    prisma.user.create({
      data: {
        username,
        password: "x",
        mangaCount: series,
        ...(cameFrom && { cameFrom, cameFromAt: new Date() }),
      },
    });
  await make("g1", { via: "web", site: "google.com" }, 3);
  await make("g2", { via: "web", site: "google.co.uk" });
  await make("r1", { via: "web", source: "reddit" }, 1);
  await make("r2", { via: "web", site: "old.reddit.com" });
  await make("a1", { via: "ios" });
  await make("d1", { via: "web", landing: "/" });
  await make("s1", { via: "web", site: "youtube.com" });
  await make("o1", { via: "web", site: "myanimelist.net" });
  await make("b1", { via: "web", site: "duckduckgo.com" });
  await make("notgoogle", { via: "web", site: "notgoogleish.com" });
  await make("before", null);
  const { groups, notKept } = await cameFromCounts();
  const of = (g: string) => groups.find((x) => x.group === g);
  expect(of("Google")).toMatchObject({ readers: 2, withShelf: 1 });
  expect(of("Reddit")).toMatchObject({ readers: 2, withShelf: 1 });
  expect(of("iPhone app")?.readers).toBe(1);
  expect(of("Direct")?.readers).toBe(1);
  expect(of("Social")?.readers).toBe(1);
  expect(of("Other search")?.readers).toBe(1);
  expect(of("Other sites")?.readers).toBe(2);
  expect(notKept).toBe(1);
  const reddit = await findPeople({ from: "Reddit" });
  expect(reddit.people.map((p) => p.name).sort()).toEqual(["r1", "r2"]);
  expect(reddit.people.find((p) => p.name === "r1")?.cameFrom).toBe(
    "tag: reddit",
  );
});

test("shelf-only mode is kept on the account, and whether Kenji asked", async () => {
  const agent = await signedUp("abroad");
  await agent
    .put("/api/prefs")
    .send({ shelfOnly: "on", shelfOnlyAsked: "yes" })
    .expect(200);
  const prefs = (await agent.get("/api/prefs").expect(200)).body;
  expect(prefs).toMatchObject({ shelfOnly: "on", shelfOnlyAsked: "yes" });
  // nothing else is taken
  await agent.put("/api/prefs").send({ shelfOnly: "maybe" }).expect(400);
  await agent.put("/api/prefs").send({ shelfOnlyAsked: "no" }).expect(400);
});
