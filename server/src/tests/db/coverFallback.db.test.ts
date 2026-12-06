// An edition's cover when Open Library has none (prices/sources/covers.ts
// fallbackCover): Hardcover's by ISBN first, gathered into one call, then
// Google Books'; a Hardcover thumbnail only when Google has none. And a
// series page's covers asked of Hardcover in one go (warmHardcoverCovers),
// a dead or misshapen one forgotten (forgetFallbackCover), and the
// publisher check reading a Hardcover picture as none (coverlessOf). A
// real database, fake sites: nothing is called
import { jest } from "@jest/globals";

jest.unstable_mockModule("../../util/politeFetch.js", () => ({
  politeFetch: (url: string, init: RequestInit) => globalThis.fetch(url, init),
}));
const config = (await import("../../config/config.js")).default;
const {
  fallbackCover,
  forgetFallbackCover,
  warmHardcoverCovers,
  isGoogleCover,
  forgetThumbnails,
} = await import("../../prices/sources/covers.js");
const { forgetHardcoverPause } =
  await import("../../prices/sources/hardcover.js");
const { coverlessOf } = await import("../../models/coversAndSitemap.js");
const { closeDb, prisma } = await import("./testDb.js");
const { default: request } = await import("supertest");
const { app } = await import("../../app.js");
const { default: sharp } = await import("sharp");

// pictures the fake image hosts send: a cover (taller than wide, not a
// blank page) and a photo of the book lying down (wider than tall)
const picture = (width: number, height: number) =>
  sharp(
    Buffer.from(
      Array.from({ length: width * height * 3 }, (_, i) => (i * 37) % 251),
    ),
    { raw: { width, height, channels: 3 } },
  )
    .png()
    .toBuffer();
const COVER = await picture(300, 450);
const BOOK_PHOTO = await picture(450, 300);
let hardcoverPicture: Buffer | "gone" = COVER;

// ISBNs no real book has
const A = "9790000000011";
const B = "9790000000028";
const C = "9790000000035";
const OURS = [A, B, C];
const HC = (isbn: string) =>
  `https://assets.hardcover.app/edition/${isbn}/cover.jpg`;
const GOOGLE_THUMB = "http://books.google.com/books/content?id=x&edge=curl";

// what each fake knows (an address, or one with its width), and what was
// asked of each
type Known = string | { url: string; width: number };
let hardcover: Record<string, Known> | "down" = {};
let google: string | null = null;
// Google answering with an error (out of quota, down)
let googleDown = false;
let hardcoverCalls: string[][] = [];
let googleCalls = 0;
const realFetch = globalThis.fetch;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

beforeEach(async () => {
  await prisma.editionCover.deleteMany({ where: { isbn13: { in: OURS } } });
  await prisma.trustedBook.deleteMany({ where: { isbn13: { in: OURS } } });
  // today's Google cover lookups, counted afresh
  await prisma.apiUsage.deleteMany({
    where: {
      OR: [
        { provider: { startsWith: "gbcover:" } },
        { provider: { startsWith: "hardcover:" } },
      ],
    },
  });
  hardcover = {};
  google = null;
  googleDown = false;
  hardcoverCalls = [];
  googleCalls = 0;
  config.HARDCOVER_TOKEN = "test-token";
  forgetHardcoverPause();
  forgetThumbnails();
  hardcoverPicture = COVER;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    if (u.includes("api.hardcover.app")) {
      const { variables } = JSON.parse(String(init?.body)) as {
        variables: { isbns: string[] };
      };
      hardcoverCalls.push(variables.isbns);
      if (hardcover === "down") return json({}, 500);
      const known = hardcover;
      return json({
        data: {
          editions: variables.isbns
            .filter((i) => known[i])
            .map((i) => {
              const k = known[i]!;
              return {
                isbn_13: i,
                image: typeof k === "string" ? { url: k } : k,
              };
            }),
        },
      });
    }
    // the pictures themselves
    if (u.startsWith("https://assets.hardcover.app/"))
      return hardcoverPicture === "gone"
        ? new Response("", { status: 404 })
        : new Response(new Uint8Array(hardcoverPicture), {
            headers: { "content-type": "image/png" },
          });
    if (u.startsWith("https://books.google.com/books/content"))
      return new Response(new Uint8Array(COVER), {
        headers: { "content-type": "image/png" },
      });
    if (u.includes("googleapis.com/books")) {
      googleCalls++;
      if (googleDown) return json({}, 503);
      return json(
        google
          ? { items: [{ volumeInfo: { imageLinks: { thumbnail: google } } }] }
          : {},
      );
    }
    throw new Error(`unexpected call: ${u}`);
  }) as typeof fetch;
});
afterAll(async () => {
  globalThis.fetch = realFetch;
  config.HARDCOVER_TOKEN = undefined;
  await prisma.editionCover.deleteMany({ where: { isbn13: { in: OURS } } });
  await prisma.trustedBook.deleteMany({ where: { isbn13: { in: OURS } } });
  await closeDb();
});

