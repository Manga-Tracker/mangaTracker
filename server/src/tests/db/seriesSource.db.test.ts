// Where a series' facts, cover and blurb come from (prices/seriesSources.ts),
// with a real database and fake sites, through the functions the pages call:
//   facts   AniList, then MangaBaka (AniList alone with SERIES_SOURCE=anilist)
//   cover   AniList's when it gives one; else saved, then AniList by id,
//           MangaUpdates, looked for after the page is answered. Never
//           Hardcover: the English vol. 1 is the cover route's alone
//   blurb   saved, then AniList, MangaUpdates
//   search  AniList, then MangaBaka; a list's covers saved, then AniList
// No site is called: fetch is replaced.
import { jest } from "@jest/globals";

jest.unstable_mockModule("../../util/politeFetch.js", () => ({
  politeFetch: (url: string, init: RequestInit) => globalThis.fetch(url, init),
}));
const config = (await import("../../config/config.js")).default;
const {
  coverLooksDone,
  getSeriesInfo,
  listKnownSeries,
  savedCoversByIds,
  searchSeries,
} = await import("../../prices/sources/anilist.js");
const { forgetMangaBakaCalls } =
  await import("../../prices/sources/mangabaka.js");
const { getSitemapEntries } = await import("../../models/coversAndSitemap.js");
const { forgetSeriesNames } = await import("../../prices/seriesNames.js");
const priceQueries = (await import("../../models/priceQueries.js")).default;
const { volumesKey } = await import("../../prices/volumesKey.js");
const { forgetEnglishCoverIsbns } =
  await import("../../prices/sources/englishCover.js");
const { default: request } = await import("supertest");
const { app } = await import("../../app.js");
const { closeDb, prisma } = await import("./testDb.js");

const NAME = "Zzsource Test Series";
const SLUG = "zzsource-test-series";
// ids no real series has
const ANILIST_ID = 990000101;
const BAKA_ID = 990000201;
const MU_COVER = "https://cdn.mangaupdates.com/image/i990000.png";
const HC_COVER = "https://assets.hardcover.app/edition/990000/cover.jpg";
// the series' vol. 1, in its saved list (Hardcover has its cover)
const VOL1 = "9790000990012";
const AL_COVER =
  "https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx990000101.jpg";

const bakaSeries = {
  id: BAKA_ID,
  type: "manga",
  state: "active",
  titles: [{ language: "en", traits: ["official"], title: NAME }],
  popularity: { global: { current: 500 } },
  status: "completed",
  rating: 81.4,
  final_volume: "12",
  original_language: "ko",
  authors: ["Zz Writer"],
  artists: [],
  canonical_url: `https://mangabaka.org/manga/${BAKA_ID}`,
  anime: { exists: false },
  published: { start_date: "2019-01-01" },
  cover: { raw: "https://images.mangabaka.dev/never-used" },
  description: "MangaBaka's copy of a blurb: never used",
  tags: [
    { name: "Romance", is_genre: true, is_spoiler: false, weight: "core" },
  ],
  source: {
    anilist: { id: ANILIST_ID },
    manga_updates: { id: "zzsrc1" },
  },
};
const anilistMedia = {
  id: ANILIST_ID,
  siteUrl: `https://anilist.co/manga/${ANILIST_ID}`,
  status: "FINISHED",
  volumes: 12,
  averageScore: 70,
  genres: ["Drama"],
  synonyms: [],
  popularity: 100,
  countryOfOrigin: "KR",
  title: { english: NAME, romaji: NAME, native: null },
  coverImage: { large: AL_COVER, medium: AL_COVER },
  description: "AniList's blurb.",
  rankings: [],
  startDate: { year: 2019 },
  relations: { edges: [] },
  staff: { edges: [] },
};

