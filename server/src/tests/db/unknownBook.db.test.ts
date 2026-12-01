// A book no catalog knows, as the background jobs see it (getOrCreateBook):
// looked up once a day between them, not by every job on every run. A
// person's visit still looks it up. Open Library itself is never called:
// fetch is replaced.
import { asBackground } from "../../prices/callLog.js";
import {
  forgetUnknownBooks,
  getOrCreateBook,
} from "../../prices/volumeService.js";
import { closeDb, prisma } from "./testDb.js";

// no saved list or book row has it
const UNKNOWN = "9781999993888";
const DAY = 24 * 60 * 60 * 1000;

// Open Library, faked: it has no record of anything. Every call is counted
const realFetch = globalThis.fetch;
let calls = 0;
let reachable = true;
beforeEach(() => {
  calls = 0;
  reachable = true;
  forgetUnknownBooks();
  globalThis.fetch = (async (url: string | URL) => {
    const u = String(url);
    if (!u.includes("openlibrary.org")) throw new Error(`unexpected: ${u}`);
    calls++;
    if (!reachable) throw new Error("fetch failed");
    if (u.includes("/isbn/")) return new Response("", { status: 404 });
    return new Response(JSON.stringify({ docs: [] }));
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});
afterAll(async () => {
  await prisma.book.deleteMany({ where: { isbn13: UNKNOWN } });
  await closeDb();
});

const asAJob = (now: number) =>
  asBackground(() => getOrCreateBook(UNKNOWN, now), "test job");

test("a job finds no book: the jobs don't look it up again for a day", async () => {
  const now = Date.now();
  expect(await asAJob(now)).toBeNull();
  const firstLook = calls;
  expect(firstLook).toBeGreaterThan(0);

  expect(await asAJob(now + 60_000)).toBeNull();
  expect(calls).toBe(firstLook);

  expect(await asAJob(now + DAY + 1)).toBeNull();
  expect(calls).toBeGreaterThan(firstLook);
});

test("a person opening its page still has it looked up", async () => {
  const now = Date.now();
  await asAJob(now);
  const firstLook = calls;
  expect(await getOrCreateBook(UNKNOWN, now + 60_000)).toBeNull();
  expect(calls).toBeGreaterThan(firstLook);
});

test("a catalog that can't be reached says nothing about the book", async () => {
  const now = Date.now();
  reachable = false;
  expect(await asAJob(now)).toBeNull();
  reachable = true;
  const before = calls;
  await asAJob(now + 60_000);
  expect(calls).toBeGreaterThan(before);
});