const row = (isbn13: string) =>
  prisma.editionCover.findUnique({ where: { isbn13 } });
// Open Library has none for it
const noneOnOpenLibrary = (isbn13: string, more = {}) =>
  prisma.editionCover.create({ data: { isbn13, coverId: null, ...more } });
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

test("Hardcover's cover by ISBN, saved; Google not asked", async () => {
  await noneOnOpenLibrary(A);
  hardcover = { [A]: HC(A) };
  expect(await fallbackCover(A)).toBe(HC(A));
  expect(googleCalls).toBe(0);
  expect(await row(A)).toMatchObject({ fallbackUrl: HC(A) });
  // the next time: saved, nobody asked
  hardcoverCalls = [];
  expect(await fallbackCover(A)).toBe(HC(A));
  expect(hardcoverCalls).toEqual([]);
});

test("a page's covers asked together go to Hardcover in one call", async () => {
  for (const isbn of OURS) await noneOnOpenLibrary(isbn);
  hardcover = { [A]: HC(A), [C]: HC(C) };
  const answers = await Promise.all(OURS.map((isbn) => fallbackCover(isbn)));
  expect(answers[0]).toBe(HC(A));
  expect(answers[2]).toBe(HC(C));
  expect(hardcoverCalls).toEqual([OURS]);
});

test("Hardcover has none: Google's, as before; Hardcover's none kept", async () => {
  await noneOnOpenLibrary(B);
  google = GOOGLE_THUMB;
  const found = await fallbackCover(B);
  expect(found).toMatch(/^https:\/\/books\.google\.com\/.*fife=/);
  expect(isGoogleCover(found!)).toBe(true);
  expect((await row(B))?.hardcoverCheckedAt).not.toBeNull();
});

test("Hardcover down: Google's, and Hardcover is asked again next time", async () => {
  await noneOnOpenLibrary(B);
  hardcover = "down";
  google = GOOGLE_THUMB;
  expect(await fallbackCover(B)).toMatch(/books\.google\.com/);
  expect((await row(B))?.hardcoverCheckedAt ?? null).toBeNull();
});

test("Hardcover down and Google has none: not known, so not kept as 'none'", async () => {
  await noneOnOpenLibrary(B);
  hardcover = "down";
  expect(await fallbackCover(B)).toBeUndefined();
});

test("Hardcover down: left alone five minutes, Google asked meanwhile", async () => {
  await noneOnOpenLibrary(A);
  await noneOnOpenLibrary(B);
  hardcover = "down";
  google = GOOGLE_THUMB;
  await fallbackCover(A);
  expect(hardcoverCalls).toHaveLength(1);
  hardcover = { [B]: HC(B) };
  expect(await fallbackCover(B)).toMatch(/books\.google\.com/);
  expect(hardcoverCalls).toHaveLength(1);
});

test("neither has one: none", async () => {
  expect(await fallbackCover(B)).toBeNull();
  expect(await row(B)).toMatchObject({ fallbackUrl: null });
});

test("Google said none before Hardcover was asked: Hardcover is asked once", async () => {
  await noneOnOpenLibrary(A, { fallbackCheckedAt: daysAgo(2) });
  hardcover = { [A]: HC(A) };
  expect(await fallbackCover(A)).toBe(HC(A));
  expect(googleCalls).toBe(0);
});

