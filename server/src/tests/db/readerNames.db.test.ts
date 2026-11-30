// Names others see, with a real database: one reader each, in any capitals,
// stand-in names included, and finding a shared shelf by its reader's name
// (GET /api/friends/find).
import request from "supertest";
import { app } from "../../app.js";
import userQueries from "../../models/userQueries.js";
import { defaultReaderName } from "../../util/shelf/readerNames.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

beforeEach(emptyDb);
afterAll(closeDb);

const TAKEN = "That name is taken. Try another.";
const NO_ONE = "No one found with that name.";

async function reader(name: string) {
  const id = (await userQueries.addUser(name, "a long password"))!;
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: name, password: "a long password" });
  return { agent, id };
}
const saveName = (
  agent: ReturnType<typeof request.agent>,
  displayName: string,
) => agent.patch("/api/account").send({ displayName });
const share = (id: number, code: string) =>
  prisma.user.update({
    where: { id },
    data: { shareEnabled: true, shareCode: code },
  });
const find = (agent: ReturnType<typeof request.agent>, name: string) =>
  agent.get("/api/friends/find").query({ name });

test("a name another reader chose is taken, in any capitals", async () => {
  const sam = await reader("samreader");
  const me = await reader("reader");
  expect((await saveName(sam.agent, "Ink Queen")).status).toBe(200);

  const res = await saveName(me.agent, "  ink QUEEN ");
  expect(res.status).toBe(409);
  expect(res.body.error[0].msg).toBe(TAKEN);
  // saving their own again is fine
  expect((await saveName(sam.agent, "INK QUEEN")).status).toBe(200);
});

test("a stand-in name is only its own account's; Surprise me's form is free", async () => {
  const sam = await reader("samreader");
  const me = await reader("reader");

  const theirs = await saveName(
    me.agent,
    defaultReaderName(sam.id).toUpperCase(),
  );
  expect(theirs.status).toBe(409);
  expect(theirs.body.error[0].msg).toBe(TAKEN);

  expect((await saveName(me.agent, defaultReaderName(me.id))).status).toBe(200);
  // in the same form, though no reader goes by it yet: one will one day
  const later = await saveName(me.agent, defaultReaderName(sam.id + 10_000));
  expect(later.status).toBe(409);
  // "Surprise me"'s five digits are a form no stand-in takes
  const surprise = await saveName(me.agent, "Spoiler Dodger #48213");
  expect(surprise.status).toBe(200);
});

test("a shared shelf is found by its reader's chosen name, in any capitals", async () => {
  const me = await reader("reader");
  const sam = await reader("samreader");
  await saveName(sam.agent, "Ink Queen");
  await share(sam.id, "samshelf");
  await prisma.manga.create({ data: { userId: sam.id, name: "Berserk" } });

  const res = await find(me.agent, "  ink queen ");
  expect(res.status).toBe(200);
  expect(res.body).toEqual({
    code: "samshelf",
    name: "Ink Queen",
    avatar: null,
    series: 1,
  });
});

test("a stand-in name finds no one: only a chosen name does", async () => {
  const me = await reader("reader");
  const sam = await reader("samreader");
  await share(sam.id, "samshelf");

  const res = await find(me.agent, defaultReaderName(sam.id));
  expect(res.status).toBe(404);
  expect(res.body).toEqual({ error: [{ msg: NO_ONE }] });
});

test("no one is found when not shared, yourself, blocked either way, or missing", async () => {
  const me = await reader("reader");
  const sam = await reader("samreader");
  await saveName(sam.agent, "Ink Queen");
  await saveName(me.agent, "Me Myself");
  const expectNoOne = async (name: string) => {
    const res = await find(me.agent, name);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: [{ msg: NO_ONE }] });
  };

  await expectNoOne("Ink Queen");
  await expectNoOne("Nobody At All");

  await share(me.id, "myshelf");
  await expectNoOne("Me Myself");

  await share(sam.id, "samshelf");
  await prisma.userBlock.create({
    data: { blockerId: sam.id, blockedId: me.id },
  });
  await expectNoOne("Ink Queen");
  await prisma.userBlock.deleteMany();
  await prisma.userBlock.create({
    data: { blockerId: me.id, blockedId: sam.id },
  });
  await expectNoOne("Ink Queen");

  await prisma.userBlock.deleteMany();
  expect((await find(me.agent, "Ink Queen")).status).toBe(200);
  // signed out: not asked at all
  const out = await request(app)
    .get("/api/friends/find")
    .query({ name: "Ink Queen" });
  expect(out.status).toBe(401);
});