const realFetch = globalThis.fetch;
// how each site answers, and what was asked of each
type Answer = "knows" | "none" | "down";
let baka: Answer | "busy" = "knows";
let mu: Answer = "knows";
let hc: Answer = "knows";
let al: Answer = "knows";
// AniList finds nothing by name, but has the cover by id
let aniListCoversOnly = false;
let asked: string[] = [];
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
const fakeSites = () => {
  asked = [];
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    if (u.includes("api.mangabaka.org")) {
      asked.push(
        u.includes("/search") ? "mangabaka:search" : "mangabaka:series",
      );
      if (baka === "down") return json({}, 500);
      if (baka === "busy") return json({}, 429);
      if (u.includes("/search"))
        return json({ data: baka === "knows" ? [bakaSeries] : [] });
      return json({ data: bakaSeries });
    }
    if (u.includes("api.mangaupdates.com")) {
      asked.push("mangaupdates");
      if (mu === "down") return json({}, 503);
      if (u.includes("/search"))
        return json({
          results:
            mu === "knows"
              ? [{ record: { series_id: 99, title: NAME, type: "Manhwa" } }]
              : [],
        });
      if (mu === "none") return json({}, 404);
      return json({
        image: { url: { original: MU_COVER } },
        description: "From Yen Press: MangaUpdates' blurb.",
      });
    }
    if (u.includes("api.hardcover.app")) {
      // by ISBN only: it knows the manga's vol. 1 and the novel's
      const { variables } = JSON.parse(String(init?.body)) as {
        variables: { isbns: string[] };
      };
      asked.push("hardcover");
      if (hc === "down") return json({}, 500);
      const covers: Record<string, string> =
        hc === "knows" ? { [VOL1]: HC_COVER } : {};
      return json({
        data: {
          editions: variables.isbns
            .filter((isbn) => covers[isbn])
            .map((isbn) => ({ isbn_13: isbn, image: { url: covers[isbn] } })),
        },
      });
    }
    if (u.includes("graphql.anilist.co")) {
      const { query } = JSON.parse(String(init?.body)) as { query: string };
      const kind = query.includes("id_in")
        ? "anilist:covers"
        : query.includes("Media(id:")
          ? "anilist:pictures"
          : "anilist:search";
      asked.push(kind);
      if (al === "down") return json({}, 500);
      const media =
        al === "knows" || (kind === "anilist:covers" && aniListCoversOnly)
          ? [anilistMedia]
          : [];
      return json({
        data: {
          Page: { media },
          manga: { media },
          novel: { media: [] },
          Media: media[0] ?? null,
        },
      });
    }
    throw new Error(`unexpected call: ${u}`);
  }) as typeof fetch;
};

const clean = async () => {
  await prisma.seriesInfo.deleteMany({
    where: { slug: { startsWith: "zzsource-" } },
  });
  // what Hardcover said of each vol. 1
  await prisma.editionCover.deleteMany({
    where: { isbn13: VOL1 },
  });
};
// a series' saved volume list, its vol. 1 first
const volumeList = (name: string, isbn13: string) =>
  priceQueries.saveSeriesVolumes(volumesKey(name), [
    { isbn13, title: `${name}, Vol. 1`, volume: 1 },
  ] as never);

let quiet: ReturnType<typeof jest.spyOn>;
beforeEach(async () => {
  await clean();
  forgetEnglishCoverIsbns();
  await volumeList(NAME, VOL1);
  config.SERIES_SOURCE = undefined;
  config.HARDCOVER_TOKEN = "test-token";
  baka = mu = hc = al = "knows";
  aniListCoversOnly = false;
  forgetMangaBakaCalls();
  forgetSeriesNames();
  fakeSites();
  quiet = jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => quiet.mockRestore());

afterAll(async () => {
  globalThis.fetch = realFetch;
  config.SERIES_SOURCE = undefined;
  config.HARDCOVER_TOKEN = undefined;
  await clean();
  await closeDb();
});

const saved = async () =>
  (await prisma.seriesInfo.findUnique({ where: { slug: SLUG } }))?.info as
    Record<string, unknown> | null | undefined;
const ageSaved = () =>
  prisma.seriesInfo.update({
    where: { slug: SLUG },
    data: { fetchedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) },
  });

// ---------- a series' page ----------

// a page's lookup, then the cover looked for after it
const lookedUp = async () => {
  const info = await getSeriesInfo(NAME);
  await coverLooksDone();
  return info;
};

