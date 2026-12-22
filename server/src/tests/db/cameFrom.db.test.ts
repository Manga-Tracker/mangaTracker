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
