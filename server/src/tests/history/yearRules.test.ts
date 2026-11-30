// A reader's year in manga, added up (src/history/yearRules.ts)
import {
  titleOf,
  yearInManga,
  type YearEvent,
} from "../../history/yearRules.js";

const on = (iso: string) => new Date(`${iso}T12:00:00Z`);
const ev = (
  series: string,
  kind: string,
  amount: number,
  iso: string,
): YearEvent => ({ series, kind, amount, at: on(iso) });

const shelf = [
  { name: "Berserk", genre: "Action", owned: 41, rating: 5, image: "b.jpg" },
  { name: "Blue Box", genre: "Romance", owned: 3, rating: 4, image: null },
  { name: "Vagabond", genre: "Action", owned: 37, rating: 5, image: "v.jpg" },
];

test("a year adds up from its history, books and reviews", () => {
  const events = [
    ev("Berserk", "imported", 41, "2026-03-01"),
    ev("Blue Box", "added", 2, "2026-04-02"),
    ev("Blue Box", "owned", 1, "2026-04-20"),
    ev("Blue Box", "chapters", 30, "2026-05-01"),
    // a slip put right
    ev("Blue Box", "chapters", 50, "2026-05-02"),
    ev("Blue Box", "chapters", -50, "2026-05-02"),
    ev("Vagabond", "volumes", 3, "2026-05-10"),
    ev("Vagabond", "finished", 1, "2026-05-11"),
    // last year: not this one
    ev("Vagabond", "chapters", 99, "2025-12-31"),
  ];
  const year = yearInManga(
    2026,
    events,
    [
      { paidCents: 1299, boughtOn: on("2026-04-20") },
      { paidCents: null, boughtOn: on("2026-06-01") },
      { paidCents: 999, boughtOn: on("2025-06-01") },
    ],
    [on("2026-05-03"), on("2025-01-01")],
    shelf,
  );
  expect(year).toEqual({
    year: 2026,
    // 30 chapters in one day is a binge
    title: {
      name: "The Binge Reader",
      line: "This year, Blue Box and Vagabond owe you some sleep.",
      art: [
        { name: "Blue Box", image: null },
        { name: "Vagabond", image: "v.jpg" },
      ],
    },
    biggestDay: { day: "2026-05-01", chapters: 30, series: "Blue Box" },
    longestStreak: 2,
    firstVolume: { series: "Blue Box", volume: 0, day: "2026-04-20" },
    lastFinished: { series: "Vagabond", day: "2026-05-11" },
    since: "2026-03-01",
    // the import isn't counted: 2 with Blue Box, and 1 ticked
    volumesAdded: 3,
    seriesAdded: 1,
    chaptersRead: 30,
    volumesRead: 3,
    seriesFinished: 1,
    booksBought: 2,
    spentCents: 1299,
    reviews: 1,
    topSeries: [
      { name: "Blue Box", chapters: 30, volumes: 0, image: null },
      { name: "Vagabond", chapters: 0, volumes: 3, image: "v.jpg" },
    ],
    busiestMonth: 5,
    shelf: {
      series: 3,
      volumes: 81,
      novelVolumes: 0,
      topGenre: "Action",
      fiveStars: [
        { name: "Berserk", image: "b.jpg" },
        { name: "Vagabond", image: "v.jpg" },
      ],
      biggest: [
        { name: "Berserk", image: "b.jpg" },
        { name: "Vagabond", image: "v.jpg" },
        { name: "Blue Box", image: null },
      ],
    },
    collector: {
      haul: null,
      busiestMonth: null,
      milestone: null,
      editions: [],
      fullSets: [],
      joinedSeries: [],
      newSeries: [],
      joined: null,
      firstVolume: null,
    },
  });
});

