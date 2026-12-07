// Release days from the slower sources, against a real database
// (models/volumeDays.ts, prices/volumeDetails.ts): which books each source's
// queue asks about, and which source's day a list shows. No source is
// called.
import priceQueries from "../../models/priceQueries.js";
import {
  booksForOpenLibrary,
  booksForPenguin,
  saveVolumeDay,
} from "../../models/volumeDays.js";
import { knownDaysOf } from "../../prices/volumeDetails.js";
import { savedBooksOf } from "../../prices/afterAnime/savedBooks.js";
import { finalKey } from "../../prices/seriesCache.js";
import { editionsKey } from "../../prices/volumesKey.js";
import { volumeAbout } from "../../prices/volumeDetails.js";
import { getVolumeSummary } from "../../prices/pagesService.js";
import { closeDb, prisma } from "./testDb.js";

const SERIES = "Zzvolume Days Series";
const ISBN = (n: number) => `978199999700${n}`;
const ALL = [1, 2, 3, 4, 5].map(ISBN);
// an omnibus of the series: its book 1 is ISBN 5
const DAY_MS = 24 * 60 * 60 * 1000;
// asked longer ago than this is asked again: here, a day before now
const askAgainBefore = () => new Date(Date.now() - DAY_MS);

const listed = (n: number) => ({
  isbn13: ISBN(n),
  title: `${SERIES}, Vol. ${n}`,
  authors: null,
  publisher: null,
  year: 2020,
  volume: n,
  coverUrl: "",
});

const clean = async () => {
  await prisma.seriesVolumes.deleteMany({
    where: { key: { in: [finalKey(SERIES), editionsKey(SERIES)] } },
  });
  await prisma.volumeDay.deleteMany({ where: { isbn13: { in: ALL } } });
  await prisma.volumeDetail.deleteMany({ where: { isbn13: { in: ALL } } });
  await prisma.trustedBook.deleteMany({ where: { isbn13: { in: ALL } } });
};

// the queue's books that are this test's (the test database may hold others)
const ours = (isbns: string[]) => isbns.filter((i) => ALL.includes(i)).sort();

beforeEach(async () => {
  await clean();
  await priceQueries.saveSeriesVolumes(
    finalKey(SERIES),
    [1, 2, 3, 4].map(listed),
  );
  // vol. 1 a collector's list dates; vol. 2 Google dates
  await prisma.trustedBook.create({
    data: {
      isbn13: ISBN(1),
      source: "collector-test",
      trust: 3,
      series: SERIES,
      seriesKey: "zzvolume days series",
      kind: "single",
      volume: 1,
      title: `${SERIES}, Vol. 1`,
      published: "2020-01-07",
    },
  });
  await prisma.volumeDetail.create({
    data: { isbn13: ISBN(2), source: "google", published: "2020-03-03" },
  });
});
afterAll(async () => {
  await clean();
  await closeDb();
});

test("PRH is asked about every book no collector's list dates, Google's or not", async () => {
  expect(ours(await booksForPenguin(500, askAgainBefore()))).toEqual(
    [2, 3, 4].map(ISBN),
  );
});

test("a book PRH answered isn't asked again; one it had nothing for, after a while", async () => {
  await saveVolumeDay(ISBN(3), "prh", "2020-05-05");
  await saveVolumeDay(ISBN(4), "prh", null);
  expect(ours(await booksForPenguin(500, askAgainBefore()))).toEqual([ISBN(2)]);
  // asked "long ago": the one it had nothing for comes back
  const later = new Date(Date.now() + DAY_MS);
  expect(ours(await booksForPenguin(500, later))).toEqual([ISBN(2), ISBN(4)]);
});

test("Open Library only gets a book no better source dates, once PRH has had its turn", async () => {
  // PRH not asked yet about 3 and 4: none
  expect(ours(await booksForOpenLibrary(500, askAgainBefore(), true))).toEqual(
    [],
  );
  await saveVolumeDay(ISBN(3), "prh", "2020-05-05");
  await saveVolumeDay(ISBN(4), "prh", null);
  expect(ours(await booksForOpenLibrary(500, askAgainBefore(), true))).toEqual([
    ISBN(4),
  ]);
  // without a PRH key, it doesn't wait for PRH
  await prisma.volumeDay.deleteMany({ where: { isbn13: { in: ALL } } });
  expect(ours(await booksForOpenLibrary(500, askAgainBefore(), false))).toEqual(
    [ISBN(3), ISBN(4)],
  );
});

