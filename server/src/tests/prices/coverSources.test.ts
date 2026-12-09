// The cover and blurb sources under prices/seriesSources.ts: MangaUpdates'
// codes and blurbs, Hardcover's covers by ISBN and daily allowance, and which
// catalog cover addresses the server will fetch and the pages resize.
// No site is called: fetch is replaced
import { jest } from "@jest/globals";

jest.unstable_mockModule("../../util/politeFetch.js", () => ({
  politeFetch: (url: string, init: RequestInit) => globalThis.fetch(url, init),
}));
// the day's Hardcover count, kept here instead of in api_usage
const counts = new Map<string, number>();
jest.unstable_mockModule("../../models/apiAllowance.js", () => ({
  monthOf: (day: string) => `${day.slice(0, 7)}-01`,
  claimApiCall: async (provider: string, limit: number) => {
    const calls = counts.get(provider) ?? 0;
    if (calls >= limit) return false;
    counts.set(provider, calls + 1);
    return true;
  },
  // the rest are the price searches': never reached here
  releaseApiCall: async () => {},
  anyCallsLeft: async () => true,
  recordSearch: async () => {},
  markApiSpent: async () => {},
}));
const config = (await import("../../config/config.js")).default;
const { muSeriesIdOf, plainBlurb, getCoverAndBlurb } =
  await import("../../prices/sources/mangaUpdates.js");
const { hardcoverEditionCovers, forgetHardcoverPause } =
  await import("../../prices/sources/hardcover.js");
const { catalogSources } = await import("../../prices/sources/covers.js");
const { coverChoices, isOwnPick } =
  await import("../../../../client/src/lib/coverSizes.js");

const realFetch = globalThis.fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

// ---------- MangaUpdates ----------

test("a MangaUpdates code is its series number in base 36", () => {
  // Vagabond, checked against MangaUpdates itself (2026-12-01)
  expect(muSeriesIdOf("su6blie")).toBe(62774509478);
  expect(muSeriesIdOf("not a code!")).toBeNull();
  expect(muSeriesIdOf("")).toBeNull();
});

test("a blurb reads as plain text", () => {
  expect(plainBlurb("From Viz:  \nAt seventeen years of age...")).toBe(
    "At seventeen years of age...",
  );
  expect(
    plainBlurb("A <b>bold</b> start.<br>Next line [i]tilted[/i] **strong**"),
  ).toBe("A bold start.\nNext line tilted strong");
  expect(plainBlurb("The story. (Source: Yen Press)")).toBe("The story.");
  expect(plainBlurb("The story.\n\nNotes: includes an extra")).toBe(
    "The story.",
  );
  expect(plainBlurb(null)).toBe("");
  expect(plainBlurb("x".repeat(2000))).toHaveLength(1500);
});

test("by code it asks for the record straight away", async () => {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string | URL) => {
    asked.push(String(url));
    return json({
      image: { url: { original: "https://cdn.mangaupdates.com/image/i1.png" } },
      description: "A story.",
    });
  }) as typeof fetch;
  expect(
    await getCoverAndBlurb({ code: "su6blie", names: ["Vagabond"] }),
  ).toEqual({
    coverUrl: "https://cdn.mangaupdates.com/image/i1.png",
    description: "A story.",
  });
  expect(asked).toEqual(["https://api.mangaupdates.com/v1/series/62774509478"]);
});

test("by name only a hit under one of its names counts", async () => {
  globalThis.fetch = (async (url: string | URL) =>
    String(url).includes("/search")
      ? json({
          results: [
            {
              record: {
                series_id: 5,
                title: "Vagabond Anthology",
                type: "Manga",
              },
            },
          ],
        })
      : json({})) as typeof fetch;
  expect(await getCoverAndBlurb({ names: ["Vagabond"] })).toBeNull();
  // no names, no code: nothing asked
  expect(await getCoverAndBlurb({ names: [] })).toBeNull();
});

test("an old code (merged series, 404): searched for by name instead", async () => {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string | URL) => {
    const u = String(url);
    asked.push(u.includes("/search") ? "search" : "series");
    if (u.endsWith("/62774509478")) return json({}, 404);
    if (u.includes("/search"))
      return json({
        results: [
          { record: { series_id: 5, title: "Vagabond", type: "Manga" } },
        ],
      });
    return json({
      image: { url: { original: "https://cdn.mangaupdates.com/image/i5.png" } },
      description: "Found by name.",
    });
  }) as typeof fetch;
  expect(
    await getCoverAndBlurb({ code: "su6blie", names: ["Vagabond"] }),
  ).toMatchObject({ description: "Found by name." });
  expect(asked).toEqual(["series", "search", "series"]);
});