test("AniList's answer, as before: its facts, cover and blurb", async () => {
  const info = await lookedUp();
  expect(info).toMatchObject({
    anilistId: ANILIST_ID,
    status: "FINISHED",
    coverUrl: AL_COVER,
    description: "AniList's blurb.",
  });
  expect(info?.source).toBeUndefined();
  // nobody else asked: not MangaBaka, MangaUpdates, nor Hardcover (whose
  // vol. 1 the series' saved list has)
  expect(asked).toEqual(["anilist:search"]);
  expect(await saved()).toMatchObject({ coverUrl: AL_COVER });
});

test("asked again a week on: AniList only, its new blurb", async () => {
  await lookedUp();
  await ageSaved();
  anilistMedia.description = "AniList's new blurb.";
  asked = [];
  try {
    const info = await lookedUp();
    expect(asked).toEqual(["anilist:search"]);
    expect(info).toMatchObject({
      coverUrl: AL_COVER,
      description: "AniList's new blurb.",
    });
  } finally {
    anilistMedia.description = "AniList's blurb.";
  }
});

test("a Hardcover cover saved by the older code: AniList's takes its place", async () => {
  await lookedUp();
  await prisma.seriesInfo.update({
    where: { slug: SLUG },
    data: {
      info: { ...(await saved()), coverUrl: HC_COVER },
      fetchedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
    },
  });
  expect((await lookedUp())?.coverUrl).toBe(AL_COVER);
  expect(await saved()).toMatchObject({ coverUrl: AL_COVER });
});

test("AniList down: MangaBaka's facts at once; MangaUpdates' cover and blurb after", async () => {
  al = "down";
  const info = await getSeriesInfo(NAME);
  // the page isn't kept waiting on a cover
  expect(info).toMatchObject({
    source: "mangabaka",
    anilistId: ANILIST_ID,
    origin: "KR",
    genres: ["Romance"],
    coverUrl: null,
  });
  await coverLooksDone();
  expect(await saved()).toMatchObject({
    coverUrl: MU_COVER,
    description: "MangaUpdates' blurb.",
  });
  // never MangaBaka's own, nor Hardcover's
  expect(asked).not.toContain("hardcover");
  // the next page has them
  expect((await getSeriesInfo(NAME))?.coverUrl).toBe(MU_COVER);
});

test("AniList down, its cover saved: kept, nobody asked for another", async () => {
  await lookedUp();
  await ageSaved();
  al = "down";
  asked = [];
  const info = await lookedUp();
  expect(info).toMatchObject({
    source: "mangabaka",
    coverUrl: AL_COVER,
    description: "AniList's blurb.",
  });
  expect(asked).not.toContain("mangaupdates");
  expect(await saved()).toMatchObject({ coverUrl: AL_COVER });
});

test("AniList doesn't know it: MangaBaka's facts, AniList's cover by its id", async () => {
  al = "none";
  aniListCoversOnly = true;
  await lookedUp();
  expect(await saved()).toMatchObject({ source: "mangabaka" });
  expect(asked).toContain("anilist:pictures");
});

test("AniList down and MangaBaka can't find it: the saved answer stands", async () => {
  await lookedUp();
  await ageSaved();
  al = "down";
  baka = "none";
  const info = await getSeriesInfo(NAME);
  expect(info).toMatchObject({ anilistId: ANILIST_ID, coverUrl: AL_COVER });
  expect(await saved()).toMatchObject({ coverUrl: AL_COVER });
});

test("AniList down and nothing saved: not saved as 'no such series'", async () => {
  al = "down";
  baka = "none";
  expect(await getSeriesInfo(NAME)).toBeNull();
  // no row at all, so it's asked again next time
  expect(await saved()).toBeUndefined();
});

test("AniList has no such series and MangaBaka is down: not saved as none", async () => {
  al = "none";
  baka = "down";
  expect(await getSeriesInfo(NAME)).toBeNull();
  // a series only MangaBaka knows isn't hidden for a week
  expect(await saved()).toBeUndefined();
});

test("AniList has no such series and MangaBaka is busy: none, kept a day", async () => {
  al = "none";
  baka = "busy";
  expect(await getSeriesInfo(NAME)).toBeNull();
  const row = await prisma.seriesInfo.findUnique({ where: { slug: SLUG } });
  expect(row?.info).toBeNull();
  // asked again in about a day, not a week, nor on every view
  const daysOld = (Date.now() - row!.fetchedAt.getTime()) / 86_400_000;
  expect(daysOld).toBeGreaterThan(5.9);
  expect(daysOld).toBeLessThan(6.1);
  asked = [];
  expect(await getSeriesInfo(NAME)).toBeNull();
  expect(asked).toEqual([]);
});