test("Hardcover said none lately: not asked again for 30 days", async () => {
  await noneOnOpenLibrary(A, {
    hardcoverCheckedAt: daysAgo(2),
    fallbackCheckedAt: daysAgo(2),
  });
  hardcover = { [A]: HC(A) };
  expect(await fallbackCover(A)).toBeNull();
  expect(hardcoverCalls).toEqual([]);
  // a month on: asked again
  await prisma.editionCover.update({
    where: { isbn13: A },
    data: { hardcoverCheckedAt: daysAgo(31) },
  });
  expect(await fallbackCover(A)).toBe(HC(A));
});

test("only what's saved when not asking (a crawler, a list)", async () => {
  hardcover = { [A]: HC(A) };
  expect(await fallbackCover(A, { ask: false })).toBeUndefined();
  await noneOnOpenLibrary(A, { fallbackCheckedAt: daysAgo(1) });
  // Google said none, Hardcover not asked yet: not known
  expect(await fallbackCover(A, { ask: false })).toBeUndefined();
  await prisma.editionCover.update({
    where: { isbn13: A },
    data: { hardcoverCheckedAt: daysAgo(1) },
  });
  expect(await fallbackCover(A, { ask: false })).toBeNull();
  expect(hardcoverCalls).toEqual([]);
  expect(googleCalls).toBe(0);
});

test("no Hardcover key: Google alone, as before", async () => {
  config.HARDCOVER_TOKEN = undefined;
  google = GOOGLE_THUMB;
  expect(await fallbackCover(B)).toMatch(/books\.google\.com/);
  expect(hardcoverCalls).toEqual([]);
  // and when not asking, Google's "none" is enough to know
  await noneOnOpenLibrary(C, { fallbackCheckedAt: daysAgo(1) });
  expect(await fallbackCover(C, { ask: false })).toBeNull();
});

test("a Hardcover cover in a shape the cover route can't send isn't taken", async () => {
  await noneOnOpenLibrary(A);
  hardcover = { [A]: "https://assets.hardcover.app/edition/1/cover.gif" };
  google = GOOGLE_THUMB;
  expect(await fallbackCover(A)).toMatch(/books\.google\.com/);
});

test("Open Library not asked yet: Hardcover waits for its row", async () => {
  hardcover = { [A]: HC(A) };
  google = GOOGLE_THUMB;
  // Google's, as before Hardcover; Hardcover never asked to then lose
  // its answer
  expect(await fallbackCover(A)).toMatch(/books\.google\.com/);
  expect(hardcoverCalls).toEqual([]);
});

test("a Hardcover thumbnail: Google's when it has one, else the thumbnail", async () => {
  await noneOnOpenLibrary(A);
  await noneOnOpenLibrary(B);
  hardcover = {
    [A]: { url: HC(A), width: 128 },
    [B]: { url: HC(B), width: 128 },
  };
  google = GOOGLE_THUMB;
  expect(await fallbackCover(A)).toMatch(/books\.google\.com/);
  expect((await row(A))?.fallbackUrl).toMatch(/books\.google\.com/);
  google = null;
  expect(await fallbackCover(B)).toBe(HC(B));
  expect(await row(B)).toMatchObject({ fallbackUrl: HC(B) });
  // a full-size one: taken at once
  await noneOnOpenLibrary(C);
  hardcover = { [C]: { url: HC(C), width: 600 } };
  googleCalls = 0;
  expect(await fallbackCover(C)).toBe(HC(C));
  expect(googleCalls).toBe(0);
});

test("a thumbnail on a day Google can't be asked: shown, but never kept as the cover", async () => {
  await noneOnOpenLibrary(A);
  hardcover = { [A]: { url: HC(A), width: 128 } };
  googleDown = true;
  expect(await fallbackCover(A)).toBe(HC(A));
  expect((await row(A))?.fallbackUrl).toBeNull();
  // Google is back: its sharper cover, not the thumbnail
  googleDown = false;
  google = GOOGLE_THUMB;
  expect(await fallbackCover(A)).toMatch(/books\.google\.com/);
  expect((await row(A))?.fallbackUrl).toMatch(/books\.google\.com/);
});

