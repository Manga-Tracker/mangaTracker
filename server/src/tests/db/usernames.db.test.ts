// One name for each reader, with a real database: the username, shown to
// others, theirs to change, and one account's only in any capitals.
import request from "supertest";
import { app } from "../../app.js";
import config from "../../config/config.js";
import userQueries from "../../models/userQueries.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const savedOwner = config.ADMIN_USERNAME;
beforeEach(emptyDb);
afterEach(() => {
  config.ADMIN_USERNAME = savedOwner;
});
afterAll(closeDb);

const PASSWORD = "a long password";
type Agent = ReturnType<typeof request.agent>;
async function reader(name: string) {
  const id = (await userQueries.addUser(name, PASSWORD))!;
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: name, password: PASSWORD })
    .expect(200);
  return { agent, id };
}
const rename = (agent: Agent, username: unknown) =>
  agent.patch("/api/account").send({ username });
const share = (id: number, code: string) =>
  prisma.user.update({
    where: { id },
    data: { shareEnabled: true, shareCode: code },
  });
const find = (agent: Agent, name: string) =>
  agent.get("/api/friends/find").query({ name });

test("a reader changes their username, stays signed in, and signs in with it", async () => {
  const sarah = await reader("sarah");
  const saved = await rename(sarah.agent, " InkQueen ");
  expect(saved.status).toBe(200);
  expect(saved.body.username).toBe("InkQueen");
  expect((await sarah.agent.get("/api/account")).body.username).toBe(
    "InkQueen",
  );

  const signIn = (username: string) =>
    request(app).post("/api/auth/login").send({ username, password: PASSWORD });
  await signIn("inkqueen").expect(200);
  await signIn("sarah").expect(401);
});

test("a username is one reader's, in any capitals; their own can change case", async () => {
  await reader("sarah");
  const me = await reader("reader");
  const taken = await rename(me.agent, "SARAH");
  expect(taken.status).toBe(409);
  expect(taken.body.error[0].msg).toBe("That username is taken. Try another.");
  expect((await rename(me.agent, "Reader")).body.username).toBe("Reader");
});

test("two readers asking for one name at the same moment: one gets it", async () => {
  const one = await reader("readerone");
  const two = await reader("readertwo");
  const answers = await Promise.all([
    rename(one.agent, "InkQueen"),
    rename(two.agent, "inkqueen"),
  ]);
  expect(answers.map((res) => res.status).sort()).toEqual([200, 409]);
  // the database itself refuses a second, whoever asks it
  await expect(
    prisma.user.create({ data: { username: "INKQUEEN" } }),
  ).rejects.toMatchObject({ code: "P2002" });
});

test("a username keeps sign-up's rules and the site's own names", async () => {
  const { agent } = await reader("reader");
  for (const name of ["abc", "ink queen", "a@b.com", "", "a".repeat(41), null])
    expect((await rename(agent, name)).status).toBe(400);
  expect((await rename(agent, "MangaTracker")).status).toBe(400);
  expect((await agent.get("/api/account")).body.username).toBe("reader");
});

test("the site's owner stays the owner under a new name, and no one takes the old one", async () => {
  config.ADMIN_USERNAME = "theowner";
  const owner = await reader("theowner");
  const other = await reader("reader");
  const isOwner = async (agent: Agent) =>
    (await agent.get("/api/stats/waiting")).status === 200;

  const saved = await rename(owner.agent, "newname");
  expect(saved.body).toMatchObject({ username: "newname", isSiteOwner: true });
  expect(saved.body).not.toHaveProperty("ownerAs");
  expect(await isOwner(owner.agent)).toBe(true);

  expect((await rename(other.agent, "theowner")).status).toBe(400);
  expect(await isOwner(other.agent)).toBe(false);
  // and back again
  expect((await rename(owner.agent, "theowner")).status).toBe(200);
  await rename(owner.agent, "newname");

  // another account named as the owner: the old one no longer is
  config.ADMIN_USERNAME = "reader";
  expect(await isOwner(owner.agent)).toBe(false);
  expect(await isOwner(other.agent)).toBe(true);
});

test("others see the username: shared shelf, friends, blocks and finding them", async () => {
  const me = await reader("reader");
  const sarah = await reader("sarah");
  await share(sarah.id, "sarahshelf");
  expect((await me.agent.get("/api/share/sarahshelf")).body.displayName).toBe(
    "sarah",
  );
  expect((await find(me.agent, " SARAH ")).body).toEqual({
    code: "sarahshelf",
    name: "sarah",
    avatar: null,
    series: 0,
  });
  await rename(sarah.agent, "InkQueen");
  expect((await me.agent.get("/api/share/sarahshelf")).body.displayName).toBe(
    "InkQueen",
  );
  await find(me.agent, "sarah").expect(404);
});

test("no one is found when not shared, yourself, or blocked either way", async () => {
  const me = await reader("reader");
  const sam = await reader("samreader");
  const expectNoOne = async (name: string) => {
    const res = await find(me.agent, name);
    expect(res.status).toBe(404);
    expect(res.body.error[0].msg).toBe("No one found with that name.");
  };
  await expectNoOne("samreader");
  await expectNoOne("nobodyatall");
  await share(me.id, "myshelf");
  await expectNoOne("reader");

  await share(sam.id, "samshelf");
  for (const [blockerId, blockedId] of [
    [sam.id, me.id],
    [me.id, sam.id],
  ] as const) {
    await prisma.userBlock.create({ data: { blockerId, blockedId } });
    await expectNoOne("samreader");
    await prisma.userBlock.deleteMany();
  }
  await find(me.agent, "samreader").expect(200);
  await request(app)
    .get("/api/friends/find")
    .query({ name: "samreader" })
    .expect(401);
});

test("the phone apps already out: shown the username, told where to change it", async () => {
  const { agent } = await reader("sarah");
  expect((await agent.get("/api/account")).body).toMatchObject({
    displayName: "sarah",
    defaultName: "sarah",
    nameIdeas: [],
  });
  const res = await agent.patch("/api/account").send({ displayName: "Ink Q" });
  expect(res.status).toBe(400);
  expect(res.body.error[0].msg).toContain("Change it in Settings");
  expect((await agent.get("/api/account")).body.username).toBe("sarah");
});
