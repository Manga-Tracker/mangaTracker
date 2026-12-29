// What goes in a reader's weekly email (src/digest/digestRules.ts)
import {
  isEmpty,
  keysOf,
  priceDrops,
  newestReleases,
  releaseNews,
  withoutSent,
  type DigestSeries,
  type PricedVolume,
} from "../../digest/digestRules.js";
import type { EditionLine } from "../../prices/editionLines.js";

const DAY = 24 * 60 * 60 * 1000;
const now = new Date();
// a day so many days from today, as the lists write it
const day = (offset: number) =>
  new Date(now.getTime() + offset * DAY).toISOString().slice(0, 10);
const today = day(0);
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

// a series whose volumes came out on these days (null: no day known)
const series = (
  days: (string | null)[],
  over: Partial<DigestSeries> = {},
): DigestSeries => ({
  mangaId: 7,
  name: "Blue Box",
  readVolume: null,
  owned: [],
  line: null,
  seenVolume: null,
  hiddenVolumes: [],
  volumes: days.map((published, i) => ({
    volume: i + 1,
    isbn13: `978000000000${i}`,
    title: `Blue Box, Vol. ${i + 1}`,
    published,
  })),
  ...over,
});
const news = (s: DigestSeries) => releaseNews([s], today);

test("the next volume, out this month, is news for someone caught up", () => {
  const got = news(series([day(-400), day(-200), day(-5)], { owned: [1, 2] }));
  expect(got.out).toEqual([
    {
      isbn13: "9780000000002",
      key: "out:7:3",
      kind: "out",
      mangaId: 7,
      series: "Blue Box",
      book: "Vol. 3",
      day: day(-5),
    },
  ]);
  expect(got.soon).toEqual([]);
});

test("a reader who only reads it hears too, by where they've read to", () => {
  const got = news(series([day(-400), day(-200), day(-5)], { readVolume: 2 }));
  expect(got.out.map((i) => i.book)).toEqual(["Vol. 3"]);
});

test("their next volume with a day coming up is said as coming", () => {
  const got = news(series([day(-400), day(-200), day(20)], { owned: [1, 2] }));
  expect(got.soon.map((i) => [i.key, i.day])).toEqual([["soon:7:3", day(20)]]);
  expect(got.out).toEqual([]);
});

test("nothing is said that isn't certain or isn't news", () => {
  const quiet = (s: DigestSeries) => expect(isEmpty({ ...news(s), drops: [] }));
  // none of the series is theirs yet
  quiet(series([day(-5)])).toBe(true);
  // two volumes behind: a backlog
  quiet(series([day(-400), day(-30), day(-5)], { owned: [1] })).toBe(true);
  // out long ago
  quiet(series([day(-400), day(-90)], { owned: [1] })).toBe(true);
  // a long way off
  quiet(series([day(-400), day(200)], { owned: [1] })).toBe(true);
  // a month alone, or no day at all
  quiet(series([day(-400), today.slice(0, 7)], { owned: [1] })).toBe(true);
  quiet(series([day(-400), null], { owned: [1] })).toBe(true);
  // the one after it has no day: it may be out too
  quiet(series([day(-400), day(-5), null], { owned: [1] })).toBe(true);
  // they have every volume there is
  quiet(series([day(-400), day(-5)], { owned: [1, 2] })).toBe(true);
});

test("a volume they've seen or hidden on the site isn't mailed", () => {
  const days = [day(-400), day(-200), day(-5)];
  // "Seen it" on the site, up to vol. 3
  const seen = news(series(days, { owned: [1, 2], seenVolume: 3 }));
  expect(seen.out).toEqual([]);
  // vol. 3 hidden on its own
  const hidden = news(series(days, { owned: [1, 2], hiddenVolumes: [3] }));
  expect(hidden.out).toEqual([]);
  // seen up to an older one: vol. 3 is still news
  const older = news(series(days, { owned: [1, 2], seenVolume: 2 }));
  expect(older.out.map((i) => i.book)).toEqual(["Vol. 3"]);
});

