// How the release fill treats a source that fails, against a real database
// (prices/releaseFill.ts lookAtSeries, releaseCalendar.ts fillCalendar):
// an ANN search counts as done only when it finished; ANN being down is a
// failure only for a series that would have asked it; a series is never
// searched with no ISBNs; a key too long is never cut; a publisher that
// fails is asked again in a day. No source is called: fetch is faked.
import { jest } from "@jest/globals";
import config from "../../config/config.js";
import { notePrhImprints, seriesKeyFits } from "../../models/releaseSources.js";
import { lookAtSeries, seriesBlurbs } from "../../prices/releaseFill.js";
import type { FoundBook } from "../../prices/releaseRecords.js";
import { fillCalendar } from "../../prices/releaseCalendar.js";
import { closeDb, prisma } from "./testDb.js";

const realFetch = global.fetch;
const realKey = config.PENGUIN_KEY;
const setKey = (key: string | undefined) => {
  (config as { PENGUIN_KEY?: string }).PENGUIN_KEY = key;
};
const DAY_MS = 86_400_000;
const LISTED = ["9781999994001", "9781999994002"];

beforeEach(() => setKey(undefined));
afterEach(() => {
  global.fetch = realFetch;
});
afterAll(async () => {
  setKey(realKey);
  await closeDb();
});

// ANN answering every request with `body`, or failing
const ann = (body: string | Error) => {
  global.fetch = jest.fn(async () => {
    if (body instanceof Error) throw body;
    return new Response(body);
  }) as unknown as typeof fetch;
};
const look = (known: Parameters<typeof lookAtSeries>[2], listed = LISTED) =>
  lookAtSeries("Zzrelease Looks", listed, known, new Date());

test("an ANN search that failed isn't counted: it's tried again in a day", async () => {
  ann(new Error("offline"));
  const looked = await look({ annId: null, blurbHolds: {} });
  expect(looked.annSearchedAt).toBeNull();
  expect(looked.failed).toBe(true);
  expect(looked.annFailed).toBe(true);
  expect(looked.answered.ann).toBe(false);
});

test("an ANN search that finished, finding none, waits a month", async () => {
  global.fetch = jest.fn(
    async (url: unknown) =>
      new Response(
        String(url).includes("reports.xml")
          ? "<report></report>"
          : "<ann></ann>",
      ),
  ) as unknown as typeof fetch;
  const looked = await look({ annId: null, blurbHolds: {} });
  expect(looked.annId).toBe(0);
  expect(looked.annSearchedAt).not.toBeNull();
  expect(looked.failed).toBe(false);
  // (a week later: not searched again)
  global.fetch = jest.fn() as unknown as typeof fetch;
  const later = await lookAtSeries(
    "Zzrelease Looks",
    LISTED,
    { annId: 0, blurbHolds: {}, annSearchedAt: looked.annSearchedAt },
    new Date(Date.now() + 7 * DAY_MS),
  );
  expect(global.fetch).not.toHaveBeenCalled();
  expect(later.failed).toBe(false);
});

test("a known ANN entry that's gone is searched again next week", async () => {
  const looked = await look({
    annId: 123,
    annEntry: null,
    annSearchedAt: new Date(),
    blurbHolds: {},
  });
  expect(looked.annId).toBe(0);
  expect(looked.annSearchedAt).toBeNull();
});

test("ANN down is a failure only for a series that would have asked it", async () => {
  global.fetch = jest.fn() as unknown as typeof fetch;
  const waiting = await look({
    annId: 0,
    annSearchedAt: new Date(),
    blurbHolds: {},
    annDown: true,
  });
  expect(waiting.failed).toBe(false);
  const known = await look({ annId: 123, blurbHolds: {}, annDown: true });
  expect(known.failed).toBe(true);
  expect(known.annId).toBe(123);
  expect(global.fetch).not.toHaveBeenCalled();
});

test("a series with no ISBNs isn't searched on ANN", async () => {
  global.fetch = jest.fn() as unknown as typeof fetch;
  const looked = await look({ annId: null, blurbHolds: {} }, []);
  expect(global.fetch).not.toHaveBeenCalled();
  expect(looked.failed).toBe(false);
});

test("a key too long for its column is left out, never cut", async () => {
  expect(seriesKeyFits("Witch Hat Atelier")).toBe(true);
  expect(seriesKeyFits("Zz ".repeat(100))).toBe(false);
  await notePrhImprints([{ code: "ZZTOOLONGCODE", name: "Zz" }]);
  expect(
    await prisma.prhImprint.count({
      where: { code: { startsWith: "ZZTOOLONG" } },
    }),
  ).toBe(0);
});

test("a publisher whose calendar fails is asked again in a day, the others still", async () => {
  setKey("test-key");
  const before = await prisma.prhImprint.findMany();
  const now = new Date();
  try {
    await prisma.prhImprint.updateMany({ data: { askedAt: now } });
    await prisma.prhImprint.createMany({
      data: [
        { code: "ZZA", name: "Zz Failing" },
        { code: "ZZB", name: "Zz Working" },
      ],
    });
    global.fetch = jest.fn(async (url: unknown) =>
      String(url).includes("imprintCode=ZZA")
        ? new Response("", { status: 503 })
        : Response.json({ recordCount: 0, data: { titles: [] } }),
    ) as unknown as typeof fetch;
    await fillCalendar(now);
    const asked = Object.fromEntries(
      (
        await prisma.prhImprint.findMany({
          where: { code: { in: ["ZZA", "ZZB"] } },
        })
      ).map((row) => [row.code, row.askedAt?.getTime()]),
    );
    expect(asked.ZZB).toBe(now.getTime());
    // (marked six days ago: due again a day from now)
    expect(asked.ZZA).toBe(now.getTime() - 6 * DAY_MS);
  } finally {
    await prisma.prhImprint.deleteMany({
      where: { code: { in: ["ZZA", "ZZB"] } },
    });
    for (const row of before)
      await prisma.prhImprint.update({
        where: { code: row.code },
        data: { askedAt: row.askedAt },
      });
  }
});

const edition = (isbn13: string, number: number | null): FoundBook => ({
  isbn13,
  kind: "edition",
  number,
  holds: [],
  title: "Zz Deluxe",
  publisher: null,
  published: null,
  source: "prh",
  trust: 1,
});

test("the same volumes on two books' pages are the series' blurb", () => {
  const read = { A: [1, 2, 3], B: [1, 2, 3], C: [4, 5, 6] };
  // books 1 and 2 both "collecting volumes 1-3": neither holds them for sure
  expect([
    ...seriesBlurbs([edition("A", 1), edition("B", 2), edition("C", 3)], read),
  ]).toEqual(["1,2,3"]);
});

test("one book counted once: ANN's range (no number) and PRH's number 1", () => {
  const read = { A: [1, 2, 3], B: [1, 2, 3] };
  // A is in both lists; B is A's twin (another binding of book 1)
  const books = [edition("A", null), edition("A", 1), edition("B", 1)];
  expect(seriesBlurbs(books, read).size).toBe(0);
  // two books with no number at all are no evidence either
  expect(
    seriesBlurbs([edition("A", null), edition("B", null)], read).size,
  ).toBe(0);
});
