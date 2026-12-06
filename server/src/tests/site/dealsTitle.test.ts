// The deals page's title names today, by US Pacific time, so the browser and
// the site's server say the same day (client/src/lib/content/deals.ts)
import { dealsTitle } from "../../../../client/src/lib/content/deals.js";

test("the title names today's Pacific date", () => {
  const now = new Date();
  const day = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    month: "short",
    day: "numeric",
  }).format(now);
  expect(dealsTitle(now)).toBe(
    `Manga deals today, ${day}: volumes under their usual price`,
  );
});