test("a light novel check asks AniList alone, as before MangaBaka", async () => {
  al = "none";
  expect(
    await getSeriesInfo(`${NAME} Light Novel`, { aniListOnly: true }),
  ).toBeNull();
  expect(asked).toEqual(["anilist:search"]);
  // never saved: a "none" there would hide what MangaBaka knows of the
  // novel from its own page for a week
  expect(
    await prisma.seriesInfo.findUnique({
      where: { slug: `${SLUG}-light-novel` },
    }),
  ).toBeNull();
  // remembered for the day instead: the next manga page doesn't ask again
  asked = [];
  expect(
    await getSeriesInfo(`${NAME} Light Novel`, { aniListOnly: true }),
  ).toBeNull();
  expect(asked).toEqual([]);
});

test("everyone down: nothing new, the saved answer kept", async () => {
  await lookedUp();
  await ageSaved();
  baka = mu = hc = al = "down";
  const info = await getSeriesInfo(NAME);
  expect(info?.coverUrl).toBe(AL_COVER);
});

test("nobody knows it: saved as none, and not asked again for a week", async () => {
  baka = "none";
  al = "none";
  expect(await getSeriesInfo(NAME)).toBeNull();
  expect(await saved()).toBeNull();
  asked = [];
  expect(await getSeriesInfo(NAME)).toBeNull();
  expect(asked).toEqual([]);
});

test("SERIES_SOURCE=anilist: AniList alone, as before", async () => {
  config.SERIES_SOURCE = "anilist";
  const info = await getSeriesInfo(NAME);
  expect(asked).toEqual(["anilist:search"]);
  expect(info).toMatchObject({
    coverUrl: AL_COVER,
    description: "AniList's blurb.",
  });
});

// ---------- the price search ----------

test("search: AniList's hits; MangaBaka not asked", async () => {
  const hits = await searchSeries("zzsource answered");
  expect(hits[0]).toMatchObject({ name: NAME, coverUrl: AL_COVER });
  expect(asked).toEqual(["anilist:search"]);
});

test("search: AniList down, MangaBaka's, with the saved cover", async () => {
  await lookedUp();
  al = "down";
  asked = [];
  const hits = await searchSeries("zzsource down");
  expect(hits[0]).toMatchObject({
    name: NAME,
    anilistId: ANILIST_ID,
    year: 2019,
    volumes: 12,
    status: "FINISHED",
    coverUrl: AL_COVER,
  });
  expect(asked).toEqual(["anilist:search", "mangabaka:search"]);
});

test("search: AniList finds nothing, nothing: MangaBaka not asked", async () => {
  // a typo: the page's "Did you mean" does better than MangaBaka's loose
  // matches
  al = "none";
  expect(await searchSeries("zzsource typo")).toEqual([]);
  expect(asked).toEqual(["anilist:search"]);
});

test("search: AniList down, nothing saved: AniList's covers in one request", async () => {
  al = "down";
  const hits = await searchSeries("zzsource unsaved");
  // AniList is down for covers too: none, never a failure
  expect(hits[0]?.coverUrl ?? null).toBeNull();
  expect(asked).toEqual([
    "anilist:search",
    "mangabaka:search",
    "anilist:covers",
  ]);
});

test("search: AniList down and MangaBaka down: AniList's failure", async () => {
  al = "down";
  baka = "down";
  await expect(searchSeries("zzsource quiet")).rejects.toThrow();
});

test("search: an adult MangaBaka hit is never offered", async () => {
  al = "down";
  const real = bakaSeries.titles;
  Object.assign(bakaSeries, { content_rating: "pornographic" });
  try {
    expect(await searchSeries("zzsource adult")).toEqual([]);
  } finally {
    Object.assign(bakaSeries, { content_rating: undefined, titles: real });
  }
});

test("search: both down, a series the site knows is still found", async () => {
  await lookedUp();
  baka = al = "down";
  const hits = await searchSeries("Zzsource Test");
  expect(hits.map((h) => h.name)).toContain(NAME);
  await expect(searchSeries("nothing anyone knows zzq")).rejects.toThrow();
});

