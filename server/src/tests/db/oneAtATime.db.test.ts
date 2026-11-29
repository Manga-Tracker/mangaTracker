// A job only one server runs at a time (util/oneAtATime.ts): while one run
// holds the lock, another skips its turn; once it's done, the next one runs
import { oneAtATime } from "../../util/oneAtATime.js";
import { closeDb } from "./testDb.js";

afterAll(async () => {
  await closeDb();
});

test("a second run while the first works skips its turn", async () => {
  let release!: () => void;
  const held = new Promise<void>((done) => (release = done));
  const first = oneAtATime(
    "test-one-at-a-time",
    () => held.then(() => 1),
    10_000,
  );
  // give the first a moment to take the lock
  await new Promise((done) => setTimeout(done, 200));
  const second = await oneAtATime("test-one-at-a-time", async () => 2, 10_000);
  expect(second).toBe("locked");
  release();
  expect(await first).toBe(1);
  // and with nobody holding it, the next run goes ahead
  expect(await oneAtATime("test-one-at-a-time", async () => 3, 10_000)).toBe(3);
});
