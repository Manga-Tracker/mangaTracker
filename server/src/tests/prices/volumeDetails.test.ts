// A catalog's details as a volume's page says them (models/volumeDetails.ts):
// Google's HTML description as plain text, and only a release day or month
// and a real page count
import {
  knownDay,
  knownPages,
  plainDescription,
} from "../../models/volumeDetails.js";

test("Google's HTML description reads as plain text, its paragraphs kept", () => {
  expect(
    plainDescription(
      "<p><b>Sometimes</b> you find what you yearn for&#39;s&hellip;</p><p>Konatsu &amp; Koyuki<br>meet.</p>",
    ),
  ).toBe("Sometimes you find what you yearn for's…\n\nKonatsu & Koyuki\nmeet.");
  expect(plainDescription("  <p> </p> ")).toBeNull();
  expect(plainDescription(undefined)).toBeNull();
});

test("a release date is a day or a month, never a year alone", () => {
  expect(knownDay("2019-11-12")).toBe("2019-11-12");
  expect(knownDay("2019-11")).toBe("2019-11");
  // "2019" would read as January 2019
  expect(knownDay("2019")).toBeNull();
  expect(knownDay(null)).toBeNull();
});

test("a page count is a book's own", () => {
  expect(knownPages(192)).toBe(192);
  expect(knownPages(0)).toBeNull();
  expect(knownPages(null)).toBeNull();
});

test("named and numbered entities read as their characters", () => {
  expect(
    plainDescription("It&rsquo;s &ldquo;Vol.&nbsp;2&rdquo; &#8212; &#x2026;"),
  ).toBe("It’s “Vol. 2” — …");
});

// ---------- a series' list given the days its volumes' pages know ----------
// (prices/volumeDetails.ts withDaysFilled)
import { dayOf, withDaysFilled } from "../../prices/volumeDetails.js";

const vol = (volume: number, published?: string) => ({
  isbn13: `978150670${String(1000 + volume)}`,
  volume,
  ...(published ? { published } : {}),
});
const daysFor = (pairs: [number, string][]) =>
  new Map(pairs.map(([volume, day]) => [vol(volume).isbn13, day]));
// a day a year from now, from the real clock
const nextYear = `${new Date().getFullYear() + 1}-03-01`;

test("the most exact source first: a collector's list, PRH, Google, then Open Library's month", () => {
  const all = {
    trusted: "2020-01-07",
    prh: "2020-01-14",
    google: "2020-02-01",
    openlibrary: "2020-03",
  };
  expect(dayOf(all)).toBe("2020-01-07");
  expect(dayOf({ ...all, trusted: null })).toBe("2020-01-14");
  // (Google's reprint day for a Dark Horse book never beats PRH's own)
  expect(dayOf({ ...all, trusted: null, prh: null })).toBe("2020-02-01");
  expect(dayOf({ openlibrary: "2020-03" })).toBe("2020-03");
  expect(dayOf({})).toBeNull();
});

test("a volume with no day gets its page's; one with a day keeps it", () => {
  const out = withDaysFilled(
    [vol(40, "2019-10-08"), vol(41), vol(42)],
    daysFor([
      [40, "2001-01-01"],
      [41, "2021-12-14"],
      [42, "2024-04-02"],
    ]),
  );
  expect(out.map((v) => v.published)).toEqual([
    "2019-10-08",
    "2021-12-14",
    "2024-04-02",
  ]);
});

test("a day still to come is left out: whether it's out is the list's call", () => {
  const [one] = withDaysFilled([vol(43)], daysFor([[43, nextYear]]));
  expect(one!.published).toBeUndefined();
});

test("a reprint's day (later than a later volume's) is left out; a year alone too", () => {
  const out = withDaysFilled(
    [vol(28), vol(29), vol(30, "2009-01-01")],
    daysFor([
      [28, "2008"],
      [29, "2023-03-01"],
    ]),
  );
  expect(out.map((v) => v.published)).toEqual([
    undefined,
    undefined,
    "2009-01-01",
  ]);
});
