// The stores' sales on a real database (collector/storeSales.ts and
// salesRouter.ts): only the site's owner keeps them; readers get the ones
// shown and still running, in the same shape as when they were kept by hand
import request from "supertest";
import { app } from "../../app.js";
import config from "../../config/config.js";
import { runningSales } from "../../collector/storeSales.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";
import { member, signedIn } from "./reviewHelpers.js";

const savedOwner = config.ADMIN_USERNAME;
const savedCj = config.CJ_WEBSITE_ID;

// a day from today, "YYYY-MM-DD", so the test never goes stale
const dayFromNow = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

const sale = {
  store: "Books-A-Million",
  text: "25% off all manga",
  code: null,
  url: "https://www.booksamillion.com/manga",
  ends: dayFromNow(10),
  pages: ["home", "series", "volume"],
  spot: "top",
};

beforeEach(async () => {
  await emptyDb();
  // (the migration's first sale included)
  await prisma.storeSale.deleteMany();
  config.ADMIN_USERNAME = "theowner";
  config.CJ_WEBSITE_ID = "101919606";
  await member("theowner", null);
  await member("reader", null);
});
afterAll(async () => {
  await prisma.storeSale.deleteMany();
  config.ADMIN_USERNAME = savedOwner;
  config.CJ_WEBSITE_ID = savedCj;
  await closeDb();
});

const readersSee = async () =>
  (await request(app).get("/api/collector/deals").expect(200)).body.deals;

test("only the owner can see or change the sales", async () => {
  await request(app).get("/api/collector/sales").expect(404);
  const reader = await signedIn("reader");
  await reader.get("/api/collector/sales").expect(404);
  await reader.post("/api/collector/sales").send(sale).expect(404);
  expect(await prisma.storeSale.count()).toBe(0);
});

test("a sale the owner adds is on the readers' strip, link tagged", async () => {
  const owner = await signedIn("theowner");
  const added = (
    await owner.post("/api/collector/sales").send(sale).expect(201)
  ).body;
  expect(added).toMatchObject({ ...sale, shown: true, state: "live" });

  // the same shape the price pages and the app have always read
  expect(await readersSee()).toEqual([
    {
      id: added.id,
      store: "Books-A-Million",
      text: "25% off all manga",
      url: "https://www.anrdoezrs.net/links/101919606/type/dlg/https://www.booksamillion.com/manga",
      ends: sale.ends,
      pages: ["home", "series", "volume"],
      spot: "top",
      featured: false,
      affiliate: true,
    },
  ]);
  // the owner keeps the link as they typed it
  const listed = (await owner.get("/api/collector/sales").expect(200)).body;
  expect(listed.sales[0].url).toBe(sale.url);
});

test("turned off, it leaves the strip; back on, it returns", async () => {
  const owner = await signedIn("theowner");
  const { id } = (await owner.post("/api/collector/sales").send(sale)).body;
  const off = await owner
    .patch(`/api/collector/sales/${id}/shown`)
    .send({ shown: false })
    .expect(200);
  expect(off.body).toMatchObject({ shown: false, state: "off" });
  expect(await readersSee()).toEqual([]);
  await owner
    .patch(`/api/collector/sales/${id}/shown`)
    .send({ shown: true })
    .expect(200);
  expect(await readersSee()).toHaveLength(1);
});

test("featured, it says so to readers, and editing keeps it", async () => {
  const owner = await signedIn("theowner");
  const { id } = (await owner.post("/api/collector/sales").send(sale)).body;
  const featured = await owner
    .patch(`/api/collector/sales/${id}/featured`)
    .send({ featured: true })
    .expect(200);
  expect(featured.body).toMatchObject({ featured: true, state: "live" });
  expect((await readersSee())[0].featured).toBe(true);

  // the form doesn't carry it, so saving the form leaves it be
  await owner
    .put(`/api/collector/sales/${id}`)
    .send({ ...sale, text: "30% off all manga" })
    .expect(200);
  expect((await readersSee())[0]).toMatchObject({
    text: "30% off all manga",
    featured: true,
  });

  await owner
    .patch(`/api/collector/sales/${id}/featured`)
    .send({ featured: false })
    .expect(200);
  expect((await readersSee())[0].featured).toBe(false);
});

