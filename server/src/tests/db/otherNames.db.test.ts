// A series on the shelf under another of its names is still found
// (prices/shelfService.ts findOnShelf, prices/otherNames.ts)
import { forgetOtherNames } from "../../prices/otherNames.js";
import { findOnShelf } from "../../prices/shelfService.js";
import { closeDb, prisma } from "./testDb.js";

const SERIES = [
  {
    slug: "zzname-closed-case",
    info: {
      anilistId: 990000001,
      name: "Zzname Inspector",
      altNames: ["Zzname Closed Case", "Zzname Inspector Z"],
    },
  },
  {
    slug: "zzname-late",
    info: {
      anilistId: 990000002,
      name: "Zzname Late",
      altNames: ["Zzname Osoi"],
    },
  },
];
// what looking up the shelf's own "Zzname Osoi" found
const OSOI = { ...SERIES[1]!, slug: "zzname-osoi" };
const clean = () =>
  prisma.seriesInfo.deleteMany({ where: { slug: { startsWith: "zzname-" } } });
const shelf = (...names: string[]) => names.map((name) => ({ name }));

beforeAll(async () => {
  await clean();
  await prisma.seriesInfo.create({ data: SERIES[0]! });
  forgetOtherNames();
});
afterAll(async () => {
  await clean();
  forgetOtherNames();
  await closeDb();
});

test("a book under one name finds its series under the other, both ways", async () => {
  expect(
    await findOnShelf(shelf("Zzname Inspector"), "Zzname Closed Case"),
  ).toEqual({ name: "Zzname Inspector" });
  expect(
    await findOnShelf(shelf("Zzname Closed Case"), "Zzname Inspector"),
  ).toEqual({ name: "Zzname Closed Case" });
});

test("the same name is still taken first", async () => {
  expect(
    await findOnShelf(
      shelf("Zzname Inspector", "Zzname Closed Case"),
      "Zzname Closed Case",
    ),
  ).toEqual({ name: "Zzname Closed Case" });
});

test("a side story AniList lists as a name never finds the series", async () => {
  expect(
    await findOnShelf(shelf("Zzname Inspector"), "Zzname Inspector Z"),
  ).toBeNull();
});

test("a series first looked up a moment ago is known at once", async () => {
  expect(await findOnShelf(shelf("Zzname Osoi"), "Zzname Late")).toBeNull();
  await prisma.seriesInfo.createMany({ data: [SERIES[1]!, OSOI] });
  expect(await findOnShelf(shelf("Zzname Osoi"), "Zzname Late")).toEqual({
    name: "Zzname Osoi",
  });
});

// fix: AniList gives "Real" as a name of another book, so that book was
// found to be the shelf's Real
test("a shelf entry whose cover says it's another series isn't found", async () => {
  const image = (id: number) =>
    `https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/bx${id}-a.jpg`;
  const entry = (id: number) => [
    { name: "Zzname Closed Case", image: image(id) },
  ];
  expect(await findOnShelf(entry(12345), "Zzname Inspector")).toBeNull();
  expect((await findOnShelf(entry(990000001), "Zzname Inspector"))?.name).toBe(
    "Zzname Closed Case",
  );
});

test("many asking about new series at once read the names once more", async () => {
  await prisma.seriesInfo.deleteMany({
    where: { slug: { in: ["zzname-late", OSOI.slug] } },
  });
  forgetOtherNames();
  await findOnShelf(shelf("Zzname Osoi"), "Zzname Late");
  await prisma.seriesInfo.createMany({ data: [SERIES[1]!, OSOI] });
  const found = await Promise.all(
    Array.from({ length: 12 }, () =>
      findOnShelf(shelf("Zzname Osoi"), "Zzname Late"),
    ),
  );
  expect(found.every((f) => f?.name === "Zzname Osoi")).toBe(true);
});

// an entry with no AniList cover: what its own name's lookup found decides
test("with no cover, an entry is only found when its own lookup agrees", async () => {
  const entry = [{ name: "Zzname Closed Case", image: null }];
  const row = { slug: "zzname-closed-case" };
  expect((await findOnShelf(entry, "Zzname Inspector"))?.name).toBe(
    "Zzname Closed Case",
  );
  // looked up, and another series
  await prisma.seriesInfo.update({
    where: row,
    data: {
      info: { anilistId: 990000003, name: "Zzname Other", altNames: [] },
    },
  });
  await prisma.seriesInfo.create({
    data: { ...SERIES[0]!, slug: "zzname-inspector" },
  });
  forgetOtherNames();
  expect(await findOnShelf(entry, "Zzname Inspector")).toBeNull();
  // never looked up: not guessed
  await prisma.seriesInfo.delete({ where: row });
  forgetOtherNames();
  expect(await findOnShelf(entry, "Zzname Inspector")).toBeNull();
});
