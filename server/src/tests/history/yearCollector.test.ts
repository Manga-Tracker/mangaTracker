// The collector's side of a year (src/history/yearCollector.ts): what joined
// the shelf, the biggest haul, the busiest month, the milestone, the big
// books and the full sets. Imports never count
import {
  biggestHaul,
  busiestMonthOf,
  editionsOf,
  fullSetsOf,
  joinedOf,
  milestoneOf,
  namesOf,
  shortSeries,
} from "../../history/yearCollector.js";
import type { YearEvent } from "../../history/yearRules.js";

const at = (iso: string) => new Date(`${iso}T12:00:00Z`);
const ev = (
  series: string,
  kind: string,
  amount: number,
  iso: string,
  volume: number | null = null,
): YearEvent => ({ series, kind, amount, at: at(iso), volume });
const noCover = () => ({ image: null, isbn13: null });

test("what joined: ticked volumes and series added by hand, never imports", () => {
  const joined = joinedOf([
    ev("Berserk", "owned", 1, "2026-03-02", 9),
    ev("Berserk", "owned", -1, "2026-03-03", 9),
    ev("Vagabond", "added", 4, "2026-03-01"),
    ev("Akira", "imported", 6, "2026-01-05"),
    ev("Vagabond", "chapters", 30, "2026-03-04"),
    // one of the four Vagabond came with, taken off
    ev("Vagabond", "owned", -1, "2026-03-05", 4),
  ]);
  // Berserk 9 was ticked and taken off again: it didn't join
  expect(joined.map((j) => [j.series, j.volume, j.amount])).toEqual([
    ["Vagabond", null, 3],
  ]);
});

test("a big book joins as one book, with its own cover", () => {
  const deluxe1 = {
    key: "1:1",
    label: "Deluxe",
    number: 1,
    isbn13: "9781506711980",
  };
  const bookOf = (
    mangaId: number | null | undefined,
    volume: number | null | undefined,
  ) =>
    mangaId === 1 && volume !== null && volume !== undefined && volume <= 3
      ? deluxe1
      : null;
  const tick = (volume: number) => ({
    ...ev("Berserk", "owned", 1, "2026-05-01", volume),
    mangaId: 1,
  });
  const joined = joinedOf([tick(1), tick(2), tick(3), tick(4)], bookOf);
  // Deluxe 1 (vols. 1 to 3) and vol. 4: two books
  expect(joined.map((j) => [j.volume, j.book?.label ?? null])).toEqual([
    [null, "Deluxe"],
    [4, null],
  ]);
  const haul = biggestHaul(
    joinedOf([tick(1), tick(2), tick(3), tick(4), tick(5)], bookOf),
    noCover,
  );
  expect(haul?.count).toBe(3);
  expect(haul?.books[0]).toMatchObject({
    edition: { label: "Deluxe", number: 1 },
    image: "/api/prices/cover/9781506711980",
  });
  // all three of its volumes taken off: the book didn't join
  const off = (volume: number) => ({
    ...ev("Berserk", "owned", -1, "2026-05-02", volume),
    mangaId: 1,
  });
  expect(
    joinedOf([tick(1), tick(2), tick(3), off(1), off(2), off(3)], bookOf),
  ).toEqual([]);
});

test("a book the series is only sold as shows once, saying what it holds", () => {
  // Vinland Saga's hardcover Book 1 holds vols. 1 and 2 (one ISBN)
  const book1 = {
    key: "7:isbn",
    label: "",
    number: null,
    isbn13: "9781612624204",
    volumes: [1, 2],
  };
  const bookOf = (
    mangaId: number | null | undefined,
    volume: number | null | undefined,
  ) => (mangaId === 7 && (volume === 1 || volume === 2) ? book1 : null);
  const tick = (volume: number) => ({
    ...ev("Vinland Saga", "owned", 1, "2026-05-01", volume),
    mangaId: 7,
  });
  const haul = biggestHaul(
    joinedOf([tick(1), tick(2), tick(3), tick(4)], bookOf),
    noCover,
  );
  expect(haul?.count).toBe(3);
  expect(haul?.books[0]).toMatchObject({ holds: { from: 1, to: 2 } });
  expect(haul?.books[0]!.edition).toBeUndefined();
});

