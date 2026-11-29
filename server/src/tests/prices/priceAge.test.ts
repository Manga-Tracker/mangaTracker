// How old a saved price can be (models/priceAge.ts): a volume's page shows
// prices up to 90 days old; from then to a year, its last ones only while a
// live check runs (olderButKept)
import { olderButKept, shownOnItsPage } from "../../models/priceAge.js";

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n: number, now: number) => new Date(now - n * DAY);

test("older than its page shows, up to a year, is kept for while a check runs", () => {
  const now = Date.now();
  expect(shownOnItsPage(daysAgo(89, now), now)).toBe(true);
  expect(olderButKept(daysAgo(89, now), now)).toBe(false);
  expect(olderButKept(daysAgo(150, now), now)).toBe(true);
  expect(olderButKept(daysAgo(400, now), now)).toBe(false);
});
