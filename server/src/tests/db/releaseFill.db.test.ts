// What the release fill finds, saved as trusted books (models/
// releaseSources.ts saveFoundBooks), against a real database: a collector's
// book is never replaced, a book no source lists any more goes only when
// every source answered, and the series' list and edition lines take them
// (trustedBooks.ts). No source is called.
import {
  imprintsDue,
  markImprintAsked,
  markReleaseChecked,
  notePrhImprints,
  releaseCheckedAt,
  saveComingBooks,
  saveFoundBooks,
} from "../../models/releaseSources.js";
import {
  trustedEditionDocs,
  trustedSeriesKey,
  withTrustedBooks,
} from "../../prices/trustedBooks.js";
import { buildEditionLines } from "../../prices/editionLines.js";
import type { FoundBook } from "../../prices/releaseRecords.js";
import { closeDb, prisma } from "./testDb.js";

const NAME = "Zzrelease Fill Series";
const series = { name: NAME, seriesKey: trustedSeriesKey(NAME) };
const ISBN = (n: number) => `97819999981${String(n).padStart(2, "0")}`;
const ALL = Array.from({ length: 12 }, (_, i) => ISBN(i + 1));

const single = (n: number, extra: Partial<FoundBook> = {}): FoundBook => ({
  isbn13: ISBN(n),
  kind: "single",
  number: n,
  holds: [],
  title: `${NAME}, Vol. ${n}`,
  publisher: "Kodansha Comics",
  published: `2020-0${n}-01`,
  source: "prh",
  trust: 1,
  ...extra,
});
const grimoire = (n: number, holds: number[]): FoundBook => ({
  isbn13: ISBN(9 + n),
  kind: "edition",
  number: n,
  holds,
  title: `${NAME} Grimoire Edition ${n}`,
  publisher: "Kodansha Comics",
  published: "2026-05-05",
  source: "prh+ann",
  trust: 2,
});

const listed = (n: number, isbn13 = ISBN(n)) => ({
  isbn13,
  title: `${NAME}, Vol. ${n}`,
  authors: null,
  publisher: "Kodansha Comics",
  year: 2020,
  volume: n,
  coverUrl: "",
});

const clean = async () => {
  await prisma.isbnSwap.deleteMany({ where: { toIsbn: { in: ALL } } });
  await prisma.trustedBook.deleteMany({
    where: {
      OR: [{ isbn13: { in: ALL } }, { seriesKey: series.seriesKey }],
    },
  });
};
beforeEach(clean);
const BOTH_ANSWERED = { prh: true, ann: true };
const NONE = { prh: false, ann: false };
afterAll(async () => {
  await clean();
  await closeDb();
});

test("a collector's book stays theirs; the rest are saved under the fill's source", async () => {
  await prisma.trustedBook.create({
    data: {
      isbn13: ISBN(1),
      source: "collector-test",
      trust: 3,
      series: NAME,
      seriesKey: series.seriesKey,
      kind: "single",
      volume: 1,
      title: `${NAME}, Vol. 1`,
      published: "2019-12-31",
    },
  });
  const saved = await saveFoundBooks(
    series,
    [single(1), single(2)],
    BOTH_ANSWERED,
  );
  expect(saved).toBe(1);
  const rows = await prisma.trustedBook.findMany({
    where: { isbn13: { in: [ISBN(1), ISBN(2)] } },
    orderBy: { isbn13: "asc" },
    select: { source: true, published: true },
  });
  expect(rows).toEqual([
    { source: "collector-test", published: "2019-12-31" },
    { source: "prh", published: "2020-02-01" },
  ]);
});

test("a book no source lists now goes only when its sources answered in full", async () => {
  await saveFoundBooks(series, [single(1), single(2)], BOTH_ANSWERED);
  await saveFoundBooks(series, [single(1)], NONE);
  expect(await prisma.trustedBook.count({ where: { isbn13: ISBN(2) } })).toBe(
    1,
  );
  await saveFoundBooks(series, [single(1)], BOTH_ANSWERED);
  expect(await prisma.trustedBook.count({ where: { isbn13: ISBN(2) } })).toBe(
    0,
  );
});