test("a year with nothing in it says so, and never goes below 0", () => {
  const year = yearInManga(
    2026,
    [ev("Blue Box", "chapters", -5, "2026-02-01")],
    [],
    [],
    [],
  );
  expect(year).toMatchObject({
    chaptersRead: 0,
    topSeries: [],
    shelf: { series: 0, volumes: 0, topGenre: null, fiveStars: [] },
  });
  expect(yearInManga(2026, [], [], [], []).busiestMonth).toBeNull();
  expect(yearInManga(2026, [], [], [], []).since).toBeNull();
});

test("the highlights: biggest day, longest run, first volume", () => {
  const year = yearInManga(
    2026,
    [
      { ...ev("A", "chapters", 5, "2026-03-01") },
      { ...ev("A", "chapters", 7, "2026-03-02") },
      { ...ev("B", "chapters", 20, "2026-03-03") },
      { ...ev("A", "chapters", 4, "2026-03-03") },
      { ...ev("A", "volumes", 1, "2026-03-10") },
      { ...ev("A", "owned", 1, "2026-02-02"), volume: 7 },
    ],
    [],
    [],
    [],
  );
  expect(year.biggestDay).toEqual({
    day: "2026-03-03",
    chapters: 24,
    series: "B",
  });
  expect(year.longestStreak).toBe(3);
  expect(year.firstVolume).toEqual({
    series: "A",
    volume: 7,
    day: "2026-02-02",
  });
  expect(year.lastFinished).toBeNull();
});

test("the shelf counts only series with a volume owned", () => {
  const year = yearInManga(
    2026,
    [],
    [],
    [],
    [
      ...shelf,
      // only on their to-buy list
      {
        name: "Dandadan",
        genre: "Action",
        owned: 0,
        rating: null,
        image: null,
      },
      {
        name: "Overlord",
        genre: "Fantasy",
        owned: 16,
        rating: null,
        image: null,
        lightNovel: true,
      },
    ],
  );
  expect(year.shelf).toMatchObject({
    series: 4,
    volumes: 97,
    novelVolumes: 16,
  });
  expect(year.shelf.biggest.map((s) => s.name)).not.toContain("Dandadan");
});

const empty = yearInManga(2026, [], [], [], []);
const withCollector = (c: Partial<typeof empty.collector>) => ({
  ...empty,
  collector: { ...empty.collector, ...c },
});
const joined = (name: string, volumes: number) => ({ name, volumes });

