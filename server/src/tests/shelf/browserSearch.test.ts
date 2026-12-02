// Searching from the reader's browser or phone (client lib/anilist.ts):
// AniList first, as always; MangaBaka when AniList can't be asked or has
// nothing. MangaBaka's matches get their covers from what our server saved,
// then AniList, never MangaBaka's own. No site is called: fetch is replaced
import { jest } from "@jest/globals";
import {
  findManga,
  listCovers,
  searchCovers,
  searchSeries,
  seriesNames,
  setSavedCovers,
  aniListGapMs,
  forgetAniListWaits,
} from "../../../../client/src/lib/anilist.js";
import {
  forgetMangaBakaPause,
  type BakaHit,
} from "../../../../client/src/lib/mangabaka.js";

const AL = (id: number) =>
  `https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx${id}.jpg`;

const hit = (
  id: number,
  english: string,
  more: Partial<BakaHit> & { anilist?: number | null; mal?: number } = {},
): BakaHit => ({
  id,
  type: "manga",
  state: "active",
  titles: [
    { language: "en", traits: ["official"], title: english },
    { language: "ja-Latn", traits: ["native"], title: `${english} romaji` },
  ],
  content_rating: "safe",
  popularity: { global: { current: 100 } },
  published: { start_date: "2001-05-02" },
  tags: [
    { name: "Action", is_genre: true, is_spoiler: false, weight: "core" },
    {
      name: "Swordplay",
      is_genre: false,
      is_spoiler: false,
      weight: "defining",
    },
  ],
  source: {
    anilist: more.anilist === null ? null : { id: more.anilist ?? id + 1000 },
    my_anime_list: { id: more.mal ?? id + 2000 },
  },
  ...more,
});

// what each fake answers, and what was asked
let baka: BakaHit[] | "busy" | "down" = [];
let al: "up" | "busy" | "down" | "refusing" = "up";
let byAniList: BakaHit | null = null;
let aniListMedia: Record<string, unknown>[] = [];
let aniListCovers: Record<number, string> = {};
let asked: string[] = [];
let savedAsked: { al: number[]; mb: number[] }[] = [];
let saved: Record<string, string> = {};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
const aniListJson = (body: unknown) =>
  new Response(JSON.stringify(body), {
    headers: { "X-RateLimit-Limit": "90", "X-RateLimit-Remaining": "80" },
  });
const realFetch = globalThis.fetch;

beforeEach(() => {
  baka = [];
  al = "up";
  byAniList = null;
  aniListMedia = [];
  aniListCovers = {};
  asked = [];
  savedAsked = [];
  saved = {};
  forgetMangaBakaPause();
  forgetAniListWaits();
  setSavedCovers(async (al, mb) => {
    savedAsked.push({ al, mb });
    return saved;
  });
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    if (u.includes("api.mangabaka.org")) {
      asked.push(u.includes("/source/anilist/") ? "mb:byAniList" : "mb:search");
      if (baka === "busy")
        return new Response("", {
          status: 429,
          headers: { "Retry-After": "5" },
        });
      if (baka === "down") throw new TypeError("Failed to fetch");
      if (u.includes("/source/anilist/"))
        return json({ data: { series: byAniList ? [byAniList] : [] } });
      expect(u).toContain("schema=full");
      return json({ data: baka });
    }
    if (u.includes("graphql.anilist.co")) {
      const { query, variables } = JSON.parse(String(init?.body)) as {
        query: string;
        variables: { ids?: number[] };
      };
      if (al !== "up") {
        asked.push(query.includes("id_in") ? "al:covers" : "al:search");
        if (al === "down") throw new TypeError("Failed to fetch");
        return new Response("", {
          status: al === "busy" ? 429 : 403,
          headers: { "Retry-After": "30" },
        });
      }
      if (query.includes("id_in")) {
        asked.push(`al:covers:${variables.ids!.join(",")}`);
        return json({
          data: {
            Page: {
              media: variables
                .ids!.filter((id) => aniListCovers[id])
                .map((id) => ({
                  id,
                  coverImage: { large: aniListCovers[id] },
                })),
            },
          },
        });
      }
      asked.push("al:search");
      return aniListJson({
        data: {
          Page: { media: aniListMedia },
          manga: { media: aniListMedia },
          novel: { media: [] },
          Media: aniListMedia[0] ?? null,
        },
      });
    }
    throw new Error(`unexpected call: ${u}`);
  }) as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = realFetch;
  setSavedCovers(null);
});

// ---------- a list's covers ----------

