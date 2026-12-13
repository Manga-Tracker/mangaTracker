// A backup read back in: two of its entries that are one series come in as
// one with nothing of either lost, and a place kept on To read stays
import { mergeSameSeries } from "../../../../client/src/lib/imports/bookGroups.js";
import type { BookSeries } from "../../../../client/src/lib/imports/bookTypes.js";
import { toMangaInput, type MalEntry } from "../../util/shelf/malEntry.js";

const row = (more: Partial<BookSeries>): BookSeries => ({
  key: "a",
  title: "Vagabond",
  otherNames: [],
  books: 1,
  ownedVolumes: 1,
  readVolumes: 0,
  score: 0,
  planned: false,
  lightNovel: false,
  restore: true,
  ...more,
});

test("two entries of one series keep both's place, notes and finish", () => {
  const [merged, ...rest] = mergeSameSeries(
    [
      row({ chapters: 12, notes: "First print" }),
      row({
        key: "b",
        title: "Vagabond VIZBIG Edition",
        chapters: 327,
        finished: true,
        readTo: 37,
        notes: "Signed",
      }),
    ],
    () => 30656,
  );
  expect(rest).toEqual([]);
  expect(merged).toMatchObject({
    chapters: 327,
    finished: true,
    readTo: 37,
    notes: "First print\nSigned",
  });
});

test("a To read series in a backup keeps where they'd got to", () => {
  const entry = {
    title: "Berserk",
    planned: true,
    finished: false,
    chapters: 57,
    readVolumes: 6,
    ownedVolumes: 0,
    score: 0,
  } as unknown as MalEntry;
  expect(toMangaInput({ ...entry, restore: true }, null)).toMatchObject({
    planned: true,
    bookmark: 57,
    readVolume: 6,
  });
  // any other file's list says nothing about a place in one to read
  expect(toMangaInput(entry, null)).toMatchObject({
    bookmark: null,
    readVolume: null,
  });
});
