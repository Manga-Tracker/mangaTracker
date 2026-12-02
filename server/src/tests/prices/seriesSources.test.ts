// The order a series' cover and blurb are taken in (prices/seriesSources.ts):
// cover: saved, AniList (the Japanese vol. 1), MangaUpdates; blurb: saved,
// AniList, MangaUpdates. Hardcover never gives a series its cover here: the
// English vol. 1 is the cover route's alone. And the facts and search
// order: AniList, then MangaBaka. No site is called: MangaUpdates answers
// from a fake, AniList is a function handed in. Nor the database
import { jest } from "@jest/globals";

// requests go straight out: no second between them in a test
jest.unstable_mockModule("../../util/politeFetch.js", () => ({
  politeFetch: (url: string, init: RequestInit & { timeoutMs?: number }) =>
    globalThis.fetch(url, init),
}));
// nothing saved yet of any book
jest.unstable_mockModule("../../config/prisma.js", () => ({
  prisma: {
    editionCover: {
      findUnique: async () => null,
      updateMany: async () => ({ count: 0 }),
    },
  },
}));
const config = (await import("../../config/config.js")).default;
const {
  BLURB_SOURCES,
  COVER_SOURCES,
  FACT_SOURCES,
  LIST_COVER_SOURCES,
  coverSourceOf,
  firstFacts,
  firstFound,
  withCoverAndBlurb,
  withListCovers,
} = await import("../../prices/seriesSources.js");
import type { SeriesInfo } from "../../prices/types.js";

const MU_COVER = "https://cdn.mangaupdates.com/image/i426098.png";
const HC_COVER = "https://assets.hardcover.app/edition/1/cover.jpg";
const AL_COVER =
  "https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx1.jpg";

// what the fake MangaUpdates knows, and what was asked of each site
let mu: { cover: string | null; blurb: string | null } | "down" | null;
let asked: string[] = [];
const realFetch = globalThis.fetch;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

