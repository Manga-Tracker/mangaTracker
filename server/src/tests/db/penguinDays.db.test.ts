// PRH's days asked a batch at a time (prices/volumeDays.ts penguinDaysFor),
// against a real database: a book missing from a short answer is asked
// alone, never saved as "none"; one PRH refuses alone has none only when
// PRH answered another book; a PRH refusing everything, or failing, saves
// nothing more. PRH is never called: fetch answers by the address asked.
import { jest } from "@jest/globals";
import config from "../../config/config.js";
import { penguinDaysFor } from "../../prices/volumeDays.js";
import { closeDb, prisma } from "./testDb.js";

const ISBN = (n: number) => `97819999950${String(n).padStart(2, "0")}`;
const ALL = [1, 2, 3, 4].map(ISBN);
const realFetch = global.fetch;
const realKey = config.PENGUIN_KEY;

const record = (isbn13: string, onsale: string) => ({
  isbn: Number(isbn13),
  title: "Zz Penguin Days 1",
  onsale,
  format: { code: "TR" },
});
// PRH as these tests have it: `batch` answers a batch; `alone` each book
// asked alone (a day, "none" for 404, or a status it refuses with)
function prh(batch: unknown | number, alone: Record<string, string | number>) {
  global.fetch = jest.fn(async (url: unknown) => {
    const one = /\/titles\/(\d{13})\?/.exec(String(url))?.[1];
    const answer = one ? alone[one] : batch;
    if (typeof answer === "number") return new Response("", { status: answer });
    if (one && answer === "none") return new Response("", { status: 404 });
    return Response.json(
      one ? { data: { titles: [{ onsale: answer }] } } : answer,
    );
  }) as unknown as typeof fetch;
}
const saved = async () =>
  Object.fromEntries(
    (
      await prisma.volumeDay.findMany({
        where: { isbn13: { in: ALL }, source: "prh" },
      })
    ).map((row) => [row.isbn13.trim(), row.published]),
  );

beforeAll(() => {
  (config as { PENGUIN_KEY?: string }).PENGUIN_KEY = "test-key";
});
beforeEach(() =>
  prisma.volumeDay.deleteMany({ where: { isbn13: { in: ALL } } }),
);
afterEach(() => {
  global.fetch = realFetch;
});
afterAll(async () => {
  (config as { PENGUIN_KEY?: string }).PENGUIN_KEY = realKey;
  await prisma.volumeDay.deleteMany({ where: { isbn13: { in: ALL } } });
  await closeDb();
});

test("a book missing from a short answer is asked alone, not saved as none", async () => {
  prh(
    { recordCount: 3, data: { titles: [record(ISBN(1), "2025-01-14")] } },
    { [ISBN(2)]: "2027-02-02", [ISBN(3)]: "none" },
  );
  expect(await penguinDaysFor([ISBN(1), ISBN(2), ISBN(3)])).toBe(3);
  expect(await saved()).toEqual({
    [ISBN(1)]: "2025-01-14",
    [ISBN(2)]: "2027-02-02",
    [ISBN(3)]: null,
  });
});

test("a whole answer: a book not in it is one PRH doesn't have", async () => {
  prh(
    { recordCount: 1, data: { titles: [record(ISBN(1), "2025-01-14")] } },
    {},
  );
  expect(await penguinDaysFor([ISBN(1), ISBN(2)])).toBe(2);
  expect(await saved()).toEqual({ [ISBN(1)]: "2025-01-14", [ISBN(2)]: null });
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test("a refused batch is asked one by one; one refused alone has none", async () => {
  prh(400, { [ISBN(1)]: "2025-01-14", [ISBN(2)]: 400 });
  await penguinDaysFor([ISBN(1), ISBN(2)]);
  expect(await saved()).toEqual({ [ISBN(1)]: "2025-01-14", [ISBN(2)]: null });
});

test("PRH refusing every book saves nothing and ends the run", async () => {
  prh(400, { [ISBN(1)]: 400, [ISBN(2)]: 400, [ISBN(3)]: 400 });
  const many = [ISBN(1), ISBN(2), ...Array.from({ length: 20 }, () => ISBN(3))];
  expect(await penguinDaysFor(many)).toBe(0);
  expect(await saved()).toEqual({});
  // (the first batch and its books alone; the second batch never asked)
  expect(
    (global.fetch as unknown as jest.Mock).mock.calls.length,
  ).toBeLessThanOrEqual(21);
});

test("PRH failing a book alone ends the run, nothing saved as none", async () => {
  prh(
    { recordCount: 4, data: { titles: [record(ISBN(1), "2025-01-14")] } },
    { [ISBN(2)]: 503, [ISBN(3)]: "2027-02-02" },
  );
  await penguinDaysFor([ISBN(1), ISBN(2), ISBN(3)]);
  expect(await saved()).toEqual({ [ISBN(1)]: "2025-01-14" });
});
