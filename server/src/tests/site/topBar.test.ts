// What the phones' bar under the header says (client/src/lib/topBar.ts), and
// the words it and the home page's list need (client/src/lib/content/updates.ts)
import { updatesFor } from "../../../../client/src/lib/content/updates.js";
import { topBarMessage } from "../../../../client/src/lib/topBar.js";

const DAY = 24 * 60 * 60 * 1000;
const now = 1000 * DAY;
const says = (given: Partial<Parameters<typeof topBarMessage>[0]> = {}) =>
  topBarMessage({
    inApp: false,
    store: "google",
    hasSeries: false,
    firstVisitAt: now - 2 * DAY,
    appClosedAt: 0,
    seenUpdate: null,
    newestUpdate: "Alerts",
    now,
    ...given,
  });

test("someone new sees the site first, until they save a series", () => {
  expect(says({ firstVisitAt: 0 })).toBeNull();
  expect(says({ firstVisitAt: now - 60_000 })).toBeNull();
  expect(says({ firstVisitAt: 0, hasSeries: true })).toBe("app");
});

test("a second visit is told about the app, on either phone", () => {
  expect(says()).toBe("app");
  expect(says({ store: "apple" })).toBe("app");
});

test("the app closed: nothing that day, then what's new, then the app again", () => {
  expect(says({ appClosedAt: now - 60_000 })).toBeNull();
  expect(says({ appClosedAt: now - 2 * DAY })).toBe("new");
  expect(says({ appClosedAt: now - 2 * DAY, seenUpdate: "Alerts" })).toBeNull();
  expect(says({ appClosedAt: now - 61 * DAY })).toBe("app");
});

test("inside the app: only what's new, until they've seen it", () => {
  expect(says({ inApp: true, firstVisitAt: 0 })).toBe("new");
  expect(says({ inApp: true, seenUpdate: "Alerts" })).toBeNull();
  // a newer feature shows again
  expect(says({ inApp: true, seenUpdate: "Older" })).toBe("new");
});

test("a narrow window on a computer has no app to get", () => {
  expect(says({ store: null })).toBe("new");
});

test("the newest four features have their few words", () => {
  for (const { name, line } of updatesFor("web").slice(0, 4))
    expect([name, Boolean(line) && line!.length <= 60]).toEqual([name, true]);
});
