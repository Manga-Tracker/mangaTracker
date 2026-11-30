// Following shared shelves (src/friends/friends.ts), with a real database
import request from "supertest";
import { app } from "../../app.js";
import mangaQueries from "../../models/mangaQueries.js";
import userQueries from "../../models/userQueries.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

beforeEach(emptyDb);
afterAll(closeDb);

async function reader(name: string) {
  const id = (await userQueries.addUser(name, "a long password"))!;
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: name, password: "a long password" });
  return { agent, id };
}
const share = (id: number, code: string, displayName = "Sam") =>
  prisma.user.update({
    where: { id },
    data: { shareEnabled: true, shareCode: code, displayName },
  });

test("following a shared shelf lists it in Friends, with its size", async () => {
  const me = await reader("reader");
  const sam = await reader("sam");
  await share(sam.id, "samshelf");
  await mangaQueries.addManga(sam.id, {
    name: "Berserk",
    status: false,
    volumesOwned: 41,
  });

  expect((await me.agent.get("/api/share/samshelf")).body.following).toBe(
    false,
  );
  expect((await me.agent.post("/api/share/samshelf/follow")).body).toEqual({
    following: true,
  });
  // twice is still once
  await me.agent.post("/api/share/samshelf/follow");
  expect((await me.agent.get("/api/share/samshelf")).body.following).toBe(true);
  expect((await me.agent.get("/api/friends")).body).toEqual({
    friends: [
      { code: "samshelf", name: "Sam", avatar: null, series: 1, volumes: 41 },
    ],
    total: 1,
  });

  // sharing off: not listed; unfollowing still works by the code
  await prisma.user.update({
    where: { id: sam.id },
    data: { shareEnabled: false },
  });
  expect((await me.agent.get("/api/friends")).body.friends).toEqual([]);
  await me.agent.delete("/api/share/samshelf/follow");
  expect(await prisma.shelfFollow.count()).toBe(0);
});

test("Friends comes 30 at a time, newest followed first, and filters by name", async () => {
  const me = await reader("reader");
  // 35 shared shelves, followed a minute apart: shelf34 is the newest
  // (made straight in the database: signing 35 readers up is slow)
  for (let i = 0; i < 35; i++) {
    const other = await prisma.user.create({
      data: {
        username: `other${i}`,
        shareEnabled: true,
        shareCode: `shelf${i}`,
        displayName: `Reader ${i}`,
      },
    });
    await prisma.shelfFollow.create({
      data: {
        followerId: me.id,
        ownerId: other.id,
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)),
      },
    });
  }
  const first = (await me.agent.get("/api/friends")).body;
  expect(first.total).toBe(35);
  expect(first.friends).toHaveLength(30);
  expect(first.friends[0].code).toBe("shelf34");
  const second = (await me.agent.get("/api/friends?from=30")).body;
  expect(second.friends.map((f: { code: string }) => f.code)).toEqual([
    "shelf4",
    "shelf3",
    "shelf2",
    "shelf1",
    "shelf0",
  ]);
  // any capitals, anywhere in the name
  const found = (await me.agent.get("/api/friends?q=reader%203")).body;
  expect(found.total).toBe(6); // Reader 3, and 30 to 34
  expect(found.friends[0].name).toBe("Reader 34");
  expect((await me.agent.get("/api/friends?from=-1")).status).toBe(400);
});

test("your own shelf, one not shared, or signed out: refused", async () => {
  const me = await reader("reader");
  await share(me.id, "myshelf");
  expect((await me.agent.post("/api/share/myshelf/follow")).status).toBe(400);
  expect((await me.agent.post("/api/share/nothere/follow")).status).toBe(404);
  expect((await request(app).post("/api/share/myshelf/follow")).status).toBe(
    401,
  );
  expect((await request(app).get("/api/friends")).status).toBe(401);
});
