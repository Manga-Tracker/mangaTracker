// What the emails and alerts bring (src/stats/messageVisits.ts): a visit
// that came by one of their links, and the store links followed in it
import request from "supertest";
import { app } from "../../app.js";
import config from "../../config/config.js";
import userQueries from "../../models/userQueries.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const OWNER = "chiefowner";
const savedOwner = config.ADMIN_USERNAME;
beforeEach(async () => {
  await emptyDb();
  await prisma.messageVisit.deleteMany();
  config.ADMIN_USERNAME = OWNER;
});
afterEach(() => {
  config.ADMIN_USERNAME = savedOwner;
});
afterAll(closeDb);

test("a visit by an email's link, and its store click, are counted by source", async () => {
  const visitor = request.agent(app);
  await visitor.post("/api/stats/arrived").send({ via: "email" }).expect(204);
  await visitor
    .post("/api/stats/arrived")
    .send({ via: "push-drop" })
    .expect(204);
  await visitor
    .post("/api/stats/click")
    .send({ url: "https://www.amazon.com/dp/1421520540", via: "email" })
    .expect(204);
  // a click to a site that isn't a store counts for nothing
  await visitor
    .post("/api/stats/click")
    .send({ url: "https://example.com/", via: "email" })
    .expect(204);
  // only the sources there are
  await visitor
    .post("/api/stats/arrived")
    .send({ via: "<script>" })
    .expect(400);

  // the owner sees them; anyone else doesn't
  await visitor.get("/api/stats/messages").expect(404);
  await userQueries.addUser(OWNER, "a long password");
  const owner = request.agent(app);
  await owner
    .post("/api/auth/login")
    .send({ username: OWNER, password: "a long password" })
    .expect(200);
  const { sources } = (await owner.get("/api/stats/messages").expect(200)).body;
  expect(sources).toEqual([
    { via: "email", visits: 1, storeClicks: 1 },
    { via: "push-drop", visits: 1, storeClicks: 0 },
  ]);
  // the owner's own visits aren't counted
  await owner.post("/api/stats/arrived").send({ via: "email" }).expect(204);
  expect(
    (await prisma.messageVisit.findMany()).reduce((n, r) => n + r.visits, 0),
  ).toBe(2);
});
