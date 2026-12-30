// The cheapest way to finish a series (client/src/lib/finishWays.ts):
// singles, or an edition's books, said only when an edition is clearly cheaper
import {
  cheaperEdition,
  cheaperWords,
  waysBooksText,
} from "../../../../client/src/lib/finishWays.js";
import type { EditionLine } from "../../../../client/src/lib/editions.js";

const singles = (
  to: number,
  cents: number | null = 1000,
  used: number | null = null,
) =>
  Array.from({ length: to }, (_, i) => ({
    volume: i + 1,
    knownPriceCents: cents,
    usedCents: used,
    isbn13: `s${i + 1}`,
  }));
const line = (
  label: string,
  prices: (number | null)[],
  per = 3,
  used: (number | null)[] = [],
): EditionLine => ({
  key: label.toLowerCase(),
  kind: "omnibus",
  label,
  books: prices.map((cents, i) => ({
    number: i + 1,
    volumes: Array.from({ length: per }, (_, j) => i * per + j + 1),
    isbn13: `${label}${i + 1}`,
    title: `${label} ${i + 1}`,
    listed: true,
    knownPriceCents: cents,
    usedCents: used[i] ?? null,
  })),
});
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

test("an edition clearly cheaper: its books, and what singles would cost", () => {
  // own 1-3; 4-9 in singles $60, as Definitive 2 and 3 $40
  const way = cheaperEdition(range(4, 9), singles(9), [
    line("Definitive", [2000, 2000, 2000]),
  ])!;
  expect(way.newCents).toBe(4000);
  expect(way.clearlyNew).toBe(true);
  expect(waysBooksText(way)).toBe("Definitive books 2–3");
});

test("not clearly cheaper: nothing said", () => {
  expect(
    cheaperEdition(range(4, 9), singles(9), [
      line("Definitive", [3500, 3500, 3500]),
    ]),
  ).toBeNull();
  // cheaper by less than a tenth
  expect(
    cheaperEdition(range(4, 9), singles(9), [
      line("Definitive", [2800, 2800, 2800]),
    ]),
  ).toBeNull();
});

test("volumes no book holds are counted as singles", () => {
  // 4-10 wanted: Definitive 2-3 hold 4-9, vol. 10 a single ($10)
  const way = cheaperEdition(range(4, 10), singles(10), [
    line("Definitive", [2000, 2000, 2000]),
  ])!;
  expect(way.newCents).toBe(5000);
  expect(cheaperWords(way).plus).toBe("+ vol. 10");
});

test("used weighed against used: an out-of-print edition with no new copy", () => {
  // singles: no new price, $8 used each; VIZBIG used only, $12 a book
  // no new price anywhere: only used is weighed
  const way = cheaperEdition(range(1, 9), singles(9, null, 800), [
    line("VIZBIG", [null, null, null], 3, [1200, 1200, 1200]),
  ])!;
  expect(way.newCents).toBeNull();
  expect(way.usedCents).toBe(3600);
  expect(way.clearlyUsed).toBe(true);
  const priced = cheaperEdition(range(1, 9), singles(9, 1000, 800), [
    line("VIZBIG", [null, null, null], 3, [1200, 1200, 1200]),
  ])!;
  expect(priced.newCents).toBeNull();
  expect(priced.usedCents).toBe(3600);
  expect(priced.clearlyUsed).toBe(true);
  expect(priced.clearlyNew).toBe(false);
});

test("new and used never mixed: a used edition isn't cheaper than new singles", () => {
  // singles $10 new, no used; the edition only used, cheap
  expect(
    cheaperEdition(range(1, 9), singles(9, 1000, null), [
      line("VIZBIG", [null, null, null], 3, [500, 500, 500]),
    ]),
  ).toBeNull();
});

test("too few of the books priced: no estimate from a guess", () => {
  expect(
    cheaperEdition(range(1, 12), singles(12), [
      line("VIZBIG", [1000, null, null, null]),
    ]),
  ).toBeNull();
});

test("the cheapest of several editions; books named with their gaps", () => {
  const way = cheaperEdition(range(4, 9), singles(9), [
    line("Definitive", [2000, 2000, 2000]),
    line("Omnibus", [1500, 1500, 1500]),
  ])!;
  expect(way.line.label).toBe("Omnibus");
  expect(
    waysBooksText({
      ...way,
      books: [way.line.books[0]!, way.line.books[2]!],
    }),
  ).toBe("Omnibus books 1, 3");
});

test("a new edition under what used singles cost, when none are sold new", () => {
  // 1-6 used at $50 each, $300; two new omnibuses, $40
  const omnibus = [line("Omnibus", [2000, 2000])];
  const way = cheaperEdition(range(1, 6), singles(6, null, 5000), omnibus)!;
  expect(way).toMatchObject({
    newCents: 4000,
    newUnderUsed: true,
    clearlyNew: false,
    clearlyUsed: false,
  });
  // $300 used against $260 new: enough when every price is known, but not
  // with one of them guessed
  const close = (...prices: (number | null)[]) =>
    cheaperEdition(range(1, 6), singles(6, null, 5000), [
      line("Omnibus", prices),
    ]);
  expect(close(13_000, 13_000)?.newUnderUsed).toBe(true);
  expect(close(26_000, null)).toBeNull();
  expect(close(13_000, null)).toBeNull();
  // used singles for less: nothing to say
  expect(
    cheaperEdition(range(1, 6), singles(6, null, 600), omnibus),
  ).toBeNull();
  // sold new as well: weighed new against new, as ever
  expect(
    cheaperEdition(range(1, 6), singles(6, 700, 5000), omnibus),
  ).toBeNull();
});

test("no saving is claimed on a price over 30 days old", () => {
  const daysAgo = (days: number) =>
    new Date(Date.now() - days * 86_400_000).toISOString();
  const old = (edition: number, single = 1) => {
    const lines = line("Definitive", [2000, 2000, 2000]);
    const books = lines.books.map((b) => ({
      ...b,
      knownCheckedAt: daysAgo(edition),
    }));
    const way = cheaperEdition(
      range(1, 9),
      singles(9).map((v) => ({ ...v, knownCheckedAt: daysAgo(single) })),
      [{ ...lines, books }],
    )!;
    // the edition is still shown either way
    expect(way.newCents).toBe(6000);
    return cheaperWords(way);
  };
  expect(old(1)).toMatchObject({ newExact: true, oldNew: false });
  expect(old(42)).toMatchObject({ newExact: false, oldNew: true });
  expect(old(1, 42)).toMatchObject({ oldNew: true, oldUsed: false });
});

test("an edition that saves on recent prices goes before one that only may", () => {
  const daysAgo = (days: number) =>
    new Date(Date.now() - days * 86_400_000).toISOString();
  const priced = (label: string, cents: number, days: number) => {
    const made = line(label, [cents, cents, cents]);
    return {
      ...made,
      books: made.books.map((b) => ({ ...b, knownCheckedAt: daysAgo(days) })),
    };
  };
  const recent = priced("Recent", 2100, 1);
  const older = priced("Older", 2000, 60);
  for (const lines of [
    [recent, older],
    [older, recent],
  ])
    expect(cheaperEdition(range(1, 9), singles(9), lines)?.line.label).toBe(
      "Recent",
    );
  // with nothing better, the older one still shows
  expect(cheaperEdition(range(1, 9), singles(9), [older])?.line.label).toBe(
    "Older",
  );
});
