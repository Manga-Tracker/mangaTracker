// What a view of the shelf shows, counts and says (client/src/pages/Home/shelfViews.ts)
import {
  filterShelf,
  isHiddenAs,
  hideOf,
  newestOf,
  cardLineOf,
  newsFor,
  japanVolumeOf,
  opensAList,
  tapOpensList,
  shelfCounts,
  TAB_FROM_URL,
  URL_FROM_TAB,
  type Releases,
} from "../../../../client/src/pages/Home/shelfViews.js";
import {
  COVER_WIDTHS,
  coverChoices,
  forSlowConnection,
} from "../../../../client/src/lib/coverSizes.js";
import { volumesToGet } from "../../../../client/src/lib/releaseMath.js";
import type { Manga, ReleaseStatus } from "../../../../client/src/lib/types.js";

const manga = (id: number, over: Partial<Manga> = {}) =>
  ({
    id,
    name: `Series ${id}`,
    genre: null,
    status: false,
    planned: false,
    rating: null,
    bookmark: 0,
    volumesOwned: null,
    ownedList: [],
    ...over,
  }) as unknown as Manga;

const found = (over: Partial<ReleaseStatus> = {}) =>
  ({
    hasNewVolume: false,
    hasNewChapter: false,
    hasNewJapaneseVolume: false,
    volumeListed: false,
    chapterListed: false,
    japanListed: false,
    outVolumes: [],
    outJapanVolumes: [],
    ...over,
  }) as unknown as ReleaseStatus;

const view = {
  tab: "all",
  releaseKind: "volumes" as const,
  viewingHidden: false,
  query: "",
  sortBy: "",
};

const shelf = [
  manga(1, {
    name: "Berserk",
    genre: "Dark fantasy",
    rating: 5,
    bookmark: 300,
  }),
  manga(2, { name: "Monster", status: true, rating: 4, bookmark: 162 }),
  manga(3, { name: "Akira", planned: true }),
  manga(4, { name: "Vagabond", volumesOwned: 3 }),
];

test("each tab shows its series", () => {
  const ids = (tab: string) =>
    filterShelf(shelf, {}, { ...view, tab }).map((m) => m.id);
  expect(ids("all")).toEqual([1, 2, 3, 4]);
  expect(ids("ongoing")).toEqual([1, 4]);
  expect(ids("finished")).toEqual([2]);
  expect(ids("planned")).toEqual([3]);
  expect(ids("volumes")).toEqual([4]);
});

test("search looks at the title and genre, any case", () => {
  const ids = (query: string) =>
    filterShelf(shelf, {}, { ...view, query }).map((m) => m.id);
  expect(ids("  MONSTER ")).toEqual([2]);
  expect(ids("fantasy")).toEqual([1]);
  expect(ids("nothing like it")).toEqual([]);
});

test("the sorts, and last updated keeps the shelf's own order", () => {
  const names = (sortBy: string) =>
    filterShelf(shelf, {}, { ...view, sortBy }).map((m) => m.name);
  expect(names("")).toEqual(["Berserk", "Monster", "Akira", "Vagabond"]);
  expect(names("name-asc")).toEqual([
    "Akira",
    "Berserk",
    "Monster",
    "Vagabond",
  ]);
  expect(names("rating-dsc").slice(0, 2)).toEqual(["Berserk", "Monster"]);
  expect(names("ch-dsc")[0]).toBe("Berserk");
  // the most volumes owned first
  expect(names("vol-dsc")[0]).toBe("Vagabond");
  // the newest added (highest id) first
  expect(names("added-dsc")[0]).toBe("Vagabond");
});

