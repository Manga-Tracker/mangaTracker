// @vitest-environment jsdom
// The practice shelf answers the pages its menu opens: an empty list, never
// "didn't load"
import { expect, test } from "vitest";
import { demoResponse } from "./demo";

test.each([
  ["/api/friends", { friends: [], total: 0 }],
  ["/api/friends?q=mika", { friends: [], total: 0 }],
  ["/api/blocks?limit=3", { blocks: [], total: 0 }],
])("%s is an empty list on the practice shelf", async (path, answer) => {
  const res = await demoResponse(path);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual(answer);
});
