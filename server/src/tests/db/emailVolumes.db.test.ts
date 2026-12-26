// The volumes the background keeps fresh for the weekly email
// (collector/emailVolumes.ts): the ones the email itself can quote, by its
// own rule for "next", for the readers it goes to, only while emails carry
// prices. Database only: no store is asked.
import {
  emailVolumes,
  EMAIL_SERIES_PAGE,
  EMAIL_SERIES_READ_MOST,
  EMAIL_VOLUMES_PER_READER,
} from "../../collector/emailVolumes.js";
import priceQueries from "../../models/priceQueries.js";
import userQueries from "../../models/userQueries.js";
import { applySetting } from "../../owner/siteSettings.js";
import { forgetKnownVolumes } from "../../prices/service.js";
import { volumesKey } from "../../prices/volumesKey.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

const SERIES = "Zzemail Volumes Series";
const ISBN = (n: number) => `97819999920${String(n).padStart(2, "0")}`;
const LAST = 6;
// vols. 1-5 out, vol. 6 not yet
const volume = (n: number) => ({
  isbn13: ISBN(n),
  title: `${SERIES}, Vol. ${n}`,
  authors: null,
  publisher: null,
  year: 2020,
  volume: n,
  coverUrl: "",
  published: n < LAST ? "2020-01-01" : "2099-01-01",
});
const ALL = Array.from({ length: 40 }, (_, i) => ISBN(i + 1));

const clean = async () => {
  await prisma.toBuy.deleteMany({ where: { isbn13: { in: ALL } } });
  await prisma.book.deleteMany({ where: { isbn13: { in: ALL } } });
  // the series' saved list too: left behind, its volumes stay known under
  // this name, and another file's series with the same ISBNs loses them
  await prisma.seriesVolumes.deleteMany({
    where: { key: { startsWith: volumesKey(SERIES) } },
  });
};

// a reader the weekly email goes to, with this series on their shelf
async function reader(
  name: string,
  shelf: { ownedList?: number[]; readVolume?: number; byVolume?: boolean },
  extra: Record<string, unknown> = {},
) {
  const id = (await userQueries.addUser(name, "a good password"))!;
  await prisma.user.update({
    where: { id },
    data: {
      weeklyEmail: true,
      emailConfirmed: true,
      recoveryEmail: `${name}@example.com`,
      emailCode: `${name}-code`,
      ...extra,
    },
  });
  const owned = shelf.ownedList ?? [];
  await prisma.manga.create({
    data: {
      userId: id,
      name: SERIES,
      ownedList: owned,
      volumesOwned: owned.length ? Math.max(...owned) : null,
      readVolume: shelf.readVolume ?? null,
      byVolume: shelf.byVolume ?? false,
    },
  });
  return id;
}

beforeEach(async () => {
  await emptyDb();
  await clean();
  await priceQueries.saveSeriesVolumes(
    volumesKey(SERIES),
    Array.from({ length: LAST }, (_, i) => volume(i + 1)),
  );
  forgetKnownVolumes();
  for (const isbn13 of ALL)
    await prisma.book.create({ data: { isbn13, title: `Zz ${isbn13}` } });
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
});
afterEach(() => applySetting("MAILING_ADDRESS", ""));
afterAll(async () => {
  await clean();
  await closeDb();
});

test("the next volume after the ones they own", async () => {
  await reader("owner", { ownedList: [1, 2] });
  expect(await emailVolumes()).toEqual([ISBN(3)]);
});

test("no mailing address: emails carry no prices, so nothing is kept fresh", async () => {
  await reader("owner", { ownedList: [1, 2] });
  applySetting("MAILING_ADDRESS", "");
  expect(await emailVolumes()).toEqual([]);
});

// the email's own rule (digestData.ts shelfNextVolumes): one past the
// furthest they own or have read, out now
test("what's next, by the email's rule, whatever the shelf says", async () => {
  // read ahead of what they own; a gap; nothing owned; caught up; next one
  // not out yet
  const shelves = [
    { ownedList: [1], readVolume: 3, byVolume: true },
    { ownedList: [1, 3] },
    { ownedList: [] },
    { ownedList: [1, 2, 3, 4, 5] },
  ];
  for (const [i, shelf] of shelves.entries()) {
    await emptyDb();
    await reader(`r${i}`, shelf, { prefs: { trackBy: "volume" } });
    const ours = await emailVolumes();
    // and by the same rule: owned 1 read to 3 is vol. 4; 1 and 3 is vol. 4;
    // none owned is nothing; all out owned is nothing (vol. 6 isn't out)
    expect(ours).toEqual([[ISBN(4)], [ISBN(4)], [], []][i]);
  }
});

