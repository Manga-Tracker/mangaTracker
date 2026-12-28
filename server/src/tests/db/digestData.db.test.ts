// What one reader's weekly email would say, gathered from a real database
// (src/digest/digestData.ts): their shelf's saved volume lists and edition
// lines, their To buy list's prices on file, less what they've been told.
import { applySetting } from "../../owner/siteSettings.js";
import { digestFor, newsFor } from "../../digest/digestData.js";
import { editionsKey } from "../../prices/editionSource.js";
import { slugify } from "../../prices/stores/match.js";
import { volumesKey } from "../../prices/volumesKey.js";
import userQueries from "../../models/userQueries.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const DAY = 24 * 60 * 60 * 1000;
const now = new Date();
const day = (offset: number) =>
  new Date(now.getTime() + offset * DAY).toISOString().slice(0, 10);

const SINGLES = "Zzdigest Singles Manga";
const EDITION = "Zzdigest Edition Manga";
const SEEN = "Zzdigest Seen Manga";
const DROP_ISBN = "9799999990011";
const keys = [
  volumesKey(SINGLES),
  volumesKey(SEEN),
  volumesKey(EDITION),
  editionsKey(EDITION),
];

// a series whose third volume came out five days ago
const threeVolumes = (name: string, isbnStart: number) =>
  [-400, -200, -5].map((offset, i) => ({
    volume: i + 1,
    isbn13: `97999999${isbnStart + i}`.padEnd(13, "0"),
    title: `${name}, Vol. ${i + 1}`,
    published: day(offset),
  }));

async function seed(userId: number) {
  await prisma.seriesVolumes.createMany({
    data: [
      { key: volumesKey(SINGLES), volumes: threeVolumes(SINGLES, 10) },
      { key: volumesKey(SEEN), volumes: threeVolumes(SEEN, 20) },
      // VIZBIG 1 long out; VIZBIG 2 out three days ago
      {
        key: editionsKey(EDITION),
        volumes: [
          {
            key: "vizbig",
            kind: "omnibus",
            label: "VIZBIG",
            books: [
              {
                number: 1,
                volumes: [1, 2, 3],
                isbn13: "9799999990301",
                title: null,
                listed: true,
                published: day(-500),
              },
              {
                number: 2,
                volumes: [4, 5, 6],
                isbn13: "9799999990302",
                title: null,
                listed: true,
                published: day(-3),
              },
            ],
          },
        ],
      },
    ],
  });
  await prisma.manga.createMany({
    data: [
      { userId, name: SINGLES, volumesOwned: 2 },
      // collected as VIZBIG, owning its first book
      { userId, name: EDITION, volumesOwned: 3, edition: "vizbig" },
      // vol. 3 out, but they said "Seen it" to it on the site
      { userId, name: SEEN, volumesOwned: 2, seenVolume: 3 },
    ],
  });
  // on their To buy list: usually $14.99, $11.50 at Books-A-Million now
  await prisma.book.create({
    data: { isbn13: DROP_ISBN, title: "Zzdigest Drop Manga, Vol. 4" },
  });
  const old = new Date(now.getTime() - 20 * DAY);
  await prisma.priceSample.createMany({
    data: [0, 1, 2].map((i) => ({
      isbn13: DROP_ISBN,
      store: "Books-A-Million",
      source: "books-a-million",
      priceCents: 1499,
      fetchedAt: new Date(old.getTime() + i * DAY),
    })),
  });
  const lately = new Date(now.getTime() - DAY);
  await prisma.priceSample.create({
    data: {
      isbn13: DROP_ISBN,
      store: "Books-A-Million",
      source: "books-a-million",
      priceCents: 1150,
      fetchedAt: lately,
    },
  });
  await prisma.priceSourceCheck.create({
    data: { isbn13: DROP_ISBN, source: "books-a-million", checkedAt: lately },
  });
  await prisma.toBuy.create({ data: { userId, isbn13: DROP_ISBN } });
}

const clean = async () => {
  await prisma.seriesVolumes.deleteMany({ where: { key: { in: keys } } });
  await prisma.book.deleteMany({ where: { isbn13: DROP_ISBN } });
};

let userId: number;
beforeEach(async () => {
  // prices are in the email only with a postal address set
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
  await emptyDb();
  await clean();
  userId = (await userQueries.addUser("digest", "a long password"))!;
  await seed(userId);
});
afterAll(async () => {
  await clean();
  await closeDb();
});

const user = async () =>
  prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, prefs: true },
  });

