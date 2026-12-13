// A book the catalog files as a plain volume, scanned by its barcode: its
// series' edition lines may know it's an omnibus, or a Definitive
// (prices/scanService.ts fullerTitle)
import { lookupScannedIsbn } from "../../prices/scanService.js";
import { slugify } from "../../prices/stores/match.js";
import { editionsKey, volumesKey } from "../../prices/volumesKey.js";
import { closeDb, prisma } from "./testDb.js";

// everything these scans need is saved below: none may ask a catalog
const realFetch = global.fetch;
const asked: string[] = [];
global.fetch = (async (url: unknown) => {
  asked.push(String(url));
  throw new Error("no network in this test");
}) as typeof fetch;

const SERIES = "Zzscan Tale";
const OMNIBUS = "9790000000018";
const DEFINITIVE = "9790000000025";
const PLAIN = "9790000000032";
const BOOKS = [
  { isbn13: OMNIBUS, title: `${SERIES}, Vol. 9` },
  { isbn13: DEFINITIVE, title: `${SERIES}, Vol. 2` },
  { isbn13: PLAIN, title: `${SERIES}, Vol. 4` },
];
const book = (isbn13: string, title: string, volumes: number[]) => ({
  isbn13,
  title,
  volumes,
  number: 1,
  sure: true,
  listed: true,
});
const clean = async () => {
  await prisma.book.deleteMany({
    where: { isbn13: { in: BOOKS.map((b) => b.isbn13) } },
  });
  await prisma.seriesVolumes.deleteMany({
    // its lines, and the lists a scan saves beside them
    where: { key: { startsWith: volumesKey(SERIES) } },
  });
  await prisma.seriesInfo.deleteMany({ where: { slug: slugify(SERIES) } });
};

beforeAll(async () => {
  await clean();
  await prisma.book.createMany({ data: BOOKS });
  // known already, so nobody is asked
  await prisma.seriesInfo.create({
    data: {
      slug: slugify(SERIES),
      info: {
        name: SERIES,
        altNames: [],
        status: "RELEASING",
        // with every part asked for later, or the rest would be looked up
        nativeName: null,
        authors: [],
        anime: null,
        origin: null,
        genre: null,
      },
    },
  });
  await prisma.seriesVolumes.create({
    data: {
      key: editionsKey(SERIES),
      volumes: [
        {
          key: "omnibus",
          label: "Omnibus",
          kind: "omnibus",
          books: [book(OMNIBUS, `${SERIES} (Omnibus) Vol. 9-10`, [9, 10])],
        },
        {
          key: "3in1",
          label: "3-in-1",
          kind: "omnibus",
          books: [
            book(
              DEFINITIVE,
              `${SERIES} (3-in-1 Edition), Vol. 2: Includes vols. 4, 5 & 6`,
              [4, 5, 6],
            ),
          ],
        },
      ],
    },
  });
});
afterAll(async () => {
  global.fetch = realFetch;
  await clean();
  await closeDb();
});

test("an omnibus filed as one volume brings both", async () => {
  expect(await lookupScannedIsbn(OMNIBUS)).toMatchObject({
    volumes: [9, 10],
    edition: "Omnibus",
    bookNumber: 5,
    unsure: false,
  });
});

test("an edition's book filed under its own number brings what it holds", async () => {
  expect(await lookupScannedIsbn(DEFINITIVE)).toMatchObject({
    volumes: [4, 5, 6],
    edition: "3-in-1",
    bookNumber: 2,
  });
});

test("a plain volume stays one, by its barcode", async () => {
  expect(await lookupScannedIsbn(PLAIN)).toMatchObject({
    volumes: [4],
    edition: null,
    bookNumber: 4,
  });
});

test("none of it asked a catalog", () => {
  expect(asked).toEqual([]);
});
