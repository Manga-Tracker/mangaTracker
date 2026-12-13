// A book stored under its series' name alone, scanned: its series' saved list
// says which volume it is (prices/scanService.ts asListed)
import { lookupScannedIsbn } from "../../prices/scanService.js";
import { slugify } from "../../prices/stores/match.js";
import { volumesKey } from "../../prices/volumesKey.js";
import { closeDb, prisma } from "./testDb.js";

// everything these scans need is saved below: none may ask a catalog
const realFetch = global.fetch;
global.fetch = (async () => {
  throw new Error("no network in this test");
}) as typeof fetch;

const NUMBERED = "Zzname Psycho 100";
const PLAIN = "Zzname";
const ISBN = {
  numbered: "9790000000216",
  plain: "9790000000223",
  own: "9790000000230",
  unlisted: "9790000000247",
};
const all = Object.values(ISBN);
const keys = [volumesKey(NUMBERED), volumesKey(PLAIN)];
const clean = async () => {
  await prisma.book.deleteMany({ where: { isbn13: { in: all } } });
  await prisma.seriesVolumes.deleteMany({ where: { key: { in: keys } } });
  await prisma.seriesInfo.deleteMany({
    where: { slug: { in: [slugify(NUMBERED), slugify(PLAIN)] } },
  });
};

beforeAll(async () => {
  await clean();
  await prisma.book.createMany({
    data: [
      { isbn13: ISBN.numbered, title: NUMBERED },
      { isbn13: ISBN.plain, title: PLAIN },
      { isbn13: ISBN.own, title: `${PLAIN} 4` },
      { isbn13: ISBN.unlisted, title: `${PLAIN} Other 7` },
    ],
  });
  await prisma.seriesVolumes.createMany({
    data: [
      {
        key: keys[0]!,
        volumes: [
          { isbn13: ISBN.numbered, title: `${NUMBERED}, Vol. 2`, volume: 2 },
        ],
      },
      {
        key: keys[1]!,
        volumes: [
          { isbn13: ISBN.plain, title: `${PLAIN} 1`, volume: 1 },
          // a list that disagrees with a title's own number
          { isbn13: ISBN.own, title: `${PLAIN}, Vol. 5`, volume: 5 },
        ],
      },
    ],
  });
});
afterAll(async () => {
  global.fetch = realFetch;
  await clean();
  await closeDb();
});

const scan = async (isbn: string) => {
  const found = await lookupScannedIsbn(isbn);
  return found && [found.series, found.volume, found.volumes];
};

// fix: Mob Psycho 100's vol. 2 was read as vol. 100 of "Mob Psycho"
test("a name that ends in a number isn't its volume", async () => {
  expect(await scan(ISBN.numbered)).toEqual([NUMBERED, 2, [2]]);
});

test("a name with no number is found by its list", async () => {
  expect(await scan(ISBN.plain)).toEqual([PLAIN, 1, [1]]);
});

test("a title's own number stays, and so does a book no list has", async () => {
  expect(await scan(ISBN.own)).toEqual([PLAIN, 4, [4]]);
  expect(await scan(ISBN.unlisted)).toEqual([`${PLAIN} Other`, 7, [7]]);
});