// ---------- collected as an edition ----------
const three = (book: number) => [book * 3 - 2, book * 3 - 1, book * 3];
const lineOf = (days: (string | null)[]): EditionLine =>
  ({
    key: "vizbig",
    kind: "omnibus",
    label: "VIZBIG",
    books: days.map((published, i) => ({
      number: i + 1,
      volumes: three(i + 1),
      isbn13: `978111111111${i}`,
      title: null,
      listed: true,
      published,
    })),
  }) as EditionLine;

test("an edition collector hears about books, not volumes", () => {
  const line = lineOf([day(-900), day(-600), day(-4), day(30)]);
  // owns books 1 and 2: the third is just out
  const out = news(series([], { owned: upTo(6), line, name: "Vagabond" }));
  expect(out.out).toEqual([
    {
      isbn13: "9781111111112",
      key: "out:7:vizbig3",
      kind: "out",
      mangaId: 7,
      series: "Vagabond",
      book: "VIZBIG 3",
      day: day(-4),
    },
  ]);
  // owns all three out: the fourth has a day
  const soon = news(series([], { owned: upTo(9), line }));
  expect(soon.soon.map((i) => i.book)).toEqual(["VIZBIG 4"]);
  // the series page's bar for VIZBIG 3 closed: counted by its last volume
  const closed = news(series([], { owned: upTo(6), line, seenVolume: 9 }));
  expect(closed.out).toEqual([]);
  // owns only the first: two behind, nothing said
  const behind = news(series([], { owned: upTo(3), line }));
  expect(isEmpty({ ...behind, drops: [] })).toBe(true);
});

test("an edition that has run out: what comes after is still told", () => {
  // Definitive's two books hold vols. 1-6; VIZBIG goes on to vol. 12, its
  // fourth book just out; vol. 13 only on its own
  const definitive = {
    key: "definitive",
    kind: "deluxe",
    label: "Definitive",
    books: [1, 2].map((n) => ({
      number: n,
      volumes: three(n),
      isbn13: `978222222222${n}`,
      title: null,
      listed: true,
      published: day(-900),
    })),
  } as EditionLine;
  const vizbig = lineOf([day(-900), day(-900), day(-600), day(-4)]);
  // vol. 13 out three days ago, or still a month off
  const collector = (owned: number[], vol13 = day(-3)) =>
    series([...upTo(12).map(() => day(-700)), vol13], {
      owned,
      line: definitive,
      others: [vizbig],
      name: "Vagabond",
    });
  // Definitive and VIZBIG 3 theirs, vol. 13 still to come: VIZBIG 4 is
  // the one thing to get
  const book = news(collector(upTo(9), day(30)));
  // keyed as the edition's own news is, so it's never mailed twice
  expect(book.out.map((i) => [i.book, i.day, i.isbn13, i.key])).toEqual([
    ["VIZBIG 4", day(-4), "9781111111113", "out:7:vizbig4"],
  ]);
  // with vol. 13 out as well, two to get: a backlog
  expect(isEmpty({ ...news(collector(upTo(9))), drops: [] })).toBe(true);
  // VIZBIG 4 theirs too: vol. 13 on its own, just out, or coming
  expect(news(collector(upTo(12))).out.map((i) => i.book)).toEqual(["Vol. 13"]);
  expect(news(collector(upTo(12), day(30))).soon.map((i) => i.book)).toEqual([
    "Vol. 13",
  ]);
  // only Definitive: VIZBIG 3, 4 and vol. 13 to get, a backlog
  expect(isEmpty({ ...news(collector(upTo(6))), drops: [] })).toBe(true);
  // Definitive 1 missing, everything else theirs: behind in their own
  // edition, so not another edition's news either
  const missingOne = upTo(9).filter((v) => v > 3);
  expect(isEmpty({ ...news(collector(missingOne, day(30))), drops: [] })).toBe(
    true,
  );
  // hidden on New or closed on the series page: both save the book itself,
  // and it's never mailed
  expect(
    news({ ...collector(upTo(9), day(30)), hiddenBooks: ["vizbig:4"] }).out,
  ).toEqual([]);
  // nor once seen up to its first volume: how a book was hidden before books
  // had keys (vol. 10 for VIZBIG 4, vols. 10-12)
  for (const seenVolume of [10, 12])
    expect(news({ ...collector(upTo(9), day(30)), seenVolume }).out).toEqual(
      [],
    );
  // vol. 13 listed only for a month still to come: not out, so VIZBIG 4 is
  // still the one thing to get
  const monthOnly = new Date(now.getTime() + 60 * DAY)
    .toISOString()
    .slice(0, 7);
  expect(news(collector(upTo(9), monthOnly)).out.map((i) => i.book)).toEqual([
    "VIZBIG 4",
  ]);
  // a half volume listed long ago isn't a second thing to get either
  const withHalf = collector(upTo(9), day(30));
  withHalf.volumes.push({
    volume: 7.5,
    isbn13: "9780000007500",
    title: "Vagabond, Vol. 7.5",
    published: day(-700),
  });
  expect(news(withHalf).out.map((i) => i.book)).toEqual(["VIZBIG 4"]);
  // a single volume hidden on its own (vol. 10), or another book, doesn't
  // silence the book that holds vols. 11 and 12 too
  for (const hidden of [{ hiddenVolumes: [10] }, { hiddenBooks: ["vizbig:3"] }])
    expect(
      news({ ...collector(upTo(9), day(30)), ...hidden }).out.map(
        (i) => i.book,
      ),
    ).toEqual(["VIZBIG 4"]);
});

