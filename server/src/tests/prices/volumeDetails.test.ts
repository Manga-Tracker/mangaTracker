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
import {
  dayOf,
  knownDayOf,
  lineIsbns,
  linesWithDays,
  withDaysFilled,
  type KnownDay,
} from "../../prices/volumeDetails.js";
import { surelyOut } from "../../prices/preorder.js";
import type { EditionBook, EditionLine } from "../../prices/editionLines.js";

const vol = (volume: number, published?: string) => ({
  isbn13: `978150670${String(1000 + volume)}`,
  volume,
  ...(published ? { published } : {}),
});
// a source's day for each volume: Google's or Open Library's unless `exact`
// (a collector's list or PRH)
const daysFor = (pairs: [number, string][], exact = false) =>
  new Map<string, KnownDay>(
    pairs.map(([volume, day]) => [vol(volume).isbn13, { day, exact }]),
  );
// a month not over yet by the real clock (tomorrow's: on a month's last day
// that month counts as out), and last year's
const thisMonth = new Date(Date.now() + 24 * 60 * 60 * 1000)
  .toISOString()
  .slice(0, 7);
const lastYear = `${new Date().getFullYear() - 1}-06-15`;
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
  // ANN's (least checked) after Google's, before Open Library's month
  expect(dayOf({ google: "2020-02-01", ann: "2020-02-04" })).toBe("2020-02-01");
  expect(dayOf({ ann: "2020-02-04", openlibrary: "2020-03" })).toBe(
    "2020-02-04",
  );
  expect(knownDayOf({ ann: "2020-02-04" })?.exact).toBe(false);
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

test("only a collector's list or PRH is exact enough to correct a list's day", () => {
  expect(knownDayOf({ prh: "2008-11-04", google: "2023-03-01" })).toEqual({
    day: "2008-11-04",
    exact: true,
  });
  expect(knownDayOf({ google: "2023-03-01" })).toEqual({
    day: "2023-03-01",
    exact: false,
  });
  expect(knownDayOf({ google: "2023" })).toBeNull();
});

test("PRH's day corrects a reprint day the list has from Google", () => {
  const out = withDaysFilled(
    [vol(28, "2008-03-01"), vol(29, "2023-03-01"), vol(30, "2009-01-01")],
    daysFor([[29, "2008-11-04"]], true),
  );
  expect(out.map((v) => v.published)).toEqual([
    "2008-03-01",
    "2008-11-04",
    "2009-01-01",
  ]);
  // Google's or Open Library's own day never replaces the list's
  const [kept] = withDaysFilled(
    [vol(29, "2023-03-01")],
    daysFor([[29, "2008-11-04"]]),
  );
  expect(kept!.published).toBe("2023-03-01");
});

test("a list's day still to come is never corrected: it's the list's call", () => {
  const [coming] = withDaysFilled(
    [vol(43, nextYear)],
    daysFor([[43, lastYear]], true),
  );
  expect(coming!.published).toBe(nextYear);
});

test("a month alone counts as out once it's over", () => {
  expect(surelyOut(thisMonth)).toBe(false);
  expect(surelyOut(lastYear.slice(0, 7))).toBe(true);
  expect(surelyOut(lastYear)).toBe(true);
  expect(surelyOut(nextYear)).toBe(false);
  expect(surelyOut(null)).toBe(false);
  const [now] = withDaysFilled([vol(44)], daysFor([[44, thisMonth]]));
  expect(now!.published).toBeUndefined();
});

test("an edition line's books get days by the same rule, numbered as the line", () => {
  const book = (
    number: number,
    isbn13: string | null,
    published?: string,
  ): EditionBook => ({
    number,
    volumes: [number * 3 - 2, number * 3 - 1, number * 3],
    isbn13,
    title: null,
    listed: true,
    ...(published ? { published } : {}),
  });
  const line: EditionLine = {
    key: "omnibus",
    kind: "omnibus",
    label: "Omnibus",
    books: [
      book(1, "9781974700001", "2017-01-03"),
      book(2, "9781974700002"),
      book(3, null),
      // a year alone is no day: Open Library's month says more
      book(4, "9781974700004", "2018"),
    ],
  };
  const days = new Map<string, KnownDay>([
    ["9781974700002", { day: "2017-05-02", exact: true }],
    ["9781974700004", { day: "2018-02", exact: false }],
  ]);
  const [dated] = linesWithDays([line], days);
  expect(dated!.books.map((b) => b.published ?? null)).toEqual([
    "2017-01-03",
    "2017-05-02",
    null,
    "2018-02",
  ]);
});

test("a later book's year or month alone makes no reprint of an earlier book's full day", () => {
  const out = withDaysFilled(
    [vol(5), vol(6, "2019"), vol(7, "2019-05")],
    daysFor([[5, "2019-06-01"]]),
  );
  expect(out[0]!.published).toBe("2019-06-01");
});

test("a saved failed edition build ([{ failed: true }]) has no books to read", () => {
  const failed = [{ failed: true }] as unknown as EditionLine[];
  expect(lineIsbns(failed)).toEqual([]);
  expect(linesWithDays(failed, new Map())).toEqual(failed);
});

test("the first usable day wins, and only a full day from an exact source is exact", () => {
  // a trusted year alone doesn't hide PRH's day
  expect(knownDayOf({ trusted: "2019", prh: "2019-06-04" })).toEqual({
    day: "2019-06-04",
    exact: true,
  });
  // a trusted month gives way to a full day; alone, it's no exact day
  expect(knownDayOf({ trusted: "2019-06", google: "2019-06-04" })).toEqual({
    day: "2019-06-04",
    exact: false,
  });
  expect(knownDayOf({ trusted: "2019-06" })).toEqual({
    day: "2019-06",
    exact: false,
  });
  expect(dayOf({ trusted: "2019", google: "2019-06-04" })).toBe("2019-06-04");
});
