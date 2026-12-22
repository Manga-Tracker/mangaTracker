import {
  cameFromSaid,
  cameFromShort,
  cleanCameFrom,
} from "../../stats/cameFrom.js";

test("how the owner reads where a reader came from", () => {
  expect(
    cameFromSaid({
      via: "web",
      site: "reddit.com",
      source: "reddit",
      medium: "post",
      landing: "/after-anime/kingdom",
    }),
  ).toBe("reddit.com · tagged reddit / post · landed on /after-anime/kingdom");
  expect(cameFromSaid({ via: "ios" })).toBe("iPhone app");
  expect(cameFromSaid({ via: "web", landing: "/" })).toBe(
    "typed in or no referrer · landed on /",
  );
  expect(cameFromSaid(null)).toBeNull();
});

test("what's kept is cleaned: junk in, little out", () => {
  expect(cleanCameFrom(null)).toBeNull();
  expect(cleanCameFrom("x")).toBeNull();
  expect(
    cleanCameFrom({
      referrer: "javascript:alert(1)",
      landing: "https://evil.example/",
      source: 42,
      campaign: "x".repeat(500),
    }),
  ).toEqual({ via: "web", campaign: "x".repeat(60) });
  expect(
    cleanCameFrom({ referrer: "https://mangatracker.xyz/prices" }),
  ).toEqual({ via: "web" });
});

test("the People table's few words", () => {
  expect(cameFromShort({ via: "web", site: "google.com" })).toBe("google.com");
  expect(cameFromShort({ via: "web", source: "reddit" })).toBe("tag: reddit");
  expect(cameFromShort({ via: "web" })).toBe("Direct");
  expect(cameFromShort({ via: "ios" })).toBe("iPhone app");
  expect(cameFromShort(null)).toBeNull();
});