// ---------- price drops ----------
const priced = (over: Partial<PricedVolume> = {}): PricedVolume => ({
  isbn13: "9781421520544",
  title: "Vagabond, Vol. 12",
  cents: 1100,
  store: "Books-A-Million",
  checkedAt: new Date(now.getTime() - DAY),
  usualCents: 1500,
  ...over,
});

test("a To buy volume clearly under its usual price is a drop", () => {
  expect(priceDrops([priced()], now)).toEqual([
    {
      key: "drop:9781421520544",
      kind: "drop",
      isbn13: "9781421520544",
      title: "Vagabond, Vol. 12",
      cents: 1100,
      usualCents: 1500,
      store: "Books-A-Million",
      checkedAt: new Date(now.getTime() - DAY),
    },
  ]);
});

test("a price that's close, stale, or has nothing to compare isn't", () => {
  // 7% under
  expect(priceDrops([priced({ cents: 1400 })], now)).toEqual([]);
  // last asked a week ago: it may have gone back up
  const old = new Date(now.getTime() - 7 * DAY);
  expect(priceDrops([priced({ checkedAt: old })], now)).toEqual([]);
  // no history
  expect(priceDrops([priced({ usualCents: null })], now)).toEqual([]);
  // 20% off a $4 book saves under a dollar
  expect(priceDrops([priced({ cents: 320, usualCents: 400 })], now)).toEqual(
    [],
  );
});

// ---------- said once ----------
test("a release is told once; a price again only after a month", () => {
  const releases = news(
    series([day(-400), day(-200), day(-5)], { owned: [1, 2] }),
  );
  const digest = { ...releases, drops: priceDrops([priced()], now) };
  expect(keysOf(digest)).toEqual(["out:7:3", "drop:9781421520544"]);

  const lastWeek = new Date(now.getTime() - 7 * DAY);
  const told = keysOf(digest).map((item) => ({ item, sentAt: lastWeek }));
  expect(isEmpty(withoutSent(digest, told, now))).toBe(true);

  const longAgo = new Date(now.getTime() - 40 * DAY);
  const toldLongAgo = keysOf(digest).map((item) => ({ item, sentAt: longAgo }));
  // the price is news again; the release never is
  expect(keysOf(withoutSent(digest, toldLongAgo, now))).toEqual([
    "drop:9781421520544",
  ]);
});