// ---------- saved covers, for the browser's lists ----------

test("saved covers by AniList or MangaBaka id", async () => {
  al = "down";
  await lookedUp();
  expect(await savedCoversByIds([ANILIST_ID], [])).toEqual({
    [`al:${ANILIST_ID}`]: MU_COVER,
    [`mb:${BAKA_ID}`]: MU_COVER,
  });
  expect(await savedCoversByIds([], [BAKA_ID])).toMatchObject({
    [`mb:${BAKA_ID}`]: MU_COVER,
  });
  expect(await savedCoversByIds([1], [2])).toEqual({});
  expect(await savedCoversByIds([], [])).toEqual({});
});

test("the route: ids only, at most 50, kept an hour", async () => {
  al = "down";
  await lookedUp();
  const ok = await request(app).get(
    `/api/prices/series-covers?al=${ANILIST_ID},1&mb=2`,
  );
  expect(ok.status).toBe(200);
  expect(ok.headers["cache-control"]).toContain("max-age=3600");
  expect(ok.body.covers[`al:${ANILIST_ID}`]).toBe(MU_COVER);
  for (const bad of ["al=abc", "al=1;drop", `al=${"1,".repeat(50)}1`]) {
    const refused = await request(app).get(`/api/prices/series-covers?${bad}`);
    expect(refused.status).toBe(400);
  }
  const none = await request(app).get("/api/prices/series-covers");
  expect(none.body).toEqual({ covers: {} });
});

// ---------- the known list ----------

test("series without an AniList id stay apart in the known list", async () => {
  const row = (id: number, name: string) => ({
    source: "mangabaka",
    mangabakaId: id,
    anilistId: null,
    name,
    score: null,
    popularityRank: null,
    genres: [],
    description: "",
    coverUrl: null,
    siteUrl: "",
    status: null,
    volumes: null,
    altNames: [],
  });
  await prisma.seriesInfo.createMany({
    data: [
      { slug: "zzsource-one", info: row(990000301, "Zzsource One") },
      { slug: "zzsource-two", info: row(990000302, "Zzsource Two") },
    ],
  });
  const names = (await listKnownSeries()).map((s) => s.name);
  expect(names).toEqual(
    expect.arrayContaining(["Zzsource One", "Zzsource Two"]),
  );
});

test("the sitemap lists every series without an AniList id, not one of them", async () => {
  const row = (id: number, name: string) => ({
    source: "mangabaka",
    mangabakaId: id,
    anilistId: null,
    name,
  });
  await prisma.seriesInfo.createMany({
    data: [
      { slug: "zzsource-map-one", info: row(990000401, "Zzsource Map One") },
      { slug: "zzsource-map-two", info: row(990000402, "Zzsource Map Two") },
    ],
  });
  const names = (await getSitemapEntries()).series.map((s) => s.name);
  expect(names).toEqual(
    expect.arrayContaining(["Zzsource Map One", "Zzsource Map Two"]),
  );
});

test("the same number on AniList and on MangaBaka is two series' covers", async () => {
  await prisma.seriesInfo.createMany({
    data: [
      {
        slug: "zzsource-same-al",
        info: { name: "A", anilistId: 990000501, coverUrl: AL_COVER },
      },
      {
        slug: "zzsource-same-mb",
        info: {
          name: "B",
          anilistId: null,
          mangabakaId: 990000501,
          coverUrl: HC_COVER,
        },
      },
    ],
  });
  expect(await savedCoversByIds([990000501], [990000501])).toEqual({
    "al:990000501": AL_COVER,
    "mb:990000501": HC_COVER,
  });
});

test("saved covers: only each series' newest answer, never an older one's", async () => {
  al = "down";
  await lookedUp();
  // a newer answer for the same series under another name, without a cover
  await prisma.seriesInfo.create({
    data: {
      slug: "zzsource-other-name",
      info: { ...(await saved()), coverUrl: null },
      fetchedAt: new Date(Date.now() + 60_000),
    },
  });
  expect(await savedCoversByIds([ANILIST_ID], [])).toEqual({});
});