test("most gaps first puts the run with the most holes on top", () => {
  const withGaps = [
    { ...shelf[0]!, id: 11, name: "Run", volumesOwned: 5, ownedList: [] },
    { ...shelf[0]!, id: 12, name: "Holes", volumesOwned: 9, ownedList: [1, 9] },
    {
      ...shelf[0]!,
      id: 13,
      name: "One gap",
      volumesOwned: 3,
      ownedList: [1, 3],
    },
  ];
  expect(
    filterShelf(withGaps, {}, { ...view, sortBy: "gaps-dsc" }).map(
      (m) => m.name,
    ),
  ).toEqual(["Holes", "One gap", "Run"]);
  // the volumes out after the furthest they own count too: "Run" owns 1 to 5
  // of 22 out, so 17 short, more than "Holes" (7 missing below vol. 9)
  expect(
    filterShelf(
      withGaps,
      { 11: found({ latestVolume: 22 }) },
      { ...view, sortBy: "gaps-dsc" },
    ).map((m) => m.name),
  ).toEqual(["Run", "Holes", "One gap"]);
});

test("New shows what's new on this side, and the hidden list what's hidden", () => {
  const releases: Releases = {
    1: found({ hasNewVolume: true, volumeListed: true }),
    // hidden: listed, but nothing newer since
    2: found({ volumeListed: true }),
    // a chapter, not a volume
    4: found({ hasNewChapter: true, chapterListed: true }),
  };
  const ids = (over: object) =>
    filterShelf(shelf, releases, { ...view, tab: "new", ...over }).map(
      (m) => m.id,
    );
  expect(ids({})).toEqual([1]);
  expect(ids({ releaseKind: "chapters" })).toEqual([4]);
  expect(ids({ viewingHidden: true })).toEqual([2]);
  expect(isHiddenAs(releases[2], "volumes")).toBe(true);
  expect(isHiddenAs(releases[1], "volumes")).toBe(false);
});

test("a series on To read never shows on New, as New's count leaves it out", () => {
  // Akira (3) is on To read
  const releases: Releases = {
    1: found({ hasNewVolume: true, volumeListed: true }),
    3: found({ hasNewVolume: true, volumeListed: true }),
  };
  const ids = filterShelf(shelf, releases, { ...view, tab: "new" }).map(
    (m) => m.id,
  );
  expect(ids).toEqual([1]);
  expect(shelfCounts(shelf, releases).newVolumes).toBe(ids.length);
  // nor on the list of what's hidden
  const hidden: Releases = { 3: found({ volumeListed: true }) };
  expect(
    filterShelf(shelf, hidden, { ...view, tab: "new", viewingHidden: true }),
  ).toEqual([]);
});

test("the counts on the tabs, and nothing new counts for a series not started", () => {
  const releases: Releases = {
    1: found({ hasNewVolume: true, hasNewChapter: true }),
    3: found({ hasNewVolume: true }),
  };
  const counts = shelfCounts(shelf, releases);
  expect(counts).toMatchObject({
    all: 4,
    ongoing: 2,
    finished: 1,
    planned: 1,
    // every volume owned, as the Volumes tab's own heading counts them
    volumes: 3,
    newVolumes: 1,
    newChapters: 1,
    newInJapan: 0,
  });
});

test("Hide hides up to the one the card shows", () => {
  const one = found({
    nextVolume: 5,
    latestVolume: 7,
    nextChapter: 31,
    latestChapter: 34,
  } as Partial<ReleaseStatus>);
  expect(newestOf(one, "volumes")).toBe(5);
  expect(newestOf(one, "chapters")).toBe(31);
});