beforeEach(() => {
  asked = [];
  mu = { cover: MU_COVER, blurb: "From Viz: A swordsman wanders." };
  config.HARDCOVER_TOKEN = "test-token";
  config.SERIES_SOURCE = undefined;
  globalThis.fetch = (async (url: string | URL) => {
    const u = String(url);
    if (u.includes("api.mangaupdates.com")) {
      asked.push(u.includes("/search") ? "mu:search" : "mu:series");
      if (mu === "down") return json({}, 503);
      if (u.includes("/search"))
        return json({
          results: mu
            ? [{ record: { series_id: 99, title: "Vagabond", type: "Manga" } }]
            : [],
        });
      return mu
        ? json({
            image: { url: { original: mu.cover } },
            description: mu.blurb,
          })
        : json({}, 404);
    }
    if (u.includes("api.hardcover.app")) asked.push("hc");
    throw new Error(`unexpected call: ${u}`);
  }) as typeof fetch;
});
let quiet: ReturnType<typeof jest.spyOn>;
beforeEach(() => {
  quiet = jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => quiet.mockRestore());
afterAll(() => {
  globalThis.fetch = realFetch;
});

const vagabond = (more: Partial<SeriesInfo> = {}): SeriesInfo => ({
  source: "mangabaka",
  mangabakaId: 1566,
  anilistId: 30656,
  mangaUpdatesId: "su6blie",
  name: "Vagabond",
  score: 90,
  popularityRank: 16,
  genres: ["Action"],
  description: "",
  coverUrl: null,
  siteUrl: "https://mangabaka.org/manga/1566",
  status: "HIATUS",
  volumes: null,
  altNames: [],
  authors: ["Takehiko Inoue"],
  ...more,
});
// AniList's answer, and whether it was asked
let aniListAsked = 0;
const aniList =
  (answer: { coverUrl: string | null; description: string | null } | null) =>
  async () => {
    aniListAsked++;
    return answer;
  };
beforeEach(() => {
  aniListAsked = 0;
});
const alAnswer = { coverUrl: AL_COVER, description: "AniList's blurb" };

test("the lists: AniList first for facts and covers, never Hardcover", () => {
  expect(FACT_SOURCES).toEqual(["anilist", "mangabaka"]);
  expect(COVER_SOURCES).toEqual(["anilist", "mangaupdates"]);
  expect(BLURB_SOURCES).toEqual(["anilist", "mangaupdates"]);
  expect(LIST_COVER_SOURCES).toEqual(["saved", "anilist"]);
});

test("AniList's cover and blurb in hand: no one else asked", async () => {
  const info = await withCoverAndBlurb(vagabond(), null, aniList(alAnswer));
  expect(info).toMatchObject({
    coverUrl: AL_COVER,
    description: "AniList's blurb",
  });
  expect(asked).toEqual([]);
  expect(aniListAsked).toBe(1);
});

test("AniList has no cover: MangaUpdates', last", async () => {
  const info = await withCoverAndBlurb(
    vagabond(),
    null,
    aniList({ coverUrl: null, description: null }),
  );
  expect(info).toMatchObject({
    coverUrl: MU_COVER,
    // the "From Viz:" opening is taken off
    description: "A swordsman wanders.",
  });
  // asked once for both
  expect(asked).toEqual(["mu:series"]);
});

test("no code: MangaUpdates is searched under its names", async () => {
  await withCoverAndBlurb(
    vagabond({ mangaUpdatesId: null }),
    null,
    aniList({ coverUrl: null, description: null }),
  );
  expect(asked).toEqual(["mu:search", "mu:series"]);
});

test("a saved AniList cover and blurb stay, and nothing is asked", async () => {
  const saved = vagabond({ coverUrl: AL_COVER, description: "Saved blurb" });
  const info = await withCoverAndBlurb(vagabond(), saved, aniList(alAnswer));
  expect(info).toMatchObject({
    coverUrl: AL_COVER,
    description: "Saved blurb",
  });
  expect(asked).toEqual([]);
  expect(aniListAsked).toBe(0);
});

test("a saved MangaUpdates cover: AniList's replaces it", async () => {
  const saved = vagabond({ coverUrl: MU_COVER, description: "Saved blurb" });
  const info = await withCoverAndBlurb(vagabond(), saved, aniList(alAnswer));
  expect(info.coverUrl).toBe(AL_COVER);
  expect(asked).not.toContain("mu:series");
});

test("a saved MangaUpdates cover stays when AniList has none", async () => {
  const saved = vagabond({ coverUrl: MU_COVER, description: "Saved blurb" });
  const info = await withCoverAndBlurb(
    vagabond(),
    saved,
    aniList({ coverUrl: null, description: null }),
  );
  expect(info.coverUrl).toBe(MU_COVER);
});

test("a saved cover from anywhere else stays, unasked", async () => {
  const own = "https://example.test/picked.jpg";
  const saved = vagabond({ coverUrl: own, description: "Saved blurb" });
  const info = await withCoverAndBlurb(vagabond(), saved, aniList(alAnswer));
  expect(info.coverUrl).toBe(own);
  expect(asked).toEqual([]);
});

test("what was saved for another entry is not this one's", async () => {
  const other = vagabond({
    mangabakaId: 1,
    anilistId: 2,
    coverUrl: "https://example.test/other.jpg",
    description: "Other blurb",
  });
  const info = await withCoverAndBlurb(vagabond(), other, aniList(alAnswer));
  expect(info).toMatchObject({
    coverUrl: AL_COVER,
    description: "AniList's blurb",
  });
});

test("a saved cover without a blurb: only the blurb is looked for", async () => {
  const saved = vagabond({ coverUrl: AL_COVER, description: "" });
  const info = await withCoverAndBlurb(
    vagabond(),
    saved,
    aniList({ coverUrl: null, description: "AniList's blurb" }),
  );
  expect(info).toMatchObject({
    coverUrl: AL_COVER,
    description: "AniList's blurb",
  });
  expect(asked).toEqual([]);
});

test("AniList has no blurb: MangaUpdates'", async () => {
  const info = await withCoverAndBlurb(
    vagabond(),
    null,
    aniList({ coverUrl: AL_COVER, description: null }),
  );
  expect(info).toMatchObject({
    coverUrl: AL_COVER,
    description: "A swordsman wanders.",
  });
});

test("every source down: no cover, no blurb, and no failure", async () => {
  mu = "down";
  const info = await withCoverAndBlurb(vagabond(), null, async () => {
    throw new Error("AniList responded 500");
  });
  expect(info).toMatchObject({ coverUrl: null, description: "" });
});

test("SERIES_SOURCE=anilist: the answer stands as it came", async () => {
  config.SERIES_SOURCE = "anilist";
  const fromAniList = vagabond({ source: undefined, coverUrl: AL_COVER });
  expect(await withCoverAndBlurb(fromAniList, null, aniList(null))).toBe(
    fromAniList,
  );
  expect(asked).toEqual([]);
});

test("a MangaUpdates cover in a shape that can't be shown: none", async () => {
  mu = { cover: "https://cdn.mangaupdates.com/image/i1.bmp", blurb: "" };
  const info = await withCoverAndBlurb(
    vagabond(),
    null,
    aniList({ coverUrl: null, description: null }),
  );
  expect(info.coverUrl).toBeNull();
});

test("Hardcover is never asked for a series' cover", async () => {
  await withCoverAndBlurb(
    vagabond(),
    null,
    aniList({ coverUrl: null, description: null }),
  );
  expect(asked).not.toContain("hc");
  // a Hardcover cover saved by the older code isn't any source's: it
  // stays only as "from anywhere else" would
  expect(coverSourceOf(HC_COVER)).toBeNull();
  expect(coverSourceOf(AL_COVER)).toBe("anilist");
  expect(coverSourceOf(MU_COVER)).toBe("mangaupdates");
});

const down = (site: string) => async () => {
  throw new Error(`${site} responded 500`);
};

test("facts: AniList's, else MangaBaka's", async () => {
  const mb = vagabond();
  const al = vagabond({ source: undefined });
  let mangaBakaAsked = false;
  expect(
    await firstFacts({
      anilist: async () => al,
      mangabaka: async () => {
        mangaBakaAsked = true;
        return mb;
      },
    }),
  ).toBe(al);
  // AniList knows it: MangaBaka isn't asked at all
  expect(mangaBakaAsked).toBe(false);
  // AniList doesn't know it, or is down: MangaBaka's
  expect(
    await firstFacts({ anilist: async () => null, mangabaka: async () => mb }),
  ).toBe(mb);
  expect(
    await firstFacts({ anilist: down("AniList"), mangabaka: async () => mb }),
  ).toBe(mb);
});

test("facts: AniList's 'no such series' stands when MangaBaka agrees", async () => {
  expect(
    await firstFacts({
      anilist: async () => null,
      mangabaka: async () => null,
    }),
  ).toBeNull();
  // MangaBaka down: thrown, so a series only it knows isn't saved as none
  // for a week (a search still takes AniList's "nothing", firstFound below)
  await expect(
    firstFacts({
      anilist: async () => null,
      mangabaka: down("MangaBaka"),
    }),
  ).rejects.toThrow("MangaBaka responded 500");
});

test("facts: AniList down and MangaBaka can't find it: thrown, so what was saved stands", async () => {
  await expect(
    firstFacts({ anilist: down("AniList"), mangabaka: async () => null }),
  ).rejects.toThrow("AniList responded 500");
  await expect(
    firstFacts({ anilist: down("AniList"), mangabaka: down("MangaBaka") }),
  ).rejects.toThrow("AniList responded 500");
});

test("facts with SERIES_SOURCE=anilist never ask MangaBaka", async () => {
  config.SERIES_SOURCE = "anilist";
  let mangaBakaAsked = false;
  await expect(
    firstFacts({
      anilist: down("AniList"),
      mangabaka: async () => {
        mangaBakaAsked = true;
        return vagabond();
      },
    }),
  ).rejects.toThrow("AniList responded 500");
  expect(mangaBakaAsked).toBe(false);
});

test("a search: AniList's results; MangaBaka's when AniList has none or is down", async () => {
  const has = (items: string[]) => items.length > 0;
  expect(
    await firstFound(
      { anilist: async () => ["One Piece"], mangabaka: async () => ["Other"] },
      has,
    ),
  ).toEqual(["One Piece"]);
  expect(
    await firstFound(
      { anilist: async () => [], mangabaka: async () => ["One Piece"] },
      has,
    ),
  ).toEqual(["One Piece"]);
  expect(
    await firstFound(
      { anilist: down("AniList"), mangabaka: async () => ["One Piece"] },
      has,
    ),
  ).toEqual(["One Piece"]);
  // AniList found nothing and MangaBaka is down: nothing, as before
  expect(
    await firstFound(
      { anilist: async () => [], mangabaka: down("MangaBaka") },
      has,
    ),
  ).toEqual([]);
  // neither could answer: the failure, never "nothing found"
  await expect(
    firstFound({ anilist: down("AniList"), mangabaka: down("MangaBaka") }, has),
  ).rejects.toThrow("AniList responded 500");
});

test("a list's covers: saved ones, then AniList for the rest only", async () => {
  type Item = { name: string; coverUrl: string | null };
  const items: Item[] = [
    { name: "A", coverUrl: null },
    { name: "B", coverUrl: "https://example.test/b.jpg" },
    { name: "C", coverUrl: null },
  ];
  const sentToAniList: string[] = [];
  const out = await withListCovers(items, {
    saved: async (missing) =>
      new Map(
        missing
          .filter((i) => i.name === "A")
          .map((i) => [i, { coverUrl: "https://example.test/a.jpg" }]),
      ),
    anilist: async (missing) => {
      sentToAniList.push(...missing.map((i) => i.name));
      return new Map(
        missing.map((i) => [i, { coverUrl: AL_COVER, thumbUrl: AL_COVER }]),
      );
    },
  });
  expect(out.map((i) => i.coverUrl)).toEqual([
    "https://example.test/a.jpg",
    "https://example.test/b.jpg",
    AL_COVER,
  ]);
  expect(sentToAniList).toEqual(["C"]);
});

test("a list's covers: AniList down leaves the rest without", async () => {
  const items = [{ name: "A", coverUrl: null as string | null }];
  const out = await withListCovers(items, {
    saved: async () => new Map(),
    anilist: async () => {
      throw new Error("AniList responded 429 (waiting before asking again)");
    },
  });
  expect(out[0]!.coverUrl).toBeNull();
});