test("the biggest haul and the busiest month, only from 3 volumes", () => {
  const joined = joinedOf([
    ev("Berserk", "owned", 1, "2026-11-21", 9),
    ev("Berserk", "owned", 1, "2026-11-21", 10),
    ev("Vagabond", "added", 3, "2026-11-21"),
    ev("Pluto", "owned", 1, "2026-03-02", 1),
  ]);
  const haul = biggestHaul(joined, (series, volume) => ({
    image: `${series}-${volume}.jpg`,
    isbn13: null,
  }));
  expect(haul).toMatchObject({ when: "2026-11-21", count: 5 });
  expect(haul?.books[0]).toEqual({
    series: "Berserk",
    volume: 9,
    amount: 1,
    image: "Berserk-9.jpg",
    isbn13: null,
  });
  expect(busiestMonthOf(joined, noCover)).toMatchObject({ when: 11, count: 5 });
  // two volumes in a day isn't a haul
  expect(
    biggestHaul(
      joinedOf([
        ev("A", "owned", 1, "2026-01-01", 1),
        ev("A", "owned", 1, "2026-01-01", 2),
      ]),
      noCover,
    ),
  ).toBeNull();
});

test("the milestone: the biggest round number passed, never by an import", () => {
  // 260 on the shelf now; 10 joined this year, 200 imported in January
  const since = [
    ev("Old", "imported", 200, "2026-01-02"),
    ...Array.from({ length: 10 }, (_, i) =>
      ev(
        "Berserk",
        "owned",
        1,
        `2026-03-${String(i + 10).padStart(2, "0")}`,
        i + 1,
      ),
    ),
  ];
  // the year began at 50; the import took it to 250 (no milestone); the
  // ticks after that passed nothing more till 260
  expect(milestoneOf(2026, 260, since, noCover)).toBeNull();
  // 245 at the import's end: the 5th tick after it is the 250th volume
  const passed = milestoneOf(2026, 255, since, noCover);
  expect(passed).toMatchObject({
    number: 250,
    series: "Berserk",
    volume: 5,
    day: "2026-03-14",
  });
});

test("big books join with their volumes; one line's books stack", () => {
  const book = (number: number, volumes: number[]) => ({
    mangaId: 1,
    series: "Berserk",
    label: "Deluxe",
    number,
    volumes,
    isbn13: `97800000000${number}`,
  });
  const ticked = [1, 2, 3, 4, 5, 6].map((volume) => ({
    mangaId: 1,
    volume,
    at: at("2026-05-01"),
  }));
  const stacks = editionsOf(
    2026,
    [book(2, [4, 5, 6]), book(1, [1, 2, 3]), book(3, [7, 8, 9])],
    ticked,
  );
  // Deluxe 3's volumes weren't ticked this year: not this year's
  expect(stacks).toEqual([
    {
      series: "Berserk",
      label: "Deluxe",
      from: 1,
      to: 2,
      books: 2,
      firstVolume: 1,
      lastVolume: 6,
      inside: 6,
      isbn13: "978000000001",
      box: false,
      covers: [
        "/api/prices/cover/978000000001",
        "/api/prices/cover/978000000002",
      ],
    },
  ]);
});

test("a box set joins the year it was recorded, though its volumes were had", () => {
  const set = (mangaId: number, addedAt: Date | null) => ({
    mangaId,
    series: `S${mangaId}`,
    label: "Box set",
    number: null,
    volumes: [1, 2, 3, 4, 5, 6],
    isbn13: null,
    box: true,
    addedAt,
  });
  // none of their volumes ticked this year
  const stacks = editionsOf(
    2026,
    [
      set(1, at("2026-05-01")),
      // recorded in another year, or before the day was kept: not this year's
      set(2, at("2025-05-01")),
      set(3, null),
    ],
    [],
  );
  expect(stacks).toEqual([
    {
      series: "S1",
      label: "Box set",
      from: null,
      to: null,
      books: 1,
      firstVolume: 1,
      lastVolume: 6,
      inside: 6,
      isbn13: null,
      box: true,
      covers: [null],
    },
  ]);
  // a big book's day recorded changes nothing: it joins with its volumes
  const deluxe = { ...set(4, at("2026-05-01")), label: "Deluxe", box: false };
  expect(editionsOf(2026, [deluxe], [])).toEqual([]);
});

test("a box set sends its own photo, shown as the box when it loads", () => {
  const [stack] = editionsOf(
    2026,
    [
      {
        mangaId: 1,
        series: "Demon Slayer",
        label: "Box set",
        number: null,
        volumes: [1, 2, 3],
        isbn13: "9781974725953",
        box: true,
        addedAt: at("2026-05-01"),
      },
    ],
    [],
  );
  expect(stack?.covers).toEqual(["/api/prices/cover/9781974725953"]);
});