test("a reader's news: a volume out, an edition's book out, a price drop", async () => {
  const digest = await digestFor(await user(), now);
  expect(digest.out.map((i) => `${i.series} ${i.book}`).sort()).toEqual([
    `${EDITION} VIZBIG 2`,
    `${SINGLES} Vol. 3`,
  ]);
  expect(digest.soon).toEqual([]);
  expect(digest.drops).toEqual([
    expect.objectContaining({
      isbn13: DROP_ISBN,
      cents: 1150,
      // what shops asked at each look, this one's too
      usualCents: 1412,
      store: "Books-A-Million",
    }),
  ]);
});

test("what they've been told already isn't told again", async () => {
  const first = await digestFor(await user(), now);
  await prisma.digestItem.createMany({
    data: [...first.out, ...first.drops].map((i) => ({
      userId,
      item: i.key,
      sentAt: now,
    })),
  });
  const again = await digestFor(await user(), now);
  expect([again.out, again.soon, again.drops]).toEqual([[], [], []]);
});

test("release checks switched off: only prices, never releases", async () => {
  await userQueries.updatePrefs(userId, { releaseChecks: "off" });
  const digest = await digestFor(await user(), now);
  expect(digest.out).toEqual([]);
  expect(digest.drops).toHaveLength(1);
});

test("a reader in Canada: Canadian prices, and none on file is no drop", async () => {
  await userQueries.updatePrefs(userId, { country: "ca" });
  const digest = await digestFor(await user(), now);
  expect(digest.drops).toEqual([]);
  expect(digest.out).toHaveLength(2);
});

test("the next volume of a series on their shelf is watched for a drop too", async () => {
  // Singles: owns 1-2, vol. 3 out (not on their To buy list)
  const next = "9799999912000";
  await prisma.book.upsert({
    where: { isbn13: next },
    create: { isbn13: next, title: `${SINGLES}, Vol. 3` },
    update: {},
  });
  const old = new Date(now.getTime() - 20 * DAY);
  await prisma.priceSample.createMany({
    data: [0, 1, 2].map((i) => ({
      isbn13: next,
      store: "Amazon",
      source: "amazon",
      priceCents: 1299,
      fetchedAt: new Date(old.getTime() + i * DAY),
    })),
  });
  const lately = new Date(now.getTime() - DAY);
  await prisma.priceSample.create({
    data: {
      isbn13: next,
      store: "Amazon",
      source: "amazon",
      priceCents: 899,
      fetchedAt: lately,
    },
  });
  await prisma.priceSourceCheck.create({
    data: { isbn13: next, source: "amazon", checkedAt: lately },
  });
  try {
    // the alerts hear of the drop
    const { news } = await newsFor(await user(), now);
    expect(news.drops).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ isbn13: next, cents: 899, usualCents: 1199 }),
        expect.objectContaining({ isbn13: DROP_ISBN }),
      ]),
    );
    // the email names vol. 3 once, as out (its line goes to its prices),
    // not as a drop too
    const digest = await digestFor(await user(), now);
    expect(digest.out.some((i) => i.isbn13 === next)).toBe(true);
    expect(digest.drops.map((d) => d.isbn13)).toEqual([DROP_ISBN]);
    // told as out: next week its drop is news
    await prisma.digestItem.createMany({
      data: digest.out.map((i) => ({ userId, item: i.key, sentAt: now })),
    });
    const later = await digestFor(await user(), now);
    expect(later.drops.map((d) => d.isbn13)).toContain(next);
  } finally {
    await prisma.book.deleteMany({ where: { isbn13: next } });
  }
});

test("prices hidden: no one-time prices notice, kept for when they show them", async () => {
  const reader = await user();
  const hidden = await digestFor(
    { ...reader, prefs: { ...(reader.prefs as object), shelfOnly: "on" } },
    now,
  );
  expect(hidden.tellPrices).toBeUndefined();
  expect(hidden.drops).toEqual([]);
  // showing them again: the notice comes with the first prices
  expect((await digestFor(reader, now)).tellPrices).toBe(true);
});

test("no postal address: the email has the shelf's news, no prices", async () => {
  applySetting("MAILING_ADDRESS", null);
  const digest = await digestFor(await user(), now);
  expect(digest.out.length).toBeGreaterThan(0);
  expect(digest.drops).toEqual([]);
  expect(digest.targets ?? []).toEqual([]);
});

// the To buy book's prices, all looked at lately
const pricesAre = async (
  rows: { store: string; source: string; cents: number; daysAgo: number }[],
) => {
  await prisma.priceSample.deleteMany({ where: { isbn13: DROP_ISBN } });
  await prisma.priceSourceCheck.deleteMany({ where: { isbn13: DROP_ISBN } });
  for (const { store, source, cents, daysAgo } of rows) {
    const at = new Date(now.getTime() - daysAgo * DAY);
    await prisma.priceSample.create({
      data: {
        isbn13: DROP_ISBN,
        store,
        source,
        priceCents: cents,
        fetchedAt: at,
        ...(store === "eBay" && { shippingCents: 0 }),
      },
    });
    await prisma.priceSourceCheck.upsert({
      where: { isbn13_source: { isbn13: DROP_ISBN, source } },
      create: { isbn13: DROP_ISBN, source, checkedAt: at },
      update: { checkedAt: at },
    });
  }
};
const bam = { store: "Books-A-Million", source: "books-a-million" };
const ebay = { store: "eBay", source: "ebay" };

