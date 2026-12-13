// Small things a review of the whole server found, through the real routes:
// the session that lasts while it's used, names asked for exactly, and the
// health check that knows its database
import request from "supertest";
import { app } from "../../app.js";
import { pool } from "../../config/prisma.js";
import userQueries from "../../models/userQueries.js";
import { jest } from "@jest/globals";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const PASSWORD = "a good password";
beforeEach(emptyDb);
afterAll(closeDb);

const signIn = async (name: string) => {
  const userId = (await userQueries.addUser(name, PASSWORD))!;
  const agent = request.agent(app);
  const res = await agent
    .post("/api/auth/login")
    .send({ username: name, password: PASSWORD })
    .expect(200);
  return { userId, agent, cookie: String(res.headers["set-cookie"]) };
};

test("the sign-in starts its month again as they use it, once a day", async () => {
  const { agent, userId } = await signIn("daily");
  const first = await agent.get("/api/auth/me").expect(200);
  expect(String(first.headers["set-cookie"])).toMatch(/connect\.sid/);
  const again = await agent.get("/api/auth/me").expect(200);
  expect(again.headers["set-cookie"]).toBeUndefined();
  // no other answer carries it
  const shelf = await agent.get("/api/manga").expect(200);
  expect(shelf.headers["set-cookie"]).toBeUndefined();
  expect(again.body).toEqual({ id: userId });
});

test("a friend is found by their whole name, never by % or _", async () => {
  const other = (await userQueries.addUser("other", PASSWORD))!;
  await prisma.user.update({
    where: { id: other },
    data: {
      displayName: "SecretCollector",
      shareEnabled: true,
      shareCode: "abcdefgh1234",
    },
  });
  const { agent } = await signIn("asker");
  const find = (name: string) => agent.get("/api/friends/find").query({ name });
  for (const name of ["%", "Secret%", "SecretCollecto_", "\\"])
    await find(name).expect(404);
  expect((await find("secretcollector").expect(200)).body.name).toBe(
    "SecretCollector",
  );
});

test("the health check says when the database doesn't answer", async () => {
  await request(app).get("/api/health").expect(200, { ok: true });
  const down = jest
    .spyOn(pool, "query")
    .mockImplementation((() => Promise.reject(new Error("down"))) as never);
  await request(app).get("/api/health").expect(503, { ok: false });
  down.mockRestore();
});