test("the series' list takes a missed volume and a coming day; a lone source swaps nothing", async () => {
  const coming = `${new Date().getFullYear() + 1}-06-15`;
  await saveFoundBooks(
    series,
    [
      single(1),
      // vol. 2: PRH's ISBN differs from the list's, alone: no swap
      single(2, { isbn13: ISBN(8) }),
      single(3, { published: coming }),
    ],
    BOTH_ANSWERED,
  );
  const { volumes, swaps } = await withTrustedBooks(NAME, null, [
    listed(1),
    listed(2),
  ]);
  expect(volumes.map((v) => [v.volume, v.isbn13, v.published ?? null])).toEqual(
    [
      [1, ISBN(1), "2020-01-01"],
      [2, ISBN(2), null],
      [3, ISBN(3), coming],
    ],
  );
  expect(swaps).toEqual([]);
});

test("edition books reach the edition lines with the volumes said", async () => {
  await saveFoundBooks(
    series,
    [grimoire(1, [1, 2, 3]), grimoire(2, [4, 5, 6]), grimoire(3, [])],
    BOTH_ANSWERED,
  );
  const docs = await trustedEditionDocs(NAME);
  const lines = buildEditionLines(NAME, docs, 9);
  expect(
    lines
      .find((line) => line.key === "grimoire")
      ?.books.map((b) => [b.number, b.volumes, b.isbn13]),
  ).toEqual([
    [1, [1, 2, 3], ISBN(10)],
    [2, [4, 5, 6], ISBN(11)],
    [3, [7, 8, 9], ISBN(12)],
  ]);
});

test("a source that found nothing it could ask (no PRH series) leaves its books; the one that answered clears its own", async () => {
  await saveFoundBooks(
    series,
    [
      single(1),
      single(2, { source: "ann" }),
      single(3, { source: "prh+ann", trust: 2 }),
    ],
    BOTH_ANSWERED,
  );
  // this week PRH's search missed the series: only ANN answered, listing none
  await saveFoundBooks(series, [], { prh: false, ann: true });
  const left = await prisma.trustedBook.findMany({
    where: { seriesKey: series.seriesKey },
    select: { source: true },
    orderBy: { isbn13: "asc" },
  });
  expect(left.map((row) => row.source)).toEqual(["prh", "prh+ann"]);
});

const both = (n: number) => single(n, { source: "prh+ann", trust: 2 });
const trustOf = async (n: number) =>
  (await prisma.trustedBook.findUnique({
    where: { isbn13: ISBN(n) },
    select: { source: true, trust: true },
  })) ?? null;

test("a week one source is down never lowers what both said", async () => {
  await saveFoundBooks(series, [both(1)], BOTH_ANSWERED);
  // ANN down: PRH alone finds it
  await saveFoundBooks(series, [single(1)], { prh: true, ann: false });
  expect(await trustOf(1)).toEqual({ source: "prh+ann", trust: 2 });
  // both answered and only PRH lists it now: lowered
  await saveFoundBooks(series, [single(1)], BOTH_ANSWERED);
  expect(await trustOf(1)).toEqual({ source: "prh", trust: 1 });
});

test("a book a list was swapped to is never lowered or removed by the fill", async () => {
  await saveFoundBooks(series, [both(1), both(2)], BOTH_ANSWERED);
  await prisma.isbnSwap.create({
    data: {
      fromIsbn: ISBN(9),
      toIsbn: ISBN(1),
      seriesKey: series.seriesKey,
      volume: 1,
      source: "prh+ann",
    },
  });
  await saveFoundBooks(series, [single(1)], BOTH_ANSWERED);
  expect(await trustOf(1)).toEqual({ source: "prh+ann", trust: 2 });
  await saveFoundBooks(series, [], BOTH_ANSWERED);
  expect(await trustOf(1)).toEqual({ source: "prh+ann", trust: 2 });
  // the one no swap went to goes as before
  expect(await trustOf(2)).toBeNull();
});