test("each book's day from the most exact source that has one", async () => {
  await saveVolumeDay(ISBN(1), "prh", "2020-01-14");
  await saveVolumeDay(ISBN(2), "prh", "2020-03-10");
  await saveVolumeDay(ISBN(3), "openlibrary", "2020-05");
  await saveVolumeDay(ISBN(4), "prh", null);
  const days = await knownDaysOf(ALL);
  expect(days.get(ISBN(1))).toEqual({ day: "2020-01-07", exact: true });
  // PRH's own day over Google's
  expect(days.get(ISBN(2))).toEqual({ day: "2020-03-10", exact: true });
  expect(days.get(ISBN(3))).toEqual({ day: "2020-05", exact: false });
  expect(days.has(ISBN(4))).toBe(false);
});

test("the after-the-anime list shows them", async () => {
  await saveVolumeDay(ISBN(3), "openlibrary", "2020-05");
  const books = await savedBooksOf(SERIES);
  expect(books.map((b) => b.published)).toEqual([
    "2020-01-07",
    "2020-03-03",
    "2020-05",
    null,
  ]);
});

test("an omnibus book is asked about too", async () => {
  await prisma.seriesVolumes.create({
    data: {
      key: editionsKey(SERIES),
      volumes: [
        {
          key: "omnibus",
          kind: "omnibus",
          label: "Omnibus",
          books: [
            {
              number: 1,
              volumes: [1, 2, 3],
              isbn13: ISBN(5),
              title: null,
              listed: true,
            },
            {
              number: 2,
              volumes: [4, 5, 6],
              isbn13: null,
              title: null,
              listed: false,
            },
          ],
        },
      ],
    },
  });
  expect(ours(await booksForPenguin(500, askAgainBefore()))).toEqual(
    [2, 3, 4, 5].map(ISBN),
  );
});

test("a volume's page says the day its list says", async () => {
  // vol. 3: a reprint's day, later than vol. 4's. The list leaves it out,
  // and so does the page
  await saveVolumeDay(ISBN(3), "openlibrary", "2024-05");
  await saveVolumeDay(ISBN(4), "prh", "2020-07-07");
  const books = await savedBooksOf(SERIES);
  expect(books.map((b) => b.published)).toEqual([
    "2020-01-07",
    "2020-03-03",
    null,
    "2020-07-07",
  ]);
  expect((await volumeAbout(ISBN(3), SERIES))?.published ?? null).toBeNull();
  expect((await volumeAbout(ISBN(4), SERIES))?.published).toBe("2020-07-07");
  // asked without its series: its saved day alone
  expect((await volumeAbout(ISBN(3)))?.published).toBe("2024-05");
});

test("a volume's crawler text says the day its own page says", async () => {
  // the list says vol. 4 came out the 20th; PRH's exact day, the 7th,
  // corrects it on the page, and the text search engines read says the same
  await priceQueries.saveSeriesVolumes(finalKey(SERIES), [
    ...[1, 2, 3].map(listed),
    { ...listed(4), published: "2020-07-20" },
  ]);
  await saveVolumeDay(ISBN(4), "prh", "2020-07-07");
  await prisma.book.deleteMany({ where: { isbn13: ISBN(4) } });
  try {
    await prisma.book.create({
      data: { isbn13: ISBN(4), title: `${SERIES}, Vol. 4` },
    });
    expect((await volumeAbout(ISBN(4), SERIES))?.published).toBe("2020-07-07");
    expect((await getVolumeSummary(ISBN(4)))?.published).toBe("2020-07-07");
  } finally {
    await prisma.book.deleteMany({ where: { isbn13: ISBN(4) } });
  }
});

test("a day still to come is asked again after a week; nothing back keeps it", async () => {
  const coming = new Date(Date.now() + 60 * DAY_MS).toISOString().slice(0, 10);
  await saveVolumeDay(ISBN(3), "prh", coming);
  await saveVolumeDay(ISBN(4), "prh", "2020-05-05");
  const weekAgo = new Date(Date.now() - 7 * DAY_MS);
  expect(ours(await booksForPenguin(500, askAgainBefore(), weekAgo))).toEqual([
    ISBN(2),
  ]);
  const later = new Date(Date.now() + DAY_MS);
  expect(ours(await booksForPenguin(500, askAgainBefore(), later))).toEqual([
    ISBN(2),
    ISBN(3),
  ]);
  await saveVolumeDay(ISBN(3), "prh", null);
  const row = await prisma.volumeDay.findUnique({
    where: { isbn13_source: { isbn13: ISBN(3), source: "prh" } },
  });
  expect(row?.published).toBe(coming);
});