test("a Hardcover picture turned down is never saved again", async () => {
  await noneOnOpenLibrary(A, {
    fallbackUrl: HC(A),
    hardcoverCheckedAt: new Date(),
  });
  await forgetFallbackCover(A, HC(A));
  expect((await row(A))?.hardcoverRejectedUrl).toBe(HC(A));
  // a month on, Hardcover still has the same one: none, Google asked
  await prisma.editionCover.update({
    where: { isbn13: A },
    data: { hardcoverCheckedAt: daysAgo(40), fallbackCheckedAt: daysAgo(40) },
  });
  hardcover = { [A]: { url: HC(A), width: 600 } };
  expect(await fallbackCover(A)).toBeNull();
  expect((await row(A))?.fallbackUrl).toBeNull();
  expect(googleCalls).toBe(1);
});

test("a dead or misshapen Hardcover picture is forgotten; Hardcover not asked again soon", async () => {
  await noneOnOpenLibrary(A, {
    fallbackUrl: HC(A),
    hardcoverCheckedAt: new Date(),
  });
  // another address saved since: left alone
  await forgetFallbackCover(A, HC(B));
  expect((await row(A))?.fallbackUrl).toBe(HC(A));
  await forgetFallbackCover(A, HC(A));
  expect((await row(A))?.fallbackUrl).toBeNull();
  // so Google is asked next, not Hardcover
  google = GOOGLE_THUMB;
  expect(await fallbackCover(A)).toMatch(/books\.google\.com/);
  expect(hardcoverCalls).toEqual([]);
});

test("the publisher check reads a Hardcover picture as no cover", async () => {
  await prisma.editionCover.createMany({
    data: [
      { isbn13: A, coverId: null, fallbackUrl: HC(A) },
      { isbn13: B, coverId: null, fallbackUrl: "https://books.google.com/x" },
      { isbn13: C, coverId: null },
    ],
  });
  expect([...(await coverlessOf(OURS))].sort()).toEqual([C]);
  expect([...(await coverlessOf(OURS, { butHardcover: true }))].sort()).toEqual(
    [A, C],
  );
});

test("Hardcover's calls are counted in api_usage, shared by every process", async () => {
  await noneOnOpenLibrary(A);
  hardcover = { [A]: HC(A) };
  await fallbackCover(A);
  const day = new Date().toISOString().slice(0, 10);
  expect(
    await prisma.apiUsage.findFirst({
      where: { provider: `hardcover:${day}` },
    }),
  ).toMatchObject({ calls: 1 });
});

test("Google's none never wipes a cover Hardcover gave meanwhile", async () => {
  // a page asked while Hardcover was down; the series page's batch then
  // saved Hardcover's cover before Google answered "none"
  await noneOnOpenLibrary(A);
  hardcover = "down";
  const realFetchNow = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    if (String(url).includes("googleapis.com/books"))
      await prisma.editionCover.update({
        where: { isbn13: A },
        data: { fallbackUrl: HC(A), hardcoverCheckedAt: new Date() },
      });
    return realFetchNow(url, init);
  }) as typeof fetch;
  await fallbackCover(A);
  expect(await row(A)).toMatchObject({ fallbackUrl: HC(A) });
});

test("a series page's volumes: the ones without a cover, in one call", async () => {
  await prisma.editionCover.createMany({
    data: [
      { isbn13: A, coverId: null },
      // Open Library has this one: not asked
      { isbn13: B, coverId: 12345 },
      { isbn13: C, coverId: null },
    ],
  });
  hardcover = { [A]: HC(A) };
  await warmHardcoverCovers(OURS);
  expect(hardcoverCalls).toEqual([[A, C]]);
  expect(await row(A)).toMatchObject({ fallbackUrl: HC(A) });
  expect((await row(C))?.hardcoverCheckedAt).not.toBeNull();
  // asked lately: not again
  hardcoverCalls = [];
  await warmHardcoverCovers(OURS);
  expect(hardcoverCalls).toEqual([]);
  // and Google is never asked by it
  expect(googleCalls).toBe(0);
});

test("a series page and its covers at once: each asked once, in one call", async () => {
  await prisma.editionCover.createMany({
    data: OURS.map((isbn13) => ({ isbn13, coverId: null })),
  });
  hardcover = { [A]: HC(A), [B]: HC(B) };
  google = null;
  await Promise.all([
    warmHardcoverCovers(OURS),
    fallbackCover(A),
    fallbackCover(B),
  ]);
  expect(hardcoverCalls).toEqual([OURS]);
});

