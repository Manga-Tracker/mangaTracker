// A book of an edition line no catalog listed under its edition's name,
// found under a plain title (prices/editionGaps.ts). The records are Open
// Library's own for One Piece's Omnibus 32 (2026-12-06)
import {
  gapFill,
  plainTitleOf,
  withGapsFilled,
  type GapRecord,
} from "../../prices/editionGaps.js";
import type { EditionLine } from "../../prices/editionLines.js";

// Omnibus 31 and 33 listed with their days; 32 worked out between them
const omnibus = (): EditionLine => ({
  key: "omnibus",
  kind: "omnibus",
  label: "Omnibus",
  books: [
    {
      number: 31,
      volumes: [91, 92, 93],
      isbn13: "9781974721139",
      title: "One Piece (Omnibus Edition), Vol. 31",
      listed: true,
      published: "2021-06-08",
    },
    {
      number: 32,
      volumes: [94, 95, 96],
      isbn13: null,
      title: null,
      listed: false,
    },
    {
      number: 33,
      volumes: [97, 98, 99],
      isbn13: "9781974741090",
      title: "One Piece (Omnibus Edition), Vol. 33",
      listed: true,
      published: "2023-12-12",
    },
  ],
});

const single: GapRecord = {
  title: "ONE PIECE 32",
  isbn13: "9781421546322",
  years: [2004, 2006, 2010, 2011],
};
const theOmnibus: GapRecord = {
  title: "One Piece , Vol. 32",
  isbn13: "9781974724062",
  years: [2022],
};
const singles = new Set(["9781421534480"]);
const none = new Set<string>();

test("a plain title is the series, then only Vol. and the one number", () => {
  expect(plainTitleOf("One Piece", "One Piece , Vol. 32", 32)).toBe(true);
  expect(plainTitleOf("One Piece", "ONE PIECE 32", 32)).toBe(true);
  expect(plainTitleOf("One Piece", "One Piece, Volume 32", 32)).toBe(true);
  expect(plainTitleOf("One Piece", "One Piece , Vol. 31", 32)).toBe(false);
  expect(
    plainTitleOf("One Piece", "One Piece 3-In-1 Edition Manga Set 21-32", 32),
  ).toBe(false);
  expect(plainTitleOf("One Piece", "One Piece Coloring Pages 32", 32)).toBe(
    false,
  );
});

test("Omnibus 32: the 2022 record fills it; the single of the same number came out years before", () => {
  expect(
    gapFill("One Piece", omnibus(), 32, [single, theOmnibus], singles, none),
  ).toEqual(theOmnibus);
});

test("a known single is never taken, whatever its years", () => {
  const known = new Set([theOmnibus.isbn13]);
  expect(
    gapFill("One Piece", omnibus(), 32, [single, theOmnibus], known, none),
  ).toBeNull();
});

test("two records that pass: nothing is guessed", () => {
  const another: GapRecord = { ...theOmnibus, isbn13: "9781974799990" };
  expect(
    gapFill("One Piece", omnibus(), 32, [theOmnibus, another], singles, none),
  ).toBeNull();
});

test("no window without a dated listed book on both sides", () => {
  const line = omnibus();
  line.books[2]!.published = null;
  expect(
    gapFill("One Piece", line, 32, [theOmnibus], singles, none),
  ).toBeNull();
});

test("the lines come back with the gap filled; a listed book is never asked about", async () => {
  const asked: number[] = [];
  const [line] = await withGapsFilled(
    "One Piece",
    [omnibus()],
    singles,
    async (_name, number) => {
      asked.push(number);
      return [single, theOmnibus];
    },
  );
  expect(asked).toEqual([32]);
  expect(line!.books[1]).toMatchObject({
    number: 32,
    isbn13: "9781974724062",
    // named by its line, never "One Piece, Vol. 32", which reads as the single
    title: null,
    listed: true,
  });
  expect(line!.books[1]!.published).toBeUndefined();
});

test("a search that fails leaves the gap as it was", async () => {
  const [line] = await withGapsFilled(
    "One Piece",
    [omnibus()],
    singles,
    async () => {
      throw new Error("Open Library answered 503");
    },
  );
  expect(line!.books[1]).toMatchObject({ isbn13: null, listed: false });
});

test("no singles known: nothing is filled, nothing asked", async () => {
  let asked = 0;
  const [line] = await withGapsFilled(
    "One Piece",
    [omnibus()],
    new Set(),
    async () => {
      asked++;
      return [theOmnibus];
    },
  );
  expect(asked).toBe(0);
  expect(line!.books[1]).toMatchObject({ isbn13: null, listed: false });
});

test("a 979-8 record fills a gap only with a publisher we know: never a self-published bootleg", () => {
  const bootleg: GapRecord = {
    title: "One Piece Vol. 32",
    isbn13: "9798692521675",
    years: [2022],
    publishers: ["Independently published"],
  };
  expect(gapFill("One Piece", omnibus(), 32, [bootleg], singles, none)).toBe(
    null,
  );
  const kodansha = { ...bootleg, publishers: ["Kodansha Comics"] };
  expect(gapFill("One Piece", omnibus(), 32, [kodansha], singles, none)).toBe(
    kodansha,
  );
});