test("the email tells of a short run a reader is behind on, by its newest", () => {
  // owns 1-2; 3 and 4 are out lately: "Vols. 3-4", keyed by 4
  const behindTwo = series([day(-400), day(-300), day(-20), day(-6)], {
    owned: [1, 2],
  });
  expect(news(behindTwo).out).toEqual([]);
  const forEmail = releaseNews([behindTwo], today, 60, 2);
  expect(forEmail.out).toEqual([
    expect.objectContaining({
      key: "out:7:4",
      book: "Vols. 3-4",
      day: day(-6),
      isbn13: "9780000000002",
    }),
  ]);
  // four behind: a backlog, not news, even for the email
  const behindFour = series(
    [day(-400), day(-90), day(-60), day(-40), day(-20), day(-6)],
    { owned: [1, 2] },
  );
  expect(releaseNews([behindFour], today, 60, 2).out).toEqual([]);
  // one with no day in the run: nothing is claimed
  const unknown = series([day(-400), day(-300), null, day(-6)], {
    owned: [1, 2],
  });
  expect(releaseNews([unknown], today, 60, 2).out).toEqual([]);
  // the newest hidden on the site: not mailed, only the one before it
  expect(
    releaseNews([{ ...behindTwo, hiddenVolumes: [4] }], today, 60, 2).out,
  ).toEqual([
    expect.objectContaining({ key: "out:7:3", book: "Vol. 3", day: day(-20) }),
  ]);
});

test("the email reaches further ahead: a preorder months out", () => {
  const preorder = series([day(-400), day(150)], { owned: [1] });
  expect(news(preorder).soon).toEqual([]);
  expect(releaseNews([preorder], today, 180).soon).toEqual([
    expect.objectContaining({ key: "soon:7:2", day: day(150) }),
  ]);
});

test("a price target met is mailed, and again only after a while", () => {
  const target = {
    key: "target:9780000000001:1000",
    isbn13: "9780000000001",
    title: "Blue Box, Vol. 2",
    cents: 899,
    targetCents: 1000,
    store: "Amazon",
    used: false,
  };
  const digest = { out: [], soon: [], drops: [], targets: [target] };
  expect(isEmpty(digest)).toBe(false);
  // it stands for the plain drop of that volume too
  expect(keysOf(digest)).toEqual([target.key, "drop:9780000000001"]);
  const lately = withoutSent(
    digest,
    [{ item: target.key, sentAt: new Date(now.getTime() - 2 * DAY) }],
    now,
  );
  expect(lately.targets).toEqual([]);
  const longAgo = withoutSent(
    digest,
    [{ item: target.key, sentAt: new Date(now.getTime() - 40 * DAY) }],
    now,
  );
  expect(longAgo.targets).toEqual([target]);
});

test("the email: a run whose first came out a while ago is still news by its newest", () => {
  // owns 1-2; vol. 3 out 60 days ago, vol. 4 out 5 days ago
  const s = series([day(-400), day(-300), day(-60), day(-5)], {
    owned: [1, 2],
  });
  expect(releaseNews([s], today, 60, 2).out).toEqual([
    expect.objectContaining({
      key: "out:7:4",
      book: "Vols. 3-4",
      day: day(-5),
    }),
  ]);
});

test("the email: a run longer than allowed, every day recent, is a backlog", () => {
  const s = series([day(-400), day(-40), day(-30), day(-20), day(-10)], {
    owned: [1],
  });
  // 2-5: four behind
  expect(releaseNews([s], today, 60, 2).out).toEqual([]);
  // 2-4 with an allowance of three
  expect(releaseNews([s], today, 60, 3).out).toEqual([
    expect.objectContaining({ book: "Vols. 2-5" }),
  ]);
});

test("the email: a later volume with only a month doesn't hide the one out", () => {
  const s = series([day(-400), day(-6), "2099-03"], { owned: [1] });
  // the alerts claim nothing (it may be out too)
  expect(news(s).out).toEqual([]);
  expect(releaseNews([s], today, 60, 2).out).toEqual([
    expect.objectContaining({ key: "out:7:2", book: "Vol. 2" }),
  ]);
});

test("the email: a dismissed first volume of a run isn't named", () => {
  const s = series([day(-400), day(-20), day(-5)], {
    owned: [1],
    hiddenVolumes: [2],
  });
  expect(releaseNews([s], today, 60, 2).out).toEqual([
    expect.objectContaining({ book: "Vol. 3", isbn13: "9780000000002" }),
  ]);
});

