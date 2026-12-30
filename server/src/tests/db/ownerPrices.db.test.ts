// The owner's word on prices (src/owner/ownerPrices.ts, pricesRouter.ts),
// with a real database: a price added shows wherever prices are read, a
// store's wrong price hidden, a volume kept off the deals, each logged and
// undone, the owner's alone, and only safe links saved
import request from "supertest";
import { app } from "../../app.js";
import config from "../../config/config.js";
import userQueries from "../../models/userQueries.js";
import { getCheckedRows, getCurrentRows } from "../../models/priceBooks.js";
import { getKnownPrices } from "../../models/priceHistory.js";
import { dealHidden, loadOwnerPrices } from "../../owner/ownerPrices.js";
import { checkEveryStore } from "../../prices/volumeService.js";
import priceQueries from "../../models/priceQueries.js";
import type { Provider } from "../../prices/types.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const OWNER = "chiefowner";
const ISBN = "9781974725762";
const savedOwner = config.ADMIN_USERNAME;

const clean = async () => {
  await prisma.ownerPrice.deleteMany();
  await prisma.ownerPriceHide.deleteMany();
  await prisma.ownerDealHide.deleteMany();
  await prisma.book.deleteMany({
    where: { isbn13: { in: [ISBN, "9781974727919"] } },
  });
};
beforeEach(async () => {
  await emptyDb();
  await prisma.ownerAction.deleteMany();
  await clean();
  await prisma.book.create({
    data: { isbn13: ISBN, title: "Frieren, Vol. 1" },
  });
  // the checks found one price, at a store that has it wrong
  const at = new Date();
  await prisma.priceSample.create({
    data: {
      isbn13: ISBN,
      store: "Wrongbooks",
      priceCents: 199,
      url: "https://wrongbooks.example/frieren-1",
      source: "shopping",
      fetchedAt: at,
    },
  });
  await prisma.priceSourceCheck.create({
    data: { isbn13: ISBN, source: "shopping", checkedAt: at },
  });
  await loadOwnerPrices();
  config.ADMIN_USERNAME = OWNER;
});
afterEach(() => {
  config.ADMIN_USERNAME = savedOwner;
});
afterAll(async () => {
  await clean();
  await loadOwnerPrices();
  await closeDb();
});

const PASSWORD = "a long password";
async function reader(name: string, role?: string) {
  const id = (await userQueries.addUser(name, PASSWORD))!;
  if (role) await prisma.user.update({ where: { id }, data: { role } });
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: name, password: PASSWORD })
    .expect(200);
  return agent;
}
const why = { reason: "fixing the price" };
const undoLast = async (agent: ReturnType<typeof request.agent>) => {
  const line = (await prisma.ownerAction.findFirst({
    where: { undoneAt: null, NOT: { action: { endsWith: ".undo" } } },
    orderBy: { id: "desc" },
  }))!;
  return agent.post(`/api/owner/log/${line.id}/undo`).send(why);
};
const stores = async () =>
  (await getCurrentRows(ISBN)).map((r) => `${r.store}:${r.priceCents}`);

test("a price added shows where prices are read, until removed or undone", async () => {
  const boss = await reader(OWNER);
  const add = (over: object) =>
    boss.post(`/api/owner/prices/${ISBN}`).send({
      store: "Barnes & Noble",
      priceCents: 899,
      url: "https://www.barnesandnoble.com/w/frieren-1",
      days: 14,
      ...over,
      ...why,
    });
  for (const url of [
    "javascript:alert(1)",
    "http://www.barnesandnoble.com/x",
    "https://a:b@store.example/x",
  ])
    await add({ url }).expect(400);
  await add({ days: 400 }).expect(400);
  await add({ priceCents: 0 }).expect(400);
  // a book we've never seen
  await boss
    .post("/api/owner/prices/9781974727919")
    .send({
      store: "X",
      priceCents: 100,
      url: "https://x.example/",
      days: 1,
      ...why,
    })
    .expect(404);
  const made = await add({}).expect(201);
  expect(await stores()).toEqual(
    expect.arrayContaining(["Barnes & Noble:899", "Wrongbooks:199"]),
  );
  // Canada's prices are their own
  expect(await getCurrentRows(ISBN, "ca")).toEqual([]);
  await boss
    .delete(`/api/owner/prices/added/${made.body.id}`)
    .send(why)
    .expect(204);
  expect(await stores()).toEqual(["Wrongbooks:199"]);
  expect((await undoLast(boss)).status).toBe(204);
  await loadOwnerPrices();
  expect(await stores()).toContain("Barnes & Noble:899");
});

test("an added price ends on its day", async () => {
  await prisma.ownerPrice.create({
    data: {
      isbn13: ISBN,
      store: "Old Store",
      priceCents: 500,
      url: "https://old.example/",
      until: new Date(Date.now() - 1000),
    },
  });
  await loadOwnerPrices();
  expect(await stores()).toEqual(["Wrongbooks:199"]);
});

test("a store's wrong price hidden, then shown again, and undone", async () => {
  const boss = await reader(OWNER);
  const hide = (hidden: boolean) =>
    boss
      .put(`/api/owner/prices/${ISBN}/hidden`)
      .send({ store: "wrongbooks", hidden, ...why });
  await hide(true).expect(204);
  expect(await stores()).toEqual([]);
  // twice is refused, not a second line
  await hide(true).expect(409);
  await hide(false).expect(204);
  expect(await stores()).toEqual(["Wrongbooks:199"]);
  expect((await undoLast(boss)).status).toBe(204);
  expect(await stores()).toEqual([]);
});