test("a New card says what's next and where they are, apart", () => {
  const m = manga(1, { volumesOwned: 4, bookmark: 30 });
  const newest = found({
    nextVolume: 5,
    latestVolume: 5,
  } as Partial<ReleaseStatus>);
  expect(newsFor(m, newest, "volumes")).toEqual({
    // the same words whether it's the newest or not: "is out" read as news
    text: "Vol. 5 next",
    behind: undefined,
    yours: "You own up to vol. 4",
  });
  // on the card itself: kept unless the card's list says it
  const news = newsFor(m, newest, "volumes");
  expect(cardLineOf(news, "volumes", false)).toBe("You own up to vol. 4");
  expect(cardLineOf(news, "volumes", true)).toBeNull();
  expect(cardLineOf(newsFor(m, newest, "japan"), "japan", false)).toBe(
    "You own up to vol. 4",
  );
  const behind = found({
    nextVolume: 5,
    latestVolume: 7,
    outVolumes: [{ volume: 5 }, { volume: 6 }, { volume: 7 }],
  } as Partial<ReleaseStatus>);
  // theirs next, and how far behind they are: every volume that's out
  // and isn't theirs (5, 6 and 7)
  expect(newsFor(m, behind, "volumes")).toMatchObject({
    text: "Vol. 5 next",
    behind: "3 volumes to get",
  });
  const chapter = found({
    nextChapter: 31,
    latestChapter: 31,
  } as Partial<ReleaseStatus>);
  expect(newsFor(m, chapter, "chapters")).toEqual({
    text: "Ch. 31 next",
    behind: undefined,
    yours: "Ch. 30",
  });
  // a chapter reader's place stays on the card, list or not
  expect(cardLineOf(newsFor(m, chapter, "chapters"), "chapters", true)).toBe(
    "Ch. 30",
  );
  const chaptersBehind = found({
    nextChapter: 31,
    latestChapter: 34,
  } as Partial<ReleaseStatus>);
  expect(newsFor(m, chaptersBehind, "chapters").behind).toBe(
    "4 chapters to read",
  );
});

test("every tab has a word in the address, and back", () => {
  for (const [tab, word] of Object.entries(URL_FROM_TAB))
    expect(TAB_FROM_URL[word]).toBe(tab);
});

test("every card says where they are, under what's next", () => {
  const m = manga(1, { volumesOwned: 4, bookmark: 30 });
  const next = (over: Partial<ReleaseStatus>) =>
    newsFor(m, found(over), "volumes");
  expect(next({ nextVolume: 5, latestVolume: 5, currentVolume: 4 })).toEqual({
    text: "Vol. 5 next",
    behind: undefined,
    yours: "You own up to vol. 4",
  });
  // and across a gap (they own 4, the next English one is 7)
  expect(next({ nextVolume: 7, latestVolume: 9, currentVolume: 4 }).yours).toBe(
    "You own up to vol. 4",
  );
});

test("a card opens its list: volumes when more than one is out, chapters when one is", () => {
  const out = (...volumes: number[]) =>
    found({
      outVolumes: volumes.map((volume) => ({ volume })),
    } as Partial<ReleaseStatus>);
  // several out past theirs: the list, each row leading to its prices
  expect(opensAList(out(5, 6, 7), "volumes")).toBe(true);
  // caught up, so only the newest is out: straight to its prices
  expect(opensAList(out(5), "volumes")).toBe(false);
  // a chapters card opens its list too: the books holding the next
  // chapter, or word that none does yet
  expect(
    opensAList(found({ nextChapter: 31, latestChapter: 34 }), "chapters"),
  ).toBe(true);
  // caught up on chapters: nothing to open
  expect(
    opensAList(found({ nextChapter: null, latestChapter: 34 }), "chapters"),
  ).toBe(false);
});

test("the badge counts every series the tab lists, so the two always agree", () => {
  const out = (...volumes: number[]) =>
    volumes.map((volume) => ({ volume })) as ReleaseStatus["outVolumes"];
  const list = [manga(1), manga(2), manga(4)];
  const releases: Releases = {
    // caught up but for the newest: news
    1: found({ hasNewVolume: true, outVolumes: out(5) }),
    // three out past theirs: listed, so counted (what's listed is their
    // own setting: every series, or only the ones nearly caught up on)
    2: found({ hasNewVolume: true, outVolumes: out(5, 6, 7) }),
    // one chapter out past theirs: news
    4: found({ hasNewChapter: true, nextChapter: 31, latestChapter: 31 }),
  };
  const counts = shelfCounts(list, releases);
  expect(counts.newVolumes).toBe(2);
  expect(counts.new).toBe(3);
});