test("only the owner can feature a sale, and only a real one", async () => {
  const owner = await signedIn("theowner");
  const { id } = (await owner.post("/api/collector/sales").send(sale)).body;
  const reader = await signedIn("reader");
  await reader
    .patch(`/api/collector/sales/${id}/featured`)
    .send({ featured: true })
    .expect(404);
  await owner
    .patch(`/api/collector/sales/${id}/featured`)
    .send({ featured: "yes" })
    .expect(400);
  await owner
    .patch(`/api/collector/sales/${id + 1000}/featured`)
    .send({ featured: true })
    .expect(404);
  expect((await readersSee())[0].featured).toBe(false);
});

test("a sale past its last day is ended, not shown", async () => {
  const owner = await signedIn("theowner");
  const over = { ...sale, ends: dayFromNow(-3) };
  const added = (await owner.post("/api/collector/sales").send(over)).body;
  expect(added.state).toBe("ended");
  expect(await runningSales()).toEqual([]);
});

test("editing changes it; deleting removes it", async () => {
  const owner = await signedIn("theowner");
  const { id } = (await owner.post("/api/collector/sales").send(sale)).body;
  const edited = await owner
    .put(`/api/collector/sales/${id}`)
    .send({ ...sale, text: "30% off all manga", code: "MANGA30" })
    .expect(200);
  expect(edited.body).toMatchObject({
    text: "30% off all manga",
    code: "MANGA30",
  });
  expect((await readersSee())[0].code).toBe("MANGA30");

  await owner.delete(`/api/collector/sales/${id}`).expect(204);
  await owner.delete(`/api/collector/sales/${id}`).expect(404);
  await owner.put(`/api/collector/sales/${id}`).send(sale).expect(404);
  expect(await readersSee()).toEqual([]);
});

test("a mistyped sale says what to fix", async () => {
  const owner = await signedIn("theowner");
  const sent = await owner
    .post("/api/collector/sales")
    .send({ ...sale, ends: "soon" })
    .expect(400);
  expect(sent.body.error[0].msg).toBe(
    "Pick a real last day, or leave it empty.",
  );
});

test("a sale has to make sense before it's saved", async () => {
  const owner = await signedIn("theowner");
  for (const bad of [
    { ...sale, store: " " },
    { ...sale, text: "" },
    { ...sale, url: "booksamillion.com/manga" },
    { ...sale, url: "javascript:alert(1)" },
    { ...sale, ends: "soon" },
    { ...sale, ends: "2026-02-31" },
    { ...sale, pages: [] },
    { ...sale, pages: ["shelf"] },
    { ...sale, spot: "popup" },
  ])
    await owner.post("/api/collector/sales").send(bad).expect(400);
  expect(await prisma.storeSale.count()).toBe(0);
});

test("its pages and spot are kept, in the pages' own order", async () => {
  const owner = await signedIn("theowner");
  const { id } = (
    await owner
      .post("/api/collector/sales")
      .send({ ...sale, pages: ["volume", "home"], spot: "under" })
      .expect(201)
  ).body;
  expect((await readersSee())[0]).toMatchObject({
    pages: ["home", "volume"],
    spot: "under",
  });
  const moved = await owner
    .put(`/api/collector/sales/${id}`)
    .send({ ...sale, pages: ["series"], spot: "note" })
    .expect(200);
  expect(moved.body).toMatchObject({ pages: ["series"], spot: "note" });
});

test("a sale with no last day runs until it's turned off", async () => {
  const owner = await signedIn("theowner");
  for (const ends of [null, ""]) {
    const added = (
      await owner
        .post("/api/collector/sales")
        .send({ ...sale, ends })
        .expect(201)
    ).body;
    expect(added).toMatchObject({ ends: null, state: "live" });
  }
  const seen = await readersSee();
  expect(seen).toHaveLength(2);
  expect(seen[0].ends).toBeNull();
  // years on, still running
  expect(await runningSales(new Date("2040-01-01"))).toHaveLength(2);
});
