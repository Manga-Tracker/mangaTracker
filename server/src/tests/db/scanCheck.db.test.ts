// Checking a barcode (?check=1) saves nothing and isn't one of a free
// account's scans; adding is. An older app, which adds what it scans and
// sends no check, counts as it did
import request from "supertest";
import { app } from "../../app.js";
import userQueries from "../../models/userQueries.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const ISBN = "9790000000049";
const info = {
  name: "Zzcheck Tale",
  altNames: [],
  status: "RELEASING",
  nativeName: null,
  authors: [],
  anime: null,
  origin: null,
  genre: null,
};
const clean = async () => {
  await prisma.book.deleteMany({ where: { isbn13: ISBN } });
  await prisma.seriesInfo.deleteMany({ where: { slug: "zzcheck-tale" } });
};

beforeAll(async () => {
  await emptyDb();
  await clean();
  await prisma.book.create({
    data: { isbn13: ISBN, title: "Zzcheck Tale, Vol. 4" },
  });
  await prisma.seriesInfo.create({ data: { slug: "zzcheck-tale", info } });
});
afterAll(async () => {
  await clean();
  await emptyDb();
  await closeDb();
});

test("a check is free and saves nothing; a scan that adds is counted", async () => {
  const userId = (await userQueries.addUser("checker", "a good password"))!;
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: "checker", password: "a good password" })
    .expect(200);
  const used = async () =>
    (await prisma.user.findUniqueOrThrow({ where: { id: userId } })).scansUsed;

  for (let i = 0; i < 3; i++) {
    const { body } = await agent
      .get(`/api/prices/scan/${ISBN}?check=1`)
      .expect(200);
    expect(body).toMatchObject({ series: "Zzcheck Tale", volumes: [4] });
  }
  expect(await used()).toBe(0);
  expect(await prisma.manga.count({ where: { userId } })).toBe(0);

  await agent.get(`/api/prices/scan/${ISBN}`).expect(200);
  expect(await used()).toBe(1);
});
