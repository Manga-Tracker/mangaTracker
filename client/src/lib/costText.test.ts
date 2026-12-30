import { expect, test } from "vitest";
import { costText } from "./costText";

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
const book = (cents: number | null, days = 1) => ({
  cents,
  checkedAt: daysAgo(days),
});

test("exact only when every book is priced, none over 30 days ago", () => {
  expect(costText([book(4399), book(4400)])).toBe("$87.99");
  expect(costText([book(4399), book(4400, 42)])).toBe("about $90");
  expect(costText([book(4399), book(4400), book(null)])).toBe("about $130");
  expect(costText([book(4399), book(null), book(null)])).toBeNull();
});