test("behind is the newest volume's number less theirs, holes in the catalog or not", async () => {
  // they own vol. 1 of 33, and the catalog has books for only three of them
  const holed = found({
    hasNewVolume: true,
    currentVolume: 1,
    latestVolume: 33,
    nextVolume: 10,
    outVolumes: [
      { volume: 10, isbn13: "9780000000010" },
      { volume: 11, isbn13: "9780000000011" },
      { volume: 33, isbn13: "9780000000033" },
    ],
  } as Partial<ReleaseStatus>);
  // and the card names the one after theirs, never the catalog's next book:
  // vol. 10 isn't next for someone who owns vol. 1, vol. 2 is (volumes come
  // out in order, and vol. 33 is out)
  expect(newsFor(manga(1), holed, "volumes")).toMatchObject({
    text: "Vol. 2 next",
    behind: "32 volumes to get",
  });
  const { knowsNextVolume, nextVolumeName, nextVolumeNumber } =
    await import("../../../../client/src/lib/releaseMath.js");
  // the stamp (newTabLinks stampFor) says it too
  expect(nextVolumeNumber(holed)).toBe(2);
  expect(nextVolumeName(holed)).toBe("Vol. 2");
  // and the catalog's book (vol. 10) isn't linked as theirs (buyLinkFor)
  expect(knowsNextVolume(holed)).toBe(false);
  // unless the catalog's next book is the newest volume: a new release
  const newRelease = found({
    currentVolume: 30,
    latestVolume: 33,
    nextVolume: 33,
  } as Partial<ReleaseStatus>);
  expect(newsFor(manga(1), newRelease, "volumes").text).toBe("Vol. 33 next");
  // the list a card opens has a row for every one of them, with its book
  // where there is one
  const list = volumesToGet(holed);
  expect(list).toHaveLength(32);
  expect(list[0]).toEqual({ volume: 2 });
  expect(list.find((v) => v.volume === 10)?.isbn13).toBe("9780000000010");
});

test("a cover is offered at every width the server makes", () => {
  // a volume's own cover, from our route
  expect(coverChoices("/api/prices/cover/9781974754939")).toEqual(
    COVER_WIDTHS.map((width) => ({
      url: `/api/prices/cover/9781974754939?w=${width}`,
      width,
    })),
  );
  // a series' cover on AniList goes through our series-cover route
  const anilist =
    "https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/bx1.jpg";
  expect(coverChoices(anilist)[0]).toEqual({
    url: `/api/prices/cover/series?u=${encodeURIComponent(anilist)}&w=120`,
    width: 120,
  });
  expect(coverChoices(anilist)).toHaveLength(COVER_WIDTHS.length);
  // anywhere else: as it is
  expect(coverChoices("https://example.com/a.jpg")).toEqual([
    { url: "https://example.com/a.jpg", width: 0 },
  ]);
  // a slow connection is offered only the two narrowest
  expect(forSlowConnection(coverChoices(anilist)).map((c) => c.width)).toEqual([
    120, 220,
  ]);
  expect(
    forSlowConnection(coverChoices("https://example.com/a.jpg")),
  ).toHaveLength(1);
});

test("the shelf search allows a slip of the finger, never for a few letters", () => {
  const books = [
    { ...shelf[0]!, id: 21, name: "Chainsaw Man" },
    { ...shelf[0]!, id: 22, name: "Vinland Saga" },
  ];
  const search = (query: string) =>
    filterShelf(books, {}, { ...view, query }).map((m) => m.name);
  expect(search("chainsw")).toEqual(["Chainsaw Man"]);
  expect(search("vinland sga")).toEqual(["Vinland Saga"]);
  // found as typed: no guessing
  expect(search("saga")).toEqual(["Vinland Saga"]);
  // too few letters to guess from
  expect(search("chx")).toEqual([]);
});

test("a New card names the book a next volume is sold in", () => {
  const m = manga(1, { volumesOwned: 14, bookmark: null });
  const inBook = found({
    nextVolume: 15,
    latestVolume: 16,
    nextVolumeInBook: { book: 8, from: 15, to: 16 },
  } as Partial<ReleaseStatus>);
  expect(newsFor(m, inBook, "volumes").text).toBe("Book 8 next");
});