test("MangaUpdates down: it throws, so the next source is asked", async () => {
  globalThis.fetch = (async () => json({}, 503)) as typeof fetch;
  await expect(
    getCoverAndBlurb({ code: "su6blie", names: [] }),
  ).rejects.toThrow("503");
});

// ---------- Hardcover ----------

const ISBN = (n: number) => `979000000${String(n).padStart(4, "0")}`;
const hardcoverSite = (asked: { isbns: string[]; auth: string | null }[]) =>
  (async (_url: string | URL, init?: RequestInit) => {
    const { query, variables } = JSON.parse(String(init?.body)) as {
      query: string;
      variables: { isbns: string[] };
    };
    // by ISBN, never by name
    expect(query).toContain("isbn_13");
    expect(query).not.toContain("search(");
    asked.push({
      isbns: variables.isbns,
      auth: new Headers(init?.headers).get("authorization"),
    });
    return json({
      data: {
        editions: variables.isbns
          // it has a picture of the even ones
          .filter((isbn) => Number(isbn.slice(-1)) % 2 === 0)
          .map((isbn) => ({
            isbn_13: isbn,
            image: { url: `https://assets.hardcover.app/e/${isbn}.jpg` },
          })),
      },
    });
  }) as typeof fetch;

beforeEach(() => {
  forgetHardcoverPause();
  counts.clear();
  config.HARDCOVER_TOKEN = "test-token";
});

test("Hardcover: each ISBN's cover, or none, with our key sent", async () => {
  const asked: { isbns: string[]; auth: string | null }[] = [];
  globalThis.fetch = hardcoverSite(asked);
  const covers = await hardcoverEditionCovers([ISBN(1), ISBN(2)]);
  expect(covers.get(ISBN(1))).toBeNull();
  expect(covers.get(ISBN(2))).toEqual({
    url: `https://assets.hardcover.app/e/${ISBN(2)}.jpg`,
    width: null,
  });
  expect(asked).toHaveLength(1);
  expect(asked[0]!.auth).toBe("Bearer test-token");
});

test("Hardcover: 50 ISBNs a call", async () => {
  const asked: { isbns: string[]; auth: string | null }[] = [];
  globalThis.fetch = hardcoverSite(asked);
  const isbns = Array.from({ length: 120 }, (_, i) => ISBN(i));
  const covers = await hardcoverEditionCovers(isbns);
  expect(asked.map((a) => a.isbns.length)).toEqual([50, 50, 20]);
  expect(covers.size).toBe(120);
});

test("Hardcover: no key, or nothing to ask, no call", async () => {
  const asked: { isbns: string[]; auth: string | null }[] = [];
  globalThis.fetch = hardcoverSite(asked);
  expect((await hardcoverEditionCovers([])).size).toBe(0);
  config.HARDCOVER_TOKEN = undefined;
  expect((await hardcoverEditionCovers([ISBN(2)])).size).toBe(0);
  expect(asked).toHaveLength(0);
});

test("Hardcover: the day's allowance is kept to", async () => {
  const asked: { isbns: string[]; auth: string | null }[] = [];
  globalThis.fetch = hardcoverSite(asked);
  // 4,500 calls a day: the 4,501st isn't asked
  for (let i = 0; i < 4500; i++) await hardcoverEditionCovers([ISBN(2)]);
  expect(asked).toHaveLength(4500);
  expect((await hardcoverEditionCovers([ISBN(2)])).size).toBe(0);
  expect(asked).toHaveLength(4500);
});

test("Hardcover: the allowance runs out mid-list, what was answered stands", async () => {
  const asked: { isbns: string[]; auth: string | null }[] = [];
  globalThis.fetch = hardcoverSite(asked);
  const day = new Date().toISOString().slice(0, 10);
  counts.set(`hardcover:${day}`, 4499);
  const isbns = Array.from({ length: 60 }, (_, i) => ISBN(i));
  const covers = await hardcoverEditionCovers(isbns);
  // the first 50 answered, the last 10 not asked
  expect(covers.size).toBe(50);
  expect(covers.has(ISBN(55))).toBe(false);
});

