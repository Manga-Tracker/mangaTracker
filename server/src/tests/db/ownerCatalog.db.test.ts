// The owner's word on the catalog (src/owner/catalog*.ts), with a real
// database: a series' facts laid over its saved answer, volumes added,
// put in another's place, corrected and hidden, box sets added and hidden,
// After the anime set, every edit logged and undone, and only safe
// addresses ever saved
import request from "supertest";
import { app } from "../../app.js";
import config from "../../config/config.js";
import userQueries from "../../models/userQueries.js";
import {
  loadCatalog,
  withOwnerFacts,
  withOwnerSets,
  withOwnerVolumes,
  type ShownSet,
} from "../../owner/catalog.js";
import type { CatalogBook, SeriesInfo } from "../../prices/types.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const OWNER = "chiefowner";
const savedOwner = config.ADMIN_USERNAME;
const SLUG = "catalog-test-series";
const NAME = "Catalog Test Series";
const series = { name: NAME };

beforeEach(async () => {
  await emptyDb();
  await prisma.ownerAction.deleteMany();
  await prisma.ownerSeries.deleteMany();
  await prisma.ownerVolume.deleteMany();
  await prisma.ownerBoxSet.deleteMany();
  await prisma.animeFix.deleteMany({ where: { slug: SLUG } });
  await loadCatalog();
  config.ADMIN_USERNAME = OWNER;
});
afterEach(() => {
  config.ADMIN_USERNAME = savedOwner;
});
afterAll(async () => {
  await prisma.ownerSeries.deleteMany();
  await prisma.ownerVolume.deleteMany();
  await prisma.ownerBoxSet.deleteMany();
  await prisma.animeFix.deleteMany({ where: { slug: SLUG } });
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
const why = { reason: "fixing the page" };
const undoLast = async (agent: ReturnType<typeof request.agent>) => {
  const line = (await prisma.ownerAction.findFirst({
    where: { undoneAt: null, NOT: { action: { endsWith: ".undo" } } },
    orderBy: { id: "desc" },
  }))!;
  return agent.post(`/api/owner/log/${line.id}/undo`).send(why);
};

const info = (over: Partial<SeriesInfo> = {}): SeriesInfo => ({
  anilistId: 1,
  name: NAME,
  score: null,
  popularityRank: null,
  genres: [],
  description: "The catalogs' words.",
  coverUrl: null,
  siteUrl: "",
  status: "RELEASING",
  volumes: 10,
  altNames: [],
  ...over,
});

test("a series' facts go over the catalogs', are logged, and are undone", async () => {
  const mod = await reader("miamoderates", "moderator");
  await mod
    .put(`/api/owner/catalog/series/${SLUG}`)
    .send({
      ...series,
      description: "Better words.",
      status: "FINISHED",
      ...why,
    })
    .expect(204);
  await loadCatalog();
  expect(withOwnerFacts(info())).toMatchObject({
    description: "Better words.",
    status: "FINISHED",
    // left alone: the catalogs'
    volumes: 10,
  });
  // only an AniList or MangaUpdates cover, and a status that exists
  await mod
    .put(`/api/owner/catalog/series/${SLUG}`)
    .send({ ...series, coverUrl: "https://evil.example/x.png", ...why })
    .expect(400);
  await mod
    .put(`/api/owner/catalog/series/${SLUG}`)
    .send({ ...series, status: "DONE", ...why })
    .expect(400);
  // undoing is the owner's, from the Log
  expect((await undoLast(mod)).status).toBe(403);
  const boss = await reader(OWNER);
  expect((await undoLast(boss)).status).toBe(204);
  await loadCatalog();
  expect(withOwnerFacts(info()).description).toBe("The catalogs' words.");
  expect(await prisma.ownerSeries.count()).toBe(0);
});

test("a viewer looks but can't edit; a reader can't see it at all", async () => {
  const vic = await reader("vicviews", "viewer");
  await vic
    .put(`/api/owner/catalog/series/${SLUG}`)
    .send({ ...series, description: "x", ...why })
    .expect(403);
  const amy = await reader("amyreads");
  await amy.get("/api/owner/catalog/series?name=Frieren").expect(404);
});

const book = (volume: number, isbn13: string): CatalogBook => ({
  isbn13,
  title: `${NAME}, Vol. ${volume}`,
  authors: null,
  publisher: null,
  year: null,
  volume,
  coverUrl: "",
});

test("volumes: added, put in another's place, corrected, hidden", async () => {
  const boss = await reader(OWNER);
  const put = (isbn: string, body: object) =>
    boss
      .put(`/api/owner/catalog/volumes/${isbn}`)
      .send({ ...series, seriesSlug: SLUG, ...body, ...why });
  // a real book in place of the catalog's vol. 2, a vol. 4 they lacked,
  // and vol. 3 hidden
  await put("9781974725762", { volume: 2, title: "The real vol. 2" }).expect(
    204,
  );
  await put("9781974727919", { volume: 4, published: "2026-03" }).expect(204);
  await put("9781974709939", { hidden: true }).expect(204);
  // checked: a real ISBN, a known image host, a day that can be one
  await put("9781974725763", { volume: 5 }).expect(400);
  await put("9781974725762", { coverUrl: "https://evil.example/c.jpg" }).expect(
    400,
  );
  await put("9781974725762", { published: "2026-13-01" }).expect(400);
  const rows = await prisma.ownerVolume.findMany();
  const list = withOwnerVolumes(
    [
      book(1, "9781421500001"),
      book(2, "9781421500002"),
      book(3, "9781974709939"),
    ],
    rows,
  );
  expect(list.map((v) => [v.volume, v.isbn13])).toEqual([
    [1, "9781421500001"],
    [2, "9781974725762"],
    [4, "9781974727919"],
  ]);
  expect(list[1]!.title).toBe("The real vol. 2");
  expect(list[2]!.published).toBe("2026-03");
  // taken back: the catalogs' again
  await boss
    .delete("/api/owner/catalog/volumes/9781974709939")
    .send({ ...series, ...why })
    .expect(204);
  expect(await prisma.ownerVolume.count()).toBe(2);
  expect((await undoLast(boss)).status).toBe(204);
  expect(await prisma.ownerVolume.count()).toBe(3);
});

test("an old edit's undo never overwrites a newer one", async () => {
  const boss = await reader(OWNER);
  const put = (title: string) =>
    boss
      .put("/api/owner/catalog/volumes/9781974725762")
      .send({ ...series, seriesSlug: SLUG, title, ...why })
      .expect(204);
  await put("First");
  const first = (await prisma.ownerAction.findFirst({
    orderBy: { id: "desc" },
  }))!;
  await put("Second");
  const refused = await boss.post(`/api/owner/log/${first.id}/undo`).send(why);
  expect(refused.status).toBe(409);
});

test("box sets: added with a safe link only, found ones hidden", async () => {
  const boss = await reader(OWNER);
  const add = (url: string) =>
    boss.post(`/api/owner/catalog/series/${SLUG}/box-sets`).send({
      ...series,
      title: "Box Set 1",
      store: "Barnes & Noble",
      priceCents: 9999,
      url,
      ...why,
    });
  for (const bad of [
    "javascript:alert(1)",
    "http://store.example/set",
    "https://user:pass@store.example/set",
    "data:text/html,hi",
  ])
    await add(bad).expect(400);
  await add("https://store.example/set").expect(201);
  await boss
    .put(`/api/owner/catalog/series/${SLUG}/hidden-sets`)
    .send({ ...series, url: "https://found.example/a", hidden: true, ...why })
    .expect(204);
  await loadCatalog();
  const found: ShownSet[] = [
    {
      store: "eBay",
      priceCents: 5000,
      format: "set",
      condition: "used",
      url: "https://found.example/a",
      affiliate: true,
    },
    {
      store: "Amazon",
      priceCents: 6000,
      format: "set",
      condition: "new",
      url: "https://found.example/b",
      affiliate: true,
    },
  ];
  const shown = await withOwnerSets(SLUG, found);
  // among the found ones by price, the hidden one gone
  expect(shown.map((s) => s.url)).toEqual([
    "https://found.example/b",
    "https://store.example/set",
  ]);
  expect(shown[1]).toMatchObject({ owner: true, affiliate: false });
  // a Canadian page: Canada's prices only, never the owner's US one
  expect((await withOwnerSets(SLUG, found, "ca")).map((s) => s.url)).toEqual([
    "https://found.example/b",
  ]);
});

test("After the anime: a season set, then taken off, and undone", async () => {
  const boss = await reader(OWNER);
  await boss
    .post(`/api/owner/catalog/series/${SLUG}/anime`)
    .send({ ...series, label: "Season 2", ...why })
    .expect(400);
  const made = await boss
    .post(`/api/owner/catalog/series/${SLUG}/anime`)
    .send({ ...series, label: "Season 2", chapter: 64, volume: 8, ...why })
    .expect(201);
  const fix = await prisma.animeFix.findUnique({ where: { id: made.body.id } });
  expect(fix).toMatchObject({ status: "accepted", chapter: 64, volume: 8 });
  await boss
    .delete(`/api/owner/catalog/anime/${made.body.id}`)
    .send(why)
    .expect(204);
  expect(
    (await prisma.animeFix.findUnique({ where: { id: made.body.id } }))!.status,
  ).toBe("rejected");
  expect((await undoLast(boss)).status).toBe(204);
  expect(
    (await prisma.animeFix.findUnique({ where: { id: made.body.id } }))!.status,
  ).toBe("accepted");
});

test("a second edit's undo puts back the first; a number is one book's; days exist", async () => {
  const boss = await reader(OWNER);
  const put = (isbn: string, body: object) =>
    boss
      .put(`/api/owner/catalog/volumes/${isbn}`)
      .send({ ...series, seriesSlug: SLUG, ...body, ...why });
  await put("9781974725762", { title: "A" }).expect(204);
  await put("9781974725762", { title: "B" }).expect(204);
  expect((await undoLast(boss)).status).toBe(204);
  expect(
    (await prisma.ownerVolume.findUnique({
      where: { isbn13: "9781974725762" },
    }))!.title,
  ).toBe("A");
  // hidden as a string from a form: still a yes or no
  await put("9781974725762", { hidden: "false" }).expect(204);
  // vol. 2 placed: another book can't be vol. 2 as well
  await put("9781974725762", { volume: 2 }).expect(204);
  await put("9781974727919", { volume: 2 }).expect(409);
  for (const published of ["2026-02-31", "1066-10-14"])
    await put("9781974727919", { published }).expect(400);
  await put("9781974727919", { published: "2024-02-29" }).expect(204);
});

test("a Google cover only as its own image, never another Google address", async () => {
  const boss = await reader(OWNER);
  const put = (coverUrl: string) =>
    boss
      .put("/api/owner/catalog/volumes/9781974725762")
      .send({ ...series, seriesSlug: SLUG, coverUrl, ...why });
  await put("https://books.google.com/url?q=http://169.254.169.254/").expect(
    400,
  );
  await put(
    "https://books.google.com/books/content?id=abc123&printsec=frontcover&img=1&zoom=1",
  ).expect(204);
});