test("what PRH says of a book is saved, and a week it says less erases nothing", async () => {
  await saveFoundBooks(
    series,
    [
      single(1, {
        pages: 192,
        listCents: 1299,
        description: "CROSSING PATHS. The true mastermind...",
        coverUrl: "https://images.penguinrandomhouse.com/cover/x",
      }),
    ],
    BOTH_ANSWERED,
  );
  await saveFoundBooks(series, [single(1)], BOTH_ANSWERED);
  expect(
    await prisma.trustedBook.findUnique({
      where: { isbn13: ISBN(1) },
      select: {
        pages: true,
        listCents: true,
        description: true,
        coverUrl: true,
      },
    }),
  ).toEqual({
    pages: 192,
    listCents: 1299,
    description: "CROSSING PATHS. The true mastermind...",
    coverUrl: "https://images.penguinrandomhouse.com/cover/x",
  });
});

test("PRH's manga publishers: noted as seen, each due weekly", async () => {
  const code = "ZZ9";
  await prisma.prhImprint.deleteMany({ where: { code } });
  await notePrhImprints([
    { code, name: "Zz Manga" },
    { code, name: "Zz Manga" },
  ]);
  const weekAgo = new Date(Date.now() - 7 * 86_400_000);
  expect((await imprintsDue(weekAgo)).map((i) => i.code)).toContain(code);
  await markImprintAsked(code);
  expect((await imprintsDue(weekAgo)).map((i) => i.code)).not.toContain(code);
  await prisma.prhImprint.deleteMany({ where: { code } });
});

test("the calendar only adds: a book saved before keeps its volumes and source", async () => {
  await clean();
  // the weekly fill knew what the edition book holds (its back cover)
  await saveFoundBooks(series, [grimoire(1, [1, 2, 3])], BOTH_ANSWERED);
  await saveComingBooks(series, [
    { ...grimoire(1, []), source: "prh", trust: 1, published: "2026-06-02" },
    single(2),
  ]);
  const rows = await prisma.trustedBook.findMany({
    where: { seriesKey: series.seriesKey },
    select: {
      isbn13: true,
      holds: true,
      source: true,
      trust: true,
      published: true,
    },
    orderBy: { isbn13: "asc" },
  });
  expect(rows).toEqual([
    {
      isbn13: ISBN(2),
      holds: [],
      source: "prh",
      trust: 1,
      published: "2020-02-01",
    },
    // (PRH's day taken, nothing else)
    {
      isbn13: ISBN(10),
      holds: [1, 2, 3],
      source: "prh+ann",
      trust: 2,
      published: "2026-06-02",
    },
  ]);
  await clean();
});

test("a collector's book is left alone by the calendar", async () => {
  await clean();
  await prisma.trustedBook.create({
    data: {
      series: NAME,
      seriesKey: series.seriesKey,
      isbn13: ISBN(1),
      kind: "single",
      volume: 1,
      holds: [],
      title: "theirs",
      source: "collector",
      trust: 3,
      published: "2020-01-01",
    },
  });
  expect(
    await saveComingBooks(series, [single(1, { published: "2026-01-01" })]),
  ).toBe(0);
  expect(
    (await prisma.trustedBook.findUnique({ where: { isbn13: ISBN(1) } }))
      ?.published,
  ).toBe("2020-01-01");
  await clean();
});

test("text too long for its column is cut, never failing the save", async () => {
  await clean();
  await saveFoundBooks(
    series,
    [
      single(1, {
        publisher: "P".repeat(300),
        title: "T".repeat(500),
        coverUrl: "https://x/" + "c".repeat(400),
      }),
    ],
    BOTH_ANSWERED,
  );
  const row = await prisma.trustedBook.findUnique({
    where: { isbn13: ISBN(1) },
  });
  expect(row?.publisher).toHaveLength(120);
  expect(row?.title).toHaveLength(300);
  expect(row?.coverUrl).toBeNull();
  await clean();
});

test("a failed look is marked to come round again in a day", async () => {
  const key = series.seriesKey;
  await prisma.releaseSource.deleteMany({ where: { seriesKey: key } });
  const at = new Date(Date.now() - 6 * 86_400_000);
  await markReleaseChecked(key, NAME, at);
  expect((await releaseCheckedAt()).get(key)?.getTime()).toBe(at.getTime());
  await prisma.releaseSource.deleteMany({ where: { seriesKey: key } });
});