test("covers: saved first, AniList for the rest in one request", async () => {
  const hits = [hit(1, "Vagabond"), hit(2, "Berserk"), hit(3, "Monster")];
  saved = { "mb:1": "https://cdn.mangaupdates.com/image/i1.png" };
  aniListCovers = { 1002: AL(1002) };
  const covers = await listCovers(hits);
  expect(covers.get(1)).toBe("https://cdn.mangaupdates.com/image/i1.png");
  expect(covers.get(2)).toBe(AL(1002));
  expect(covers.has(3)).toBe(false);
  // our server was asked about all three, AniList only about the other two
  expect(savedAsked).toEqual([{ al: [1001, 1002, 1003], mb: [1, 2, 3] }]);
  expect(asked).toEqual(["al:covers:1002,1003"]);
});

test("covers: all saved, AniList never asked", async () => {
  saved = { "al:1001": "https://example.test/a.jpg" };
  await listCovers([hit(1, "Vagabond")]);
  expect(asked).toEqual([]);
});

test("covers: a series without an AniList id only gets a saved one", async () => {
  saved = { "mb:9": "https://example.test/nine.jpg" };
  const covers = await listCovers([
    hit(9, "Only On MangaBaka", { anilist: null }),
    hit(8, "Also Only", { anilist: null }),
  ]);
  expect(covers.get(9)).toBe("https://example.test/nine.jpg");
  expect(covers.has(8)).toBe(false);
  expect(asked).toEqual([]);
});

test("covers: our server or AniList down, never a failure", async () => {
  setSavedCovers(async () => {
    throw new Error("offline");
  });
  aniListCovers = { 1001: AL(1001) };
  expect((await listCovers([hit(1, "Vagabond")])).get(1)).toBe(AL(1001));
  globalThis.fetch = (async () => {
    throw new TypeError("Failed to fetch");
  }) as typeof fetch;
  expect((await listCovers([hit(1, "Vagabond")])).size).toBe(0);
});

// ---------- the add page and cover picker ----------

const vagabondOnAniList = {
  id: 30656,
  idMal: 656,
  format: "MANGA",
  popularity: 100,
  isAdult: false,
  synonyms: [],
  title: { english: "Vagabond", romaji: "Vagabond", native: null },
  startDate: { year: 1998 },
  coverImage: { large: AL(30656) },
  genres: ["Action"],
  tags: [],
};

test("add page: AniList answers, MangaBaka is never asked", async () => {
  aniListMedia = [vagabondOnAniList];
  baka = [hit(1, "Vagabond")];
  const hits = await searchCovers("vagabond");
  expect(hits.map((h) => h.id)).toEqual([30656]);
  expect(asked).toEqual(["al:search"]);
});

test("add page: AniList busy, down or refusing us, MangaBaka's", async () => {
  for (const state of ["busy", "down", "refusing"] as const) {
    al = state;
    asked = [];
    forgetAniListWaits();
    baka = [hit(1, "Vagabond")];
    saved = { "mb:1": "https://example.test/one.jpg" };
    const hits = await searchCovers("vagabond");
    expect(hits.map((h) => [h.id, h.cover])).toEqual([
      [1001, "https://example.test/one.jpg"],
    ]);
    expect(asked.slice(0, 2)).toEqual(["al:search", "mb:search"]);
  }
});

test("add page: AniList down, MangaBaka's matches as AniList's", async () => {
  al = "down";
  baka = [
    hit(1, "VAGABOND"),
    hit(2, "Vagabond: Water", { content_rating: "pornographic" }),
    hit(7, "Vagabond Nudity", { content_rating: "erotica" }),
    hit(3, "Vagabond Novel", { type: "novel" }),
    hit(4, "No Cover Anywhere"),
    hit(5, "Only Here", { anilist: null }),
    hit(6, "Artbook", { type: "artbook" }),
  ];
  // AniList is down, so its covers too: the saved ones
  saved = {
    "mb:1": AL(1001),
    "mb:3": AL(1003),
    "mb:7": AL(1007),
    "mb:5": "https://example.test/five.jpg",
  };
  const hits = await searchCovers("vagabond", undefined, 30);
  expect(hits.map((h) => [h.id, h.title, h.lightNovel])).toEqual([
    // capitals made normal
    [1001, "Vagabond", false],
    // an adult one isn't offered, but nudity isn't adult (MangaBaka rates
    // Vagabond itself so)
    [1007, "Vagabond Nudity", false],
    // one without a cover can't be shown, nor an artbook
    [1003, "Vagabond Novel", true],
    // not on AniList: MangaBaka's id, negative, so the two never clash
    [-5, "Only Here", false],
  ]);
  expect(hits[0]).toMatchObject({
    year: 2001,
    cover: AL(1001),
    genres: ["Action"],
  });
  expect(hits[0]!.tags.map((t) => t.name)).toEqual(["Action", "Swordplay"]);
});