test("New counts the gaps behind their furthest in what's left to get", async () => {
  const { behindOf, volumesToGet } =
    await import("../../../../client/src/lib/releaseMath.js");
  const chainsaw = found({
    nextVolume: 18,
    latestVolume: 22,
    currentVolume: 17,
    outVolumes: [18, 19, 20, 21, 22].map((volume) => ({ volume })),
    gapVolumes: [{ volume: 12 }],
  } as Partial<ReleaseStatus>);
  expect(behindOf(chainsaw, "volumes")).toBe(6);
  expect(volumesToGet(chainsaw).map((v) => v.volume)).toEqual([
    12, 18, 19, 20, 21, 22,
  ]);
  // a saved answer from before gaps were sent counts as it did
  expect(
    behindOf(
      found({ latestVolume: 22, currentVolume: 17 } as Partial<ReleaseStatus>),
      "volumes",
    ),
  ).toBe(5);
});

test("a cover card says what they own when they have no place", async () => {
  const { coverLine } =
    await import("../../../../client/src/components/mangaCard/cardText.js");
  const manga = { status: false, planned: false } as Manga;
  expect(coverLine(manga, null, "own vols. 1–10")).toBe("own vols. 1–10");
  expect(coverLine(manga, null, null)).toBe("not started");
  expect(coverLine(manga, "ch. 38", "own vols. 1–10")).toBe("ch. 38");
});

test("Next for you names the first gap only for a reader who chose that", async () => {
  const { nextVolumeName, withGapFirst, behindOf } =
    await import("../../../../client/src/lib/releaseMath.js");
  // Detective Conan: owns 1–59 and 70–92 of 98
  const gaps = Array.from({ length: 10 }, (_, i) => ({
    volume: 60 + i,
    isbn13: `97800000${60 + i}`,
    title: `Case Closed, Vol. ${60 + i}`,
  }));
  const conan = {
    currentVolume: 92,
    latestVolume: 98,
    nextVolume: 93,
    gapVolumes: gaps,
    outVolumes: [],
  } as unknown as ReleaseStatus;
  expect(nextVolumeName(withGapFirst(conan, "after"))).toBe("Vol. 93");
  const gapFirst = withGapFirst(conan, "gap");
  expect(nextVolumeName(gapFirst)).toBe("Vol. 60");
  expect(gapFirst?.nextVolumeBook?.isbn13).toBe("9780000060");
  // the count is the same either way: 6 past theirs and 10 gaps
  expect(behindOf(gapFirst, "volumes")).toBe(behindOf(conan, "volumes"));
  // One Piece, caught up with gaps: its first gap when chosen
  const onePiece = {
    ...conan,
    currentVolume: 113,
    latestVolume: 113,
    nextVolume: null,
    gapVolumes: [{ volume: 37 }, { volume: 58 }],
  } as unknown as ReleaseStatus;
  expect(nextVolumeName(withGapFirst(onePiece, "gap"))).toBe("Vol. 37");
  // no gaps: nothing changes
  const run = { ...conan, gapVolumes: [] } as unknown as ReleaseStatus;
  expect(withGapFirst(run, "gap")).toBe(run);
});

test("a reader far behind on Chapters is told where they are", async () => {
  const { farBehindTitle, standing } =
    await import("../../../../client/src/pages/Home/farBehind.js");
  const chainsaw = { name: "Chainsaw Man", on: 38, latest: 232 };
  expect(farBehindTitle([chainsaw])).toBe("You're on ch. 38 of 232.");
  expect(
    farBehindTitle([chainsaw, { name: "One Piece", on: 100, latest: 1130 }]),
  ).toBe("You're further back on 2 series.");
  expect(standing({ name: "One Piece", on: 100, latest: 1130 })).toBe(
    "ch. 100 of 1,130",
  );
  // the newest not known: just their chapter
  expect(standing({ name: "X", on: 12, latest: null })).toBe("ch. 12");
});

