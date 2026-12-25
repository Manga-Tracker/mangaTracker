import {
  entryIsLightNovel,
  namesOf,
  ownsWholeSeries,
  readWholeSeries,
  shelfKey,
  toMangaInput,
  type MalEntry,
} from "../../util/shelf/malEntry.js";

const entry = (over: Partial<MalEntry> = {}): MalEntry => ({
  malId: 35243,
  title: "Haikyuu!!",
  finished: false,
  chapters: 222,
  readVolumes: 22,
  ownedVolumes: 0,
  score: 0,
  ...over,
});

const listing = {
  name: "Attack on Titan",
  altNames: ["Shingeki no Kyojin"],
  cover: "https://example.com/c.jpg",
  genre: "Action",
  lightNovel: false,
  latestChapter: null as number | null,
  totalVolumes: null as number | null,
};

test("uses AniList's name, cover and genre when it has them", () => {
  const input = toMangaInput(entry({ title: "Shingeki no Kyojin" }), listing);
  expect(input.name).toBe("Attack on Titan");
  expect(input.image).toBe(listing.cover);
  expect(input.genre).toBe("Action");
});

test("keeps the MyAnimeList title when AniList has nothing", () => {
  const input = toMangaInput(entry(), null);
  expect(input.name).toBe("Haikyuu!!");
  expect(input.image).toBeNull();
});

test("retail volumes are what they own, otherwise volumes read", () => {
  expect(toMangaInput(entry({ ownedVolumes: 5 }), null).volumesOwned).toBe(5);
  expect(toMangaInput(entry(), null).volumesOwned).toBe(22);
  expect(toMangaInput(entry({ readVolumes: 0 }), null).volumesOwned).toBeNull();
});

test("a score out of 10 becomes stars, and 0 means not rated", () => {
  expect(toMangaInput(entry({ score: 9 }), null).rating).toBe(5);
  expect(toMangaInput(entry({ score: 7 }), null).rating).toBe(4);
  expect(toMangaInput(entry(), null).rating).toBeNull();
});

test("notes are cut to what the shelf allows", () => {
  const input = toMangaInput(entry({ comments: "x".repeat(500) }), null);
  expect(input.description).toHaveLength(450);
});

test("it can be matched under any of its names", () => {
  const names = namesOf(entry({ title: "Shingeki no Kyojin" }), listing);
  expect(names).toContain("attackontitan");
  expect(names).toContain("shingekinokyojin");
});

test("a title with no Latin letters still has a name to match on", () => {
  expect(namesOf(entry({ title: "葬送のフリーレン" }), null)).toEqual([
    "葬送のフリーレン",
  ]);
});

describe("covers from a book app import", () => {
  const entry = {
    title: "Chainsaw Man",
    finished: false,
    chapters: 0,
    readVolumes: 2,
    ownedVolumes: 4,
    score: 8,
    cover:
      "https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/x.jpg",
  };

  test("AniList's cover is used when there's no MyAnimeList listing", () => {
    expect(toMangaInput(entry, null).image).toBe(entry.cover);
  });

  test("a MyAnimeList listing's cover still wins", () => {
    const listing = {
      name: "Chainsaw Man",
      altNames: [],
      cover: "https://listing/cover.jpg",
      genre: null,
      lightNovel: false,
      latestChapter: null,
      totalVolumes: null,
    };
    expect(toMangaInput(entry, listing).image).toBe(
      "https://listing/cover.jpg",
    );
  });
});

test("a plan to read entry goes on the To read list, not started", () => {
  const input = toMangaInput(
    {
      title: "Vagabond",
      finished: false,
      chapters: 12,
      readVolumes: 0,
      ownedVolumes: 0,
      score: 0,
      planned: true,
    },
    null,
  );
  expect([input.planned, input.status, input.bookmark]).toEqual([
    true,
    false,
    null,
  ]);
});

test("a light novel stays one: from the import, or from AniList", () => {
  expect(toMangaInput(entry(), null).lightNovel).toBe(false);
  expect(toMangaInput(entry({ lightNovel: true }), null).lightNovel).toBe(true);
  expect(
    toMangaInput(entry(), { ...listing, lightNovel: true }).lightNovel,
  ).toBe(true);
  // what the import already knows wins
  expect(
    toMangaInput(entry({ lightNovel: false }), { ...listing, lightNovel: true })
      .lightNovel,
  ).toBe(false);
});

test("the manga and the light novel of a series have different keys", () => {
  const [name] = namesOf(entry({ title: "Overlord" }), null);
  expect(shelfKey(name!, true)).not.toBe(shelfKey(name!, false));
  expect(entryIsLightNovel(entry(), { ...listing, lightNovel: true })).toBe(
    true,
  );
});

