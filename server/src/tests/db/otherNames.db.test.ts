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
const clean = () =>
  prisma.seriesInfo.deleteMany({
    where: { slug: { in: SERIES.map((s) => s.slug) } },
  });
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
  await prisma.seriesInfo.create({ data: SERIES[1]! });
  expect(await findOnShelf(shelf("Zzname Osoi"), "Zzname Late")).toEqual({
    name: "Zzname Osoi",
  });
});