// what Hide on a New card saves (pages/Home/shelfViews.ts hideOf)
test("Hide on an edition's book hides that book alone; any other card, up to it", () => {
  const seen = {
    seenVolume: 4,
    hiddenVolumes: [20],
    hiddenBooks: ["vizbig:2"],
  };
  const book = {
    nextVolume: 5,
    editionBooks: { lastVolume: 9, bookKey: "vizbig:3", single: null },
  } as unknown as ReleaseStatus;
  // the book joins the books hidden one at a time; how far they've seen
  // stays as it was
  expect(hideOf(seen as never, book, "volumes")).toEqual({
    number: 4,
    hiddenBooks: ["vizbig:2", "vizbig:3"],
  });
  // past an edition's end, a single volume: that volume on its own
  const pastSingle = {
    nextVolume: 37,
    editionBooks: { lastVolume: 37, bookKey: null, single: 37 },
  } as unknown as ReleaseStatus;
  expect(hideOf(seen as never, pastSingle, "volumes")).toEqual({
    number: 4,
    hiddenVolumes: [20, 37],
  });
  // a single volume's card: seen up to it
  const single = { nextVolume: 5 } as unknown as ReleaseStatus;
  expect(hideOf(seen as never, single, "volumes")).toEqual({ number: 5 });
  // nothing next: nothing to hide
  expect(hideOf(seen as never, {} as ReleaseStatus, "volumes")).toBeNull();
});

// by the name's key (lib/searchText.ts nameHas): accents, apostrophes and
// punctuation don't stop a match, and what a plain look found still is
test("the shelf search finds a name whatever its marks", () => {
  const books = [
    { ...shelf[0]!, id: 31, name: "JoJo's Bizarre Adventure" },
    { ...shelf[0]!, id: 32, name: "Pokémon Adventures" },
    { ...shelf[0]!, id: 33, name: "I’m in Love with the Villainess" },
    { ...shelf[0]!, id: 34, name: "The Rose of Versailles" },
    { ...shelf[0]!, id: 35, name: "SPY x FAMILY" },
  ];
  const search = (query: string) =>
    filterShelf(books, {}, { ...view, query }).map((m) => m.id);
  expect(search("jojos")).toEqual([31]);
  expect(search("pokemon")).toEqual([32]);
  expect(search("i'm in love")).toEqual([33]);
  expect(search("spy×family")).toEqual([35]);
  expect(search("rose of")).toEqual([34]);
  expect(search("the rose")).toEqual([34]);
});

// an In Japan card opens its volumes there, each with its stores; its
// stamp is the first past theirs
test("an In Japan card opens its list, its stamp the first past theirs", () => {
  expect(opensAList(found({ outJapanVolumes: [30, 31] }), "japan")).toBe(true);
  expect(japanVolumeOf(found({ outJapanVolumes: [30, 31] }))).toBe(30);
  expect(
    japanVolumeOf(found({ outJapanVolumes: [], latestJapaneseVolume: 28 })),
  ).toBe(28);
  expect(
    opensAList(
      found({ outJapanVolumes: [], latestJapaneseVolume: null }),
      "japan",
    ),
  ).toBe(false);
});

// on the hidden list a card goes to its prices, not a list; an In Japan
// card has no price page, so it opens its stores there too
test("a tap on the hidden list: prices, but In Japan's list", () => {
  const several = found({
    nextVolume: 5,
    latestVolume: 7,
    outVolumes: [{ volume: 5 }, { volume: 6 }, { volume: 7 }],
  } as Partial<ReleaseStatus>);
  expect(tapOpensList(several, "volumes", false)).toBe(true);
  expect(tapOpensList(several, "volumes", true)).toBe(false);
  const japan = found({ outJapanVolumes: [30, 31] });
  expect(tapOpensList(japan, "japan", false)).toBe(true);
  expect(tapOpensList(japan, "japan", true)).toBe(true);
});