test("a finished series comes in knowing its last chapter, so caught up counts from the first check", async () => {
  const { isCaughtUp } =
    await import("../../../../client/src/lib/releaseOrder.js");
  // Attack on Titan has finished: AniList's 139 is its last chapter
  const finished = toMangaInput(
    entry({ title: "Shingeki no Kyojin", chapters: 139 }),
    { ...listing, latestChapter: 139 },
  );
  expect(finished.latestChapter).toBe(139);
  expect(isCaughtUp({ id: 1, ...finished })).toBe(true);
  // still coming out: AniList has no count, so the first check finds it
  expect(
    toMangaInput(entry(), { ...listing, latestChapter: null }).latestChapter,
  ).toBeNull();
  expect(toMangaInput(entry(), null).latestChapter).toBeNull();
});

test("a book app's file says what's owned: none owned stays none", () => {
  // MyAnimeList: retail volumes are rarely filled in, so volumes read stand in
  expect(toMangaInput(entry({ readVolumes: 6 }), null).volumesOwned).toBe(6);
  // a book file worked it out itself ("Owned: no" on every read book)
  expect(
    toMangaInput(entry({ readVolumes: 6, ownedFromFile: true }), null)
      .volumesOwned,
  ).toBeNull();
});

test("a book list with nothing about reading: a whole ended series is a complete set, still Reading", () => {
  const ended = { ...listing, totalVolumes: 12 };
  const book = (over: Partial<MalEntry>) =>
    entry({ chapters: 0, readVolumes: 0, ownedFromFile: true, ...over });
  // every volume of an ended series, and the file says nothing about reading:
  // a complete set, but owning isn't reading, so it comes in as Reading (the
  // import's last page asks whether to mark these finished)
  const whole = book({ ownedVolumes: 12, readingUnknown: true });
  expect(ownsWholeSeries(whole, ended)).toBe(true);
  expect(toMangaInput(whole, ended).status).toBe(false);
  // one missing
  expect(
    ownsWholeSeries(
      book({
        ownedVolumes: 12,
        ownedList: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12],
        readingUnknown: true,
      }),
      ended,
    ),
  ).toBe(false);
  // still coming out: AniList gives no total
  expect(ownsWholeSeries(whole, listing)).toBe(false);
  // the file says what they've read: taken at its word
  expect(ownsWholeSeries(book({ ownedVolumes: 12 }), ended)).toBe(false);
  // on a to-read list
  expect(
    ownsWholeSeries(
      book({ ownedVolumes: 12, readingUnknown: true, planned: true }),
      ended,
    ),
  ).toBe(false);
});

test("a book file that says they read to an ended series' last volume: finished", () => {
  const ended = { ...listing, totalVolumes: 27 };
  const book = (over: Partial<MalEntry>) =>
    entry({ chapters: 0, readVolumes: 0, ownedFromFile: true, ...over });
  const all = book({ readVolumes: 27, ownedVolumes: 27 });
  expect(readWholeSeries(all, ended)).toBe(true);
  expect(toMangaInput(all, ended).status).toBe(true);
  expect(toMangaInput(all, ended).readVolume).toBe(27);
  // read from a library: none owned, finished all the same
  expect(toMangaInput(book({ readVolumes: 27 }), ended).status).toBe(true);
  // not to the end
  expect(toMangaInput(book({ readVolumes: 26 }), ended).status).toBe(false);
  // still coming out: AniList gives no total
  expect(toMangaInput(all, listing).status).toBe(false);
  // not found on AniList
  expect(toMangaInput(all, null).status).toBe(false);
  // on a to-read list
  const planned = toMangaInput(book({ readVolumes: 27, planned: true }), ended);
  expect(planned.status).toBe(false);
  expect(planned.planned).toBe(true);
  // a MyAnimeList list keeps its own status
  expect(toMangaInput(entry({ readVolumes: 27 }), ended).status).toBe(false);
  // a backup says finished itself
  expect(
    toMangaInput(book({ readVolumes: 27, restore: true }), ended).status,
  ).toBe(false);
  // past the total (an omnibus's last book reaching further): finished
  expect(toMangaInput(book({ readVolumes: 28 }), ended).status).toBe(true);
  // a whole set owned with nothing said about reading is only asked about,
  // and the two never meet: nothing read there
  const set = book({ ownedVolumes: 27, readingUnknown: true });
  expect(readWholeSeries(set, ended)).toBe(false);
  expect(ownsWholeSeries(set, ended)).toBe(true);
  expect(ownsWholeSeries(all, ended)).toBe(false);
});