test("add page: AniList has nothing, nothing: MangaBaka not asked", async () => {
  // a typo: the page's "Did you mean" retry does better than MangaBaka's
  // loose matches
  baka = [hit(1, "Wan Piece")];
  expect(await searchCovers("one peice")).toEqual([]);
  expect(asked).toEqual(["al:search"]);
  // the import's own pick, the same
  asked = [];
  expect(await searchSeries("one peice")).toEqual([]);
  expect(asked).toEqual(["al:search"]);
});

test("AniList busy and MangaBaka has nothing with a cover: AniList's wait, never 'none'", async () => {
  // the shelf's cover fill takes "none" as answered and skips the series a
  // week: AniList's wait keeps it for later
  al = "busy";
  baka = [hit(4, "No Cover Anywhere")];
  await expect(searchCovers("no cover anywhere")).rejects.toThrow(
    "AniList responded 429",
  );
  forgetAniListWaits();
  al = "down";
  baka = [];
  await expect(searchSeries("vagabond")).rejects.toThrow();
});

test("add page: AniList down and MangaBaka busy, AniList's failure", async () => {
  al = "down";
  baka = "busy";
  await expect(searchCovers("vagabond")).rejects.toThrow();
});

test("AniList resting after a slow down: not asked till its wait is over", async () => {
  al = "busy";
  baka = [hit(1, "Vagabond")];
  saved = { "mb:1": "https://example.test/one.jpg" };
  await searchCovers("vagabond");
  // the next ones: MangaBaka's, AniList not asked
  al = "up";
  asked = [];
  expect((await searchCovers("vagabond")).map((h) => h.id)).toEqual([1001]);
  expect(asked).not.toContain("al:search");
  // and when MangaBaka can't help, AniList's wait is what's thrown, so an
  // import sleeps it out instead of asking AniList again
  baka = "down";
  await expect(findManga("Vagabond")).rejects.toThrow("slow down");
  expect(asked).not.toContain("al:search");
});

test("AniList out of reach (its one-minute block): rested too", async () => {
  al = "down";
  baka = [hit(1, "Vagabond")];
  saved = { "mb:1": "https://example.test/one.jpg" };
  await findManga("Vagabond");
  al = "up";
  aniListMedia = [vagabondOnAniList];
  asked = [];
  await findManga("Vagabond");
  expect(asked).not.toContain("al:search");
  forgetAniListWaits();
  asked = [];
  await findManga("Vagabond");
  expect(asked).toEqual(["al:search"]);
});

test("import match: MangaBaka's covers only asked for when one is the series", async () => {
  al = "down";
  baka = [hit(1, "Something Else"), hit(2, "Another One")];
  aniListCovers = { 1001: AL(1001), 1002: AL(1002) };
  await expect(findManga("Vagabond")).rejects.toThrow();
  expect(asked.some((a) => a.startsWith("al:covers"))).toBe(false);
});

test("add page: AniList down and MangaBaka can't help, AniList's failure", async () => {
  al = "busy";
  baka = "down";
  // its own error, as before MangaBaka
  await expect(searchCovers("vagabond")).rejects.toThrow(
    "AniList responded 429",
  );
});

// ---------- the import's own pick (Edit) ----------

test("import pick: AniList's when it answers", async () => {
  aniListMedia = [vagabondOnAniList];
  const hits = await searchSeries("vagabond");
  expect(hits[0]).toMatchObject({ anilistId: 30656, name: "Vagabond" });
  expect(asked).toEqual(["al:search"]);
});

test("import pick: a MangaBaka hit with no name to show isn't listed", async () => {
  al = "down";
  baka = [
    hit(1, "Vagabond"),
    {
      ...hit(2, "x"),
      titles: [{ language: "ja", traits: ["native"], title: "バガボンド" }],
    },
  ];
  const hits = await searchSeries("vagabond");
  expect(hits.map((h) => h.anilistId)).toEqual([1001]);
});