test("only readers the email goes to", async () => {
  const shelf = { ownedList: [1, 2] };
  await reader("off", shelf, { weeklyEmail: false });
  await reader("unconfirmed", shelf, { emailConfirmed: false });
  await reader("closing", shelf, { deletingAt: new Date() });
  await reader("suspended", shelf, {
    suspendedUntil: new Date(Date.now() + 86_400_000),
  });
  // Canada's email quotes eBay.ca, which this look doesn't refresh
  await reader("canadian", shelf, { prefs: { country: "ca" } });
  expect(await emailVolumes()).toEqual([]);
  // a suspension that's over counts again
  await reader("back", shelf, {
    suspendedUntil: new Date(Date.now() - 86_400_000),
  });
  expect(await emailVolumes()).toEqual([ISBN(3)]);
});

test("their To buy list first, and a next volume on it isn't counted twice", async () => {
  const id = await reader("buyer", { ownedList: [1, 2] });
  await prisma.toBuy.create({ data: { userId: id, isbn13: ISBN(3) } });
  await prisma.toBuy.create({ data: { userId: id, isbn13: ISBN(20) } });
  const ours = await emailVolumes();
  expect(ours.sort()).toEqual([ISBN(20), ISBN(3)].sort());
});

test("release checks off: no shelf news, so only their To buy list", async () => {
  const id = await reader(
    "quiet",
    { ownedList: [1, 2] },
    { prefs: { releaseChecks: "off" } },
  );
  expect(await emailVolumes()).toEqual([]);
  await prisma.toBuy.create({ data: { userId: id, isbn13: ISBN(20) } });
  expect(await emailVolumes()).toEqual([ISBN(20)]);
});

test("a huge list is cut to a reader's share, so one reader can't take the day", async () => {
  const id = await reader("hoarder", { ownedList: [1, 2] });
  for (let n = 10; n < 10 + EMAIL_VOLUMES_PER_READER + 5; n++)
    await prisma.toBuy.create({ data: { userId: id, isbn13: ISBN(n) } });
  expect(await emailVolumes()).toHaveLength(EMAIL_VOLUMES_PER_READER);
  // another reader still gets theirs
  await reader("small", { ownedList: [1] });
  expect(await emailVolumes()).toContain(ISBN(2));
});

// a shelf is read a page at a time, latest first, until enough are found:
// a series they're caught up on has nothing next, so a long run of those is
// read past, but a huge shelf no further than EMAIL_SERIES_READ_MOST
test("a series past a page of caught-up ones is found; past the most read, it isn't", async () => {
  const id = await reader("collector", { ownedList: [1, 2] });
  const series = await prisma.manga.findFirstOrThrow({
    where: { userId: id, name: SERIES },
  });
  // changed long ago, then a page's worth of series with nothing next
  await prisma.manga.update({
    where: { id: series.id },
    data: { updatedAt: new Date("2020-01-01") },
  });
  const others = (from: number, count: number) =>
    prisma.manga.createMany({
      data: Array.from({ length: count }, (_, i) => ({
        userId: id,
        name: `Zzemail Other ${from + i}`,
      })),
    });
  await others(0, EMAIL_SERIES_PAGE);
  expect(await emailVolumes()).toEqual([ISBN(3)]);
  // a shelf so big it's out of reach
  await others(EMAIL_SERIES_PAGE, EMAIL_SERIES_READ_MOST);
  expect(await emailVolumes()).toEqual([]);
  // they mark a volume of it: it's among their latest again
  await prisma.manga.update({
    where: { id: series.id },
    data: { updatedAt: new Date() },
  });
  expect(await emailVolumes()).toEqual([ISBN(3)]);
});

// a preorder on their To buy list has no price to find yet: left until it's out
test("a To buy volume not out yet waits until it is", async () => {
  const id = await reader("early", { ownedList: [1, 2, 3, 4, 5] });
  // vol. 6 is out in 2099
  await prisma.toBuy.create({ data: { userId: id, isbn13: ISBN(LAST) } });
  expect(await emailVolumes()).toEqual([]);
});