test("the title: the first that fits, naming their own series", () => {
  const deluxe = (series: string, books: number) => ({
    series,
    label: "Deluxe",
    from: 1,
    to: books,
    books,
    firstVolume: 1,
    lastVolume: books * 3,
    inside: books * 3,
    isbn13: null,
    box: false,
    covers: [],
  });
  expect(
    titleOf(
      withCollector({
        editions: [deluxe("Berserk", 2), deluxe("Vagabond", 1)],
      }),
    ),
  ).toEqual({
    name: "The Deluxe Hunter",
    line: "This year, Berserk and Vagabond came home in the big books.",
    art: [
      { name: "Berserk", image: null },
      { name: "Vagabond", image: null },
    ],
  });
  const vizbig = (series: string, books: number) => ({
    ...deluxe(series, books),
    label: "VIZBIG",
  });
  expect(
    titleOf(withCollector({ editions: [vizbig("Vagabond", 6)] })),
  ).toMatchObject({
    name: "The Omnibus Hunter",
    line: "This year, Vagabond came home 3 volumes at a time.",
  });
  // Definitive and more VIZBIG of one series: the omnibus hunter's card
  // wears the VIZBIG's cover, never the Definitive's (the user's Vagabond)
  expect(
    titleOf(
      withCollector({
        editions: [
          { ...deluxe("Vagabond", 1), covers: ["/api/prices/cover/def1"] },
          { ...vizbig("Vagabond", 3), covers: ["/api/prices/cover/viz1"] },
        ],
      }),
      [{ name: "Vagabond", image: "/api/prices/cover/def1" } as never],
    ).art,
  ).toEqual([{ name: "Vagabond", image: "/api/prices/cover/viz1" }]);
  // four Definitive and four VIZBIG: half collector's editions, a deluxe hunter
  expect(
    titleOf(
      withCollector({
        editions: [deluxe("Vagabond", 4), vizbig("Vagabond", 4)],
      }),
    ).name,
  ).toBe("The Deluxe Hunter");
  // box sets are single volumes in a box: three of them earn no edition
  // hunter's title (they're still drawn among the heavyweights)
  const box = (series: string) => ({
    ...deluxe(series, 1),
    label: "Box set",
    box: true,
  });
  expect(
    titleOf(
      withCollector({
        editions: [box("Naruto"), box("Demon Slayer"), box("Bleach")],
      }),
    ).name,
  ).not.toMatch(/Hunter/);
  const set = (series: string) => ({
    series,
    image: null,
    volumes: 8,
    ongoing: false,
  });
  expect(
    titleOf(withCollector({ fullSets: [set("Pluto"), set("Yotsuba&!")] })).name,
  ).toBe("The Completionist");
  expect(titleOf({ ...empty, chaptersRead: 320 }).name).toBe(
    "The Binge Reader",
  );
  const novels = [
    {
      name: "Overlord",
      genre: "Fantasy",
      owned: 16,
      rating: null,
      image: null,
      lightNovel: true,
    },
  ];
  expect(
    titleOf(withCollector({ joinedSeries: [joined("Overlord", 6)] }), novels)
      .line,
  ).toBe("This year, Overlord had more words than pictures.");
  expect(
    titleOf(
      withCollector({
        haul: {
          when: "2026-11-21",
          count: 12,
          books: [
            {
              series: "Berserk",
              volume: 9,
              amount: 1,
              image: null,
              isbn13: null,
            },
            {
              series: "Vagabond",
              volume: null,
              amount: 11,
              image: null,
              isbn13: null,
            },
          ],
        },
      }),
    ).line,
  ).toBe("Nov 21: Berserk and Vagabond, all at once.");
  expect(
    titleOf({
      ...empty,
      chaptersRead: 100,
      topSeries: [{ name: "Blue Box", chapters: 60, volumes: 0, image: null }],
    }).line,
  ).toBe("One series had your heart this year: Blue Box.");
  expect(
    titleOf(
      withCollector({
        newSeries: ["A", "B", "C", "D", "E", "F", "G", "H"],
      }),
    ).name,
  ).toBe("The Explorer");
  const action = ["Berserk", "Vagabond", "Dorohedoro"].map((name) => ({
    name,
    genre: "Action",
    owned: 10,
    rating: null,
    image: null,
  }));
  expect(
    titleOf(
      withCollector({
        joinedSeries: [
          joined("Berserk", 6),
          joined("Vagabond", 4),
          joined("Dorohedoro", 4),
        ],
      }),
      action,
    ).name,
  ).toBe("The Action Devotee");
  expect(
    titleOf({
      ...withCollector({
        joinedSeries: [
          joined("Berserk", 12),
          joined("Vagabond", 10),
          joined("Dorohedoro", 10),
        ],
      }),
      volumesAdded: 32,
    }).name,
  ).toBe("The Shelf Builder");
  expect(
    titleOf({
      ...withCollector({
        joinedSeries: [joined("Frieren", 1), joined("Blue Period", 1)],
      }),
      volumesAdded: 2,
    }).line,
  ).toBe("Frieren and Blue Period. Every pick a keeper this year.");
  expect(titleOf(empty).name).toBe("The Curator");
});

test("the curator with nothing this year wears their biggest series", () => {
  const shelf = [
    { name: "Small", image: "s.jpg", owned: 2 },
    { name: "Big", image: "b.jpg", owned: 40 },
    { name: "Wish", image: "w.jpg", owned: 0 },
  ] as never[];
  const title = titleOf(withCollector({}), shelf);
  expect(title.name).toBe("The Curator");
  expect(title.art).toEqual([
    { name: "Big", image: "b.jpg" },
    { name: "Small", image: "s.jpg" },
  ]);
});