test("the warm-up keeps no thumbnail: the cover route weighs it against Google", async () => {
  await noneOnOpenLibrary(A);
  hardcover = { [A]: { url: HC(A), width: 128 } };
  await warmHardcoverCovers([A]);
  expect(await row(A)).toMatchObject({
    fallbackUrl: null,
    hardcoverCheckedAt: null,
  });
});

test("no Hardcover key: a series page asks nothing more", async () => {
  config.HARDCOVER_TOKEN = undefined;
  await noneOnOpenLibrary(A);
  await warmHardcoverCovers([A]);
  expect(hardcoverCalls).toEqual([]);
});

test("a thumbnail found by a series page isn't asked about again", async () => {
  await noneOnOpenLibrary(A);
  hardcover = { [A]: { url: HC(A), width: 128 } };
  await warmHardcoverCovers([A]);
  await warmHardcoverCovers([A]);
  expect(hardcoverCalls).toEqual([[A]]);
  // the cover route uses it without asking: Google first, then it
  google = null;
  expect(await fallbackCover(A)).toBe(HC(A));
  expect(hardcoverCalls).toEqual([[A]]);
});

// ---------- the cover route ----------

const coverOf = (isbn: string) =>
  request(app).get(`/api/prices/cover/${isbn}?w=220`).buffer(true);

test("the route: a Hardcover cover is sent, resized", async () => {
  await noneOnOpenLibrary(A, {
    fallbackUrl: HC(A),
    hardcoverCheckedAt: new Date(),
  });
  const res = await coverOf(A);
  expect(res.status).toBe(200);
  expect(res.headers["content-type"]).toBe("image/webp");
});

test("the route: a photo of the book from Hardcover, Google's cover sent instead", async () => {
  await noneOnOpenLibrary(A, {
    fallbackUrl: HC(A),
    hardcoverCheckedAt: new Date(),
  });
  hardcoverPicture = BOOK_PHOTO;
  google = GOOGLE_THUMB;
  const res = await coverOf(A);
  expect(res.status).toBe(200);
  expect(googleCalls).toBe(1);
  expect((await row(A))?.fallbackUrl).toMatch(/books\.google\.com/);
});

test("the route: a Hardcover picture gone and Google has none, no cover", async () => {
  await noneOnOpenLibrary(A, {
    fallbackUrl: HC(A),
    hardcoverCheckedAt: new Date(),
  });
  hardcoverPicture = "gone";
  const res = await coverOf(A);
  expect(res.status).toBe(404);
  expect((await row(A))?.fallbackUrl).toBeNull();
});

// the publisher's own picture, through PRH (the release fill saved it on a
// trusted book once PRH said it has one)
const PRH_COVER = (isbn: string) =>
  `https://images.penguinrandomhouse.com/cover/${isbn}`;
const prhBook = (isbn13: string) =>
  prisma.trustedBook.create({
    data: {
      isbn13,
      source: "prh",
      trust: 1,
      series: "Zz Cover Series",
      seriesKey: "zz cover series",
      kind: "single",
      volume: 1,
      title: "Zz Cover Series, Vol. 1",
      coverUrl: PRH_COVER(isbn13),
    },
  });

test("PRH's cover after Hardcover's, before Google's; a crawler gets it too", async () => {
  await noneOnOpenLibrary(A);
  await prhBook(A);
  google = GOOGLE_THUMB;
  expect(await fallbackCover(A)).toBe(PRH_COVER(A));
  expect(googleCalls).toBe(0);
  expect(await fallbackCover(A, { ask: false })).toBe(PRH_COVER(A));
  // Hardcover's comes first
  await noneOnOpenLibrary(B);
  await prhBook(B);
  hardcover = { [B]: HC(B) };
  expect(await fallbackCover(B)).toBe(HC(B));
});

test("a PRH picture turned down isn't offered again", async () => {
  await noneOnOpenLibrary(A);
  await prhBook(A);
  await forgetFallbackCover(A, PRH_COVER(A));
  google = GOOGLE_THUMB;
  expect(await fallbackCover(A)).toMatch(/books\.google\.com/);
});