test("the collector's editions lead the display case, VIZBIG after", () => {
  const book = (mangaId: number, label: string, volumes: number[]) => ({
    mangaId,
    series: `S${mangaId}`,
    label,
    number: 1,
    volumes,
    isbn13: null,
  });
  const ticked = [1, 2, 3, 4, 5, 6].flatMap((volume) =>
    [1, 2, 3].map((mangaId) => ({ mangaId, volume, at: at("2026-05-01") })),
  );
  const order = editionsOf(
    2026,
    [
      book(1, "3-in-1", [1, 2, 3]),
      book(2, "VIZBIG", [1, 2, 3, 4, 5, 6]),
      book(3, "Deluxe", [1, 2]),
    ],
    ticked,
  ).map((s) => s.label);
  expect(order).toEqual(["Deluxe", "VIZBIG", "3-in-1"]);
});

test("full sets: every volume out, complete only once the series has ended", () => {
  const joined = joinedOf([
    ev("Pluto", "owned", 1, "2026-02-01", 8),
    ev("Dandadan", "owned", 1, "2026-02-01", 17),
  ]);
  const sets = fullSetsOf(
    [
      { name: "Pluto", image: null, ownsAll: true, out: 8, lastVolume: 8 },
      {
        name: "Dandadan",
        image: null,
        ownsAll: true,
        out: 17,
        lastVolume: null,
      },
      // nothing joined this year: not this year's
      { name: "Akira", image: null, ownsAll: true, out: 6, lastVolume: 6 },
      {
        name: "Berserk",
        image: null,
        ownsAll: false,
        out: 42,
        lastVolume: null,
      },
    ],
    joined,
  );
  expect(sets.map((s) => [s.series, s.ongoing])).toEqual([
    ["Pluto", false],
    ["Dandadan", true],
  ]);
});

test("long names: the subtitle off, then 'and N more'", () => {
  expect(shortSeries("Kaguya-sama: Love is War")).toBe("Kaguya-sama");
  expect(namesOf(["Frieren", "Blue Period"])).toBe("Frieren and Blue Period");
  expect(namesOf(["A", "B", "C"])).toBe("A, B and C");
  expect(
    namesOf([
      "That Time I Got Reincarnated as a Slime",
      "Mushoku Tensei: Jobless Reincarnation",
      "The Apothecary Diaries",
    ]),
  ).toBe("That Time I Got Reincarnated as a Slime and 2 more");
});

test("a shared year: no deleted series, and reading left out when private", async () => {
  const { keptEvents } = await import("../../history/yearOf.js");
  const e = (kind: string, mangaId: number | null) => ({ kind, mangaId });
  const since = [
    e("owned", 1),
    e("owned", null),
    e("chapters", 1),
    e("chapters", null),
    e("finished", 1),
  ];
  // their own page: a deleted series' reading still counts, its books don't
  expect(keptEvents(since).map((x) => `${x.kind}:${x.mangaId}`)).toEqual([
    "owned:1",
    "chapters:1",
    "chapters:null",
    "finished:1",
  ]);
  // shared, reading shared: no deleted series at all
  expect(keptEvents(since, { reading: true })).toHaveLength(3);
  // shared, reading private: no reading at all, so no title can say it
  expect(keptEvents(since, { reading: false }).map((x) => x.kind)).toEqual([
    "owned",
  ]);
});

test("a series renamed since: its events carry the name it has now", async () => {
  const { currentNames } = await import("../../history/yearOf.js");
  const events = [
    { series: "Berserk", mangaId: 7 },
    { series: "Berserk Deluxe", mangaId: 7 },
    { series: "Gone", mangaId: null },
  ];
  expect(
    currentNames(events, [{ id: 7, name: "Berserk Deluxe" }]).map(
      (e) => e.series,
    ),
  ).toEqual(["Berserk Deluxe", "Berserk Deluxe", "Gone"]);
});

test("what left the shelf later leaves the year it joined", async () => {
  const { stillHere } = await import("../../history/yearCollector.js");
  const joined = joinedOf([
    ev("A", "owned", 1, "2026-12-01", 1),
    ev("A", "owned", 1, "2026-12-01", 2),
    ev("B", "added", 5, "2026-12-02"),
    ev("C", "added", 2, "2026-12-03"),
  ]);
  const now = new Map([
    ["A", new Set([2])],
    ["B", new Set([1, 2])],
  ]);
  expect(
    stillHere(joined, (s) => now.get(s) ?? new Set()).map((j) => [
      j.series,
      j.volume,
      j.amount,
    ]),
  ).toEqual([
    ["A", 2, 1],
    ["B", null, 2],
  ]);
});