test("a dear reseller, or dear eBay copies, don't make an everyday price a drop", async () => {
  const dropsNow = async () => [
    (await digestFor(await user(), now)).drops,
    // the phone's alerts start from the same news
    (await newsFor(await user(), now, true)).alertNews.drops,
  ];
  // out of print: eBay's usual $24.30, and one reseller on Amazon
  await pricesAre([
    { ...ebay, cents: 2430, daysAgo: 1 },
    { store: "Amazon", source: "amazon", cents: 6959, daysAgo: 1 },
  ]);
  expect(await dropsNow()).toEqual([[], []]);
  // a bookstore's everyday $10, beside two dear eBay copies
  await pricesAre([
    { ...ebay, cents: 1800, daysAgo: 3 },
    { ...ebay, cents: 1800, daysAgo: 2 },
    { ...bam, cents: 1000, daysAgo: 1 },
  ]);
  expect(await dropsNow()).toEqual([[], []]);
  // an eBay copy well under what the bookstore asks is one
  await pricesAre([
    { ...bam, cents: 1200, daysAgo: 1 },
    { ...ebay, cents: 800, daysAgo: 1 },
  ]);
  expect(await dropsNow()).toEqual([
    [expect.objectContaining({ cents: 800, usualCents: 1200 })],
    [expect.objectContaining({ cents: 800, usualCents: 1200 })],
  ]);
});

// ---------- the phone alerts' own ----------
const alertNewsNow = async () =>
  (await newsFor(await user(), now, true)).alertNews;

test("alerts: a reader by the chapter hears of the volume their next chapter is in", async () => {
  await prisma.manga.deleteMany({ where: { userId } });
  await prisma.manga.create({ data: { userId, name: SINGLES, bookmark: 18 } });
  const titles = async () =>
    (await alertNewsNow()).out.map((i) => `${i.series} ${i.book}`);
  // nothing saved of where its volumes start: nothing claimed
  expect(await titles()).toEqual([]);
  const slug = slugify(SINGLES);
  const volumeStarts = [1, 2, 3, 4].map((volume) => ({
    volume,
    firstChapter: volume * 9 - 8,
  }));
  await prisma.releaseDates.create({ data: { slug, data: { volumeStarts } } });
  try {
    // ch. 18 ends vol. 2: vol. 3, just out, is next
    expect(await titles()).toEqual([`${SINGLES} Vol. 3`]);
    // the weekly email reads the shelf as it did
    expect((await digestFor(await user(), now)).out).toEqual([]);
    // reading on past it: not news
    await prisma.manga.updateMany({
      where: { userId },
      data: { bookmark: 27 },
    });
    expect(await titles()).toEqual([]);
  } finally {
    await prisma.releaseDates.deleteMany({ where: { slug } });
  }
});

test("alerts: an old cheaper copy doesn't hide a fresh drop on a shelf's next volume", async () => {
  const next = "9799999912000";
  const book = { isbn13: next, title: `${SINGLES}, Vol. 3` };
  await prisma.book.upsert({
    where: { isbn13: next },
    create: book,
    update: {},
  });
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const at = async (
    store: string,
    source: string,
    priceCents: number,
    days: number,
  ) => {
    const fetchedAt = ago(days);
    await prisma.priceSample.create({
      data: {
        isbn13: next,
        store,
        source,
        priceCents,
        fetchedAt,
      },
    });
    await prisma.priceSourceCheck.upsert({
      where: { isbn13_source: { isbn13: next, source } },
      create: { isbn13: next, source, checkedAt: fetchedAt },
      update: { checkedAt: fetchedAt },
    });
  };
  try {
    for (const days of [20, 19, 18]) await at("Amazon", "amazon", 1299, days);
    await at("Books-A-Million", "books-a-million", 850, 2);
    await at("Amazon", "amazon", 899, 0.1);
    const drops = (await alertNewsNow()).drops.filter((d) => d.isbn13 === next);
    expect(drops).toMatchObject([{ cents: 899, store: "Amazon" }]);
    // it's their shelf's, not their To buy list's
    expect(drops[0]!.toBuy).toBeUndefined();
  } finally {
    await prisma.book.deleteMany({ where: { isbn13: next } });
  }
});