test("a volume kept off the deals, and back", async () => {
  const boss = await reader(OWNER);
  await boss
    .put(`/api/owner/prices/${ISBN}/deal`)
    .send({ hidden: true, ...why })
    .expect(204);
  expect(dealHidden(ISBN)).toBe(true);
  expect((await undoLast(boss)).status).toBe(204);
  await loadOwnerPrices();
  expect(dealHidden(ISBN)).toBe(false);
});

test("prices are the owner's: a moderator and a viewer only look", async () => {
  for (const [name, role] of [
    ["miamoderates", "moderator"],
    ["vicviews", "viewer"],
  ] as const) {
    const helper = await reader(name, role);
    await helper.get(`/api/owner/prices/${ISBN}`).expect(200);
    await helper
      .put(`/api/owner/prices/${ISBN}/deal`)
      .send({ hidden: true, ...why })
      .expect(403);
  }
  const amy = await reader("amyreads");
  await amy.get(`/api/owner/prices/${ISBN}`).expect(404);
});

test("an added price never reaches the checks, stands over its store's, and counts on series pages", async () => {
  await prisma.ownerPrice.create({
    data: {
      isbn13: ISBN,
      store: "Wrongbooks",
      priceCents: 1099,
      url: "https://wrongbooks.example/right",
      until: new Date(Date.now() + 86_400_000),
    },
  });
  await loadOwnerPrices();
  // the checks judge what they find by their own rows only
  expect(
    (await getCheckedRows(ISBN)).map((r) => `${r.store}:${r.priceCents}`),
  ).toEqual(["Wrongbooks:199"]);
  // pages: the owner's, over the same store's checked one
  expect(await stores()).toEqual(["Wrongbooks:1099"]);
  // a volume no check has priced: the owner's price is its known price
  await prisma.book.create({
    data: { isbn13: "9781974727919", title: "Frieren, Vol. 2" },
  });
  await prisma.ownerPrice.create({
    data: {
      isbn13: "9781974727919",
      store: "Barnes & Noble",
      priceCents: 999,
      url: "https://www.barnesandnoble.com/w/frieren-2",
      until: new Date(Date.now() + 86_400_000),
    },
  });
  await loadOwnerPrices();
  const known = await getKnownPrices(["9781974727919"]);
  expect(known.get("9781974727919")?.priceCents).toBe(999);
  await prisma.book.delete({ where: { isbn13: "9781974727919" } });
});

test("every store asked again now, however lately each was", async () => {
  const cents: Record<string, number> = { Amazon: 899, Google: 950, eBay: 700 };
  const asked: string[] = [];
  const store = (id: string, name: string, shop = name): Provider => ({
    id,
    store: name,
    enabled: () => true,
    fetchOffers: async () => {
      asked.push(name);
      if (!cents[name]) throw new Error("down");
      return [
        {
          store: shop,
          format: "print",
          condition: "new",
          priceCents: cents[name]!,
          currency: "USD",
          inStock: true,
          url: "https://www.target.com/p/1",
          ...(shop === "eBay" && { shippingCents: 0 }),
        },
      ];
    },
  });
  const all = [
    store("keepa", "Amazon"),
    // (asked though the others have a copy: a visit wouldn't)
    store("serpapi", "Google", "Target"),
    store("ebay", "eBay"),
  ];
  const some = async () => true;
  const book = (await priceQueries.getBook(ISBN))!;
  expect(await checkEveryStore(book, all, some)).toEqual({
    answered: ["Amazon", "Google", "eBay"],
    silent: [],
    notAsked: [],
  });
  expect((await stores()).sort()).toEqual([
    "Amazon:899",
    "Target:950",
    "eBay:700",
  ]);
  // again at once; one doesn't answer and keeps its last price
  Object.assign(cents, { Amazon: 799, eBay: 0 });
  expect(await checkEveryStore(book, all, some)).toEqual({
    answered: ["Amazon", "Google"],
    silent: ["eBay"],
    notAsked: [],
  });
  expect((await stores()).sort()).toEqual([
    "Amazon:799",
    "Target:950",
    "eBay:700",
  ]);
  // pressed twice at once: asked once
  asked.length = 0;
  const both = await Promise.all([
    checkEveryStore(book, all, some),
    checkEveryStore(book, all, some),
  ]);
  expect(both.filter((one) => one === null)).toHaveLength(1);
  expect(asked).toHaveLength(3);
  // no paid searches left this month: the rest are still asked
  asked.length = 0;
  const free = await checkEveryStore(book, all, async () => false);
  expect(free?.notAsked).toEqual(["Google"]);
  expect(asked).toEqual(["Amazon", "eBay"]);
});

test("only the owner can check every store, freshly signed in", async () => {
  const path = `/api/owner/prices/${ISBN}/check`;
  await request(app).post(path).send(why).expect(404);
  await (await reader("someone")).post(path).send(why).expect(404);
  for (const role of ["viewer", "moderator"])
    await (await reader(`a${role}`, role)).post(path).send(why).expect(403);
  const boss = await reader(OWNER);
  await boss.post(path).send({}).expect(400);
  expect(await prisma.ownerAction.count()).toBe(0);
});