test("the email's run names none they've hidden, and still tells the rest", () => {
  const run = (over: Partial<DigestSeries>) =>
    releaseNews(
      [
        {
          mangaId: 7,
          name: "Blue Box",
          readVolume: null,
          owned: [14],
          line: null,
          seenVolume: null,
          hiddenVolumes: [],
          volumes: ["2026-12-01", "2026-12-08", "2026-12-15"].map(
            (published, i) => ({
              volume: 15 + i,
              isbn13: `978000000001${i}`,
              title: `Blue Box ${15 + i}`,
              published,
            }),
          ),
          ...over,
        },
      ],
      "2026-12-19",
      180,
      2,
    ).out.map((i) => [i.book, i.day]);
  expect(run({})).toEqual([["Vols. 15-17", "2026-12-15"]]);
  expect(run({ hiddenVolumes: [16] })).toEqual([["Vol. 15", "2026-12-01"]]);
  expect(run({ hiddenVolumes: [17] })).toEqual([["Vols. 15-16", "2026-12-08"]]);
  expect(run({ seenVolume: 16 })).toEqual([["Vol. 17", "2026-12-15"]]);
  expect(run({ seenVolume: 17 })).toEqual([]);
});

test("a price drop alone isn't worth an email; one at their own price is", () => {
  const quiet = { out: [], soon: [] };
  const drops = priceDrops([priced()], now);
  expect(drops).toHaveLength(1);
  expect(isEmpty({ ...quiet, drops })).toBe(true);
  const target = {
    key: "target:9781421520544:1200",
    isbn13: "9781421520544",
    title: "Vagabond, Vol. 12",
    cents: 1100,
    targetCents: 1200,
    store: "Books-A-Million",
    used: false,
  };
  expect(isEmpty({ ...quiet, drops: [], targets: [target] })).toBe(false);
});

// ---------- what's out, for the phone alerts ----------
const alertsOut = (s: DigestSeries) =>
  newestReleases([s], today).map((i) => [i.key, i.book, i.isbn13]);

test("alerts: a later volume with no day, or a month, doesn't hush the one out", () => {
  for (const after of [null, "2099-03", day(30)])
    expect(
      alertsOut(series([day(-400), day(-1), after], { owned: [1] })),
    ).toEqual([["out:7:2", "Vol. 2", "9780000000001"]]);
});

test("alerts: up to two books behind hears of the newest, named alone", () => {
  const days = [day(-400), day(-90), day(-60), day(-1)];
  // one behind, two behind: vol. 4, and its own book
  for (const owned of [[1, 2], [1]])
    expect(alertsOut(series(days, { owned }))).toEqual([
      ["out:7:4", "Vol. 4", "9780000000003"],
    ]);
  // three behind: a backlog
  const five = series([day(-400), ...days], { owned: [1] });
  expect(alertsOut(five)).toEqual([]);
  // the newest hidden: nothing older is told in its place
  expect(
    alertsOut(series(days, { owned: [1, 2], hiddenVolumes: [4] })),
  ).toEqual([]);
});

test("alerts: whatever releaseNews says is out, they say too", () => {
  const choices = [day(-400), day(-20), day(-1), day(9), "2099-03", null];
  let said = 0;
  for (const a of choices)
    for (const b of choices)
      for (const c of choices)
        for (const owned of [[1], [1, 2], [1, 3]]) {
          const s = series([day(-500), a, b, c], { owned });
          const was = news(s).out.map((i) => i.key);
          said += was.length;
          const is = newestReleases([s], today).map((i) => i.key);
          expect(is).toEqual(expect.arrayContaining(was));
          const line = lineOf([day(-500), a, b, c]);
          const e = series([], {
            owned: owned.flatMap((n) => three(n)),
            line,
          });
          const wasBooks = news(e).out.map((i) => i.key);
          said += wasBooks.length;
          expect(newestReleases([e], today).map((i) => i.key)).toEqual(
            expect.arrayContaining(wasBooks),
          );
        }
  expect(said).toBeGreaterThan(50);
});

test("alerts: an edition's book out is told though the next has no day, and one behind", () => {
  const undated = lineOf([day(-900), day(-1), null]);
  expect(alertsOut(series([], { owned: upTo(3), line: undated }))).toEqual([
    ["out:7:vizbig2", "VIZBIG 2", "9781111111111"],
  ]);
  const behind = lineOf([day(-900), day(-90), day(-1)]);
  expect(alertsOut(series([], { owned: upTo(3), line: behind }))).toEqual([
    ["out:7:vizbig3", "VIZBIG 3", "9781111111112"],
  ]);
});