test("Hardcover: a thumbnail's width comes with it", async () => {
  globalThis.fetch = (async () =>
    json({
      data: {
        editions: [
          {
            isbn_13: ISBN(2),
            image: { url: "https://assets.hardcover.app/e/2.jpg", width: 128 },
          },
        ],
      },
    })) as typeof fetch;
  expect((await hardcoverEditionCovers([ISBN(2)])).get(ISBN(2))).toEqual({
    url: "https://assets.hardcover.app/e/2.jpg",
    width: 128,
  });
});

test("Hardcover: an error answer throws, so the next source is asked", async () => {
  globalThis.fetch = (async () =>
    json({ errors: [{ message: "invalid_token" }] })) as typeof fetch;
  await expect(hardcoverEditionCovers([ISBN(2)])).rejects.toThrow(
    "invalid_token",
  );
  forgetHardcoverPause();
  globalThis.fetch = (async () => json({}, 401)) as typeof fetch;
  await expect(hardcoverEditionCovers([ISBN(2)])).rejects.toThrow("401");
});

test("Hardcover: after a failure, left alone five minutes", async () => {
  globalThis.fetch = (async () => json({}, 503)) as typeof fetch;
  await expect(hardcoverEditionCovers([ISBN(2)])).rejects.toThrow("503");
  const asked: { isbns: string[]; auth: string | null }[] = [];
  globalThis.fetch = hardcoverSite(asked);
  expect((await hardcoverEditionCovers([ISBN(2)])).size).toBe(0);
  expect(asked).toHaveLength(0);
  const clock = jest
    .spyOn(Date, "now")
    .mockReturnValue(Date.now() + 5 * 60_000 + 1);
  try {
    expect((await hardcoverEditionCovers([ISBN(2)])).size).toBe(1);
  } finally {
    clock.mockRestore();
  }
});

// ---------- which cover addresses are fetched ----------

const AL =
  "https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx1.jpg";
const MU = "https://cdn.mangaupdates.com/image/i426098.png";
const HC = "https://assets.hardcover.app/edition/30577584/cover.jpeg";

test("the server fetches the catalogs' covers, and nothing else", () => {
  expect(catalogSources(AL, 480)).toEqual([AL]);
  expect(catalogSources(MU, 220)).toEqual([MU]);
  expect(catalogSources(HC, 220)).toEqual([HC]);
  for (const elsewhere of [
    "https://cdn.mangaupdates.com.evil.test/image/i1.png",
    "https://cdn.mangaupdates.com/image/i1.png?x=1",
    "http://cdn.mangaupdates.com/image/i1.png",
    "https://assets.hardcover.app/../secret",
    "https://example.test/cover.jpg",
    "https://images.mangabaka.dev/8/1/3/4",
  ])
    expect(catalogSources(elsewhere, 220)).toEqual([]);
});

test("a catalog's cover is resized by the server, not taken as their own", () => {
  for (const url of [AL, MU, HC]) {
    expect(isOwnPick(url)).toBe(false);
    const choices = coverChoices(url, { name: "Vagabond" });
    expect(choices).toHaveLength(4);
    expect(choices[0]!.url).toContain(
      `u=${encodeURIComponent(url)}`.replace(/%20/g, "+"),
    );
  }
  // a link they pasted themselves stays theirs
  expect(isOwnPick("https://example.test/mine.jpg")).toBe(true);
});

// a Japanese volume's MangaDex cover (New's In Japan cards): resized by the
// server, which fetches it; the browser never asks MangaDex itself
test("a MangaDex volume cover comes through the server, nothing else of MangaDex's", () => {
  const cover =
    "https://uploads.mangadex.org/covers/1044287a-73df-48d0-b0b2-5327f32dd651/652be5e8-3353-47f3-8c7c-13c96f30e50c.jpg.256.jpg";
  expect(catalogSources(cover, 220)).toEqual([cover]);
  expect(
    catalogSources("https://uploads.mangadex.org/data/x/y.jpg", 220),
  ).toEqual([]);
  expect(
    catalogSources("https://mangadex.org/covers/a/b.jpg.256.jpg", 220),
  ).toEqual([]);
  expect(coverChoices(cover)[0]!.url).toMatch(
    /^\/api\/prices\/cover\/series\?u=https%3A%2F%2Fuploads\.mangadex\.org/,
  );
});