test("import pick: MangaBaka's, only ones the import can keep", async () => {
  al = "down";
  baka = [
    hit(1, "Vagabond"),
    hit(2, "Only Here", { anilist: null }),
    hit(3, "Vagabond Adult", { content_rating: "pornographic" }),
  ];
  saved = { "mb:1": "https://example.test/one.jpg" };
  const hits = await searchSeries("vagabond");
  expect(hits).toEqual([
    {
      anilistId: 1001,
      malId: 2001,
      name: "Vagabond",
      otherName: "Vagabond romaji",
      year: 2001,
      format: "MANGA",
      adult: false,
      cover: "https://example.test/one.jpg",
    },
    // shown as adult, not hidden (some people's books are)
    expect.objectContaining({ anilistId: 1003, adult: true, cover: null }),
  ]);
});

// ---------- matching an imported book ----------

test("import match: AniList's when it finds the series, MangaBaka not asked", async () => {
  aniListMedia = [vagabondOnAniList];
  baka = [hit(2, "Vagabond")];
  expect(await findManga("Vagabond")).toMatchObject({
    anilistId: 30656,
    fit: "exact",
  });
  expect(asked).toEqual(["al:search"]);
});

test("import match: AniList down, MangaBaka's, by its AniList and MyAnimeList ids", async () => {
  al = "down";
  baka = [hit(1, "Vagabond Anthology"), hit(2, "Vagabond")];
  saved = { "mb:2": "https://example.test/two.jpg" };
  expect(await findManga("Vagabond")).toMatchObject({
    anilistId: 1002,
    malId: 2002,
    name: "Vagabond",
    cover: "https://example.test/two.jpg",
    fit: "exact",
  });
});

test("import match: AniList busy and MangaBaka can't find it, the import waits", async () => {
  al = "busy";
  baka = [hit(1, "Something Else")];
  await expect(findManga("Vagabond")).rejects.toThrow("slow down");
});

test("import match: '×' in its name still matches what people type", async () => {
  baka = [
    {
      ...hit(1, "HUNTER×HUNTER"),
      titles: [
        { language: "en", traits: ["official"], title: "HUNTER×HUNTER" },
      ],
    },
  ];
  expect(await findManga("Hunter x Hunter")).toMatchObject({
    anilistId: 1001,
    fit: "exact",
  });
});

test("import match: a novel only when asked for one", async () => {
  baka = [hit(1, "Overlord"), hit(2, "Overlord", { type: "novel" })];
  expect((await findManga("Overlord"))?.anilistId).toBe(1001);
  expect((await findManga("Overlord", undefined, true))?.anilistId).toBe(1002);
});

test("import match: a series without an AniList id isn't kept", async () => {
  baka = [hit(1, "Only Here", { anilist: null })];
  expect(await findManga("Only Here")).toBeNull();
});

test("a match's names: AniList's, else MangaBaka's by AniList id", async () => {
  aniListMedia = [
    {
      isAdult: false,
      synonyms: ["Baga"],
      title: { english: "Vagabond", romaji: "Vagabond", native: null },
    },
  ];
  expect(await seriesNames(1001)).toEqual(["Vagabond", "Vagabond", "Baga"]);
  expect(asked).toEqual(["al:search"]);
  al = "down";
  asked = [];
  byAniList = hit(1, "Vagabond");
  expect(await seriesNames(1001)).toEqual(
    expect.arrayContaining(["Vagabond", "Vagabond romaji"]),
  );
  expect(asked).toEqual(["al:search", "mb:byAniList"]);
});

test("AniList asked us to slow down: its covers aren't asked for meanwhile", async () => {
  al = "busy";
  baka = [hit(1, "Vagabond"), hit(2, "Berserk")];
  saved = { "mb:1": "https://example.test/one.jpg" };
  const hits = await searchCovers("vagabond");
  expect(hits.map((h) => h.id)).toEqual([1001]);
  expect(asked).not.toContain("al:covers");
});

test("an import keeps AniList's pace, and MangaBaka's while it stands in", async () => {
  const later = Date.now() + 5 * 60_000;
  const clock = jest.spyOn(Date, "now").mockReturnValue(later);
  try {
    // AniList's 90 a minute, as before
    aniListMedia = [vagabondOnAniList];
    await searchCovers("vagabond");
    expect(aniListGapMs()).toBe(767);
    // MangaBaka stood in: its 30 a minute, for a minute
    al = "down";
    baka = [hit(1, "Vagabond")];
    saved = { "mb:1": "https://example.test/one.jpg" };
    await searchCovers("vagabond");
    expect(aniListGapMs()).toBeGreaterThanOrEqual(2100);
    clock.mockReturnValue(later + 61_000);
    expect(aniListGapMs()).toBeLessThan(2100);
  } finally {
    clock.mockRestore();
  }
});
