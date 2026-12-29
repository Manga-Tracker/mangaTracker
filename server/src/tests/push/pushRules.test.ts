// What becomes an alert on a phone (src/push/pushRules.ts)
import {
  alertedToday,
  alertsFrom,
  arrivedBooks,
  batchKey,
  batchOf,
  isPushService,
  payloadOf,
  targetAlert,
  targetHits,
  waitingBooks,
  wantedKinds,
  withoutTold,
  type PushNews,
  type ToBuyBook,
} from "../../push/pushRules.js";
import type { ReleaseItem } from "../../digest/digestRules.js";

const today = "2026-11-19";
const out = (over: Partial<ReleaseItem>): ReleaseItem => ({
  key: "out:7:3",
  kind: "out",
  mangaId: 7,
  series: "Blue Box",
  book: "Vol. 3",
  day: today,
  ...over,
});
const drop = {
  key: "drop:9781421520544",
  kind: "drop" as const,
  isbn13: "9781421520544",
  title: "Vagabond, Vol. 12",
  cents: 1099,
  usualCents: 1499,
  store: "Books-A-Million",
  // asked this morning
  checkedAt: new Date(`${today}T08:00:00Z`),
};
const empty: PushNews = {
  out: [],
  soon: [],
  drops: [],
  ahead: [],
  arrived: [],
  waiting: [],
  targets: [],
};

test("only the browsers' own push services are ever sent to", () => {
  expect(isPushService("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
  expect(isPushService("https://web.push.apple.com/QGx")).toBe(true);
  expect(
    isPushService("https://updates.push.services.mozilla.com/wpush/v2/x"),
  ).toBe(true);
  expect(isPushService("https://wns2-by3p.notify.windows.com/w/?token=x")).toBe(
    true,
  );
  // our own network, plain http, an odd port, a look-alike, not a URL
  expect(isPushService("http://mangatracker.railway.internal:8080/api")).toBe(
    false,
  );
  expect(isPushService("http://fcm.googleapis.com/fcm/send/abc")).toBe(false);
  expect(isPushService("https://fcm.googleapis.com:8443/x")).toBe(false);
  expect(isPushService("https://fcm.googleapis.com.evil.example/x")).toBe(
    false,
  );
  expect(isPushService("https://evilpush.apple.com.example/x")).toBe(false);
  expect(isPushService("not a url")).toBe(false);
});

test("a release out today or lately is an alert; an older one, or one far off, isn't", () => {
  const alerts = alertsFrom(
    {
      ...empty,
      out: [
        out({}),
        out({
          key: "out:8:9",
          mangaId: 8,
          series: "Dandadan",
          book: "Vol. 9",
          day: "2026-11-18",
        }),
        // a week old: the email's, not an alert
        out({ key: "out:9:2", mangaId: 9, day: "2026-11-12" }),
      ],
      // twelve days off: not yet
      soon: [out({ key: "soon:7:4", kind: "soon", day: "2026-12-01" })],
    },
    today,
  );
  expect(alerts.map((a) => [a.title, a.body, a.url])).toEqual([
    [
      "Blue Box Vol. 3 is out",
      "Out today. Tap to see where to buy it.",
      "/details/7?via=push-out",
    ],
    [
      "Dandadan Vol. 9 is out",
      "Out yesterday. Tap to see where to buy it.",
      "/details/8?via=push-out",
    ],
  ]);
  expect(alerts[0]!.keys).toEqual(["push:out:7:3"]);
});

test("a price drop, in the reader's own money", () => {
  const [us] = alertsFrom({ ...empty, drops: [drop] }, today);
  expect([us!.title, us!.body, us!.url]).toEqual([
    "Vagabond, Vol. 12: $10.99",
    "At Books-A-Million. Usually $14.99.",
    "/prices/9781421520544?via=push-drop",
  ]);
  const [ca] = alertsFrom({ ...empty, drops: [drop] }, today, "ca");
  expect(ca!.title).toBe("Vagabond, Vol. 12: CA$10.99");
});

test("a price drop from days ago isn't an alert: it may be gone when they tap", () => {
  const old = { ...drop, checkedAt: new Date(`2026-11-17T08:00:00Z`) };
  expect(alertsFrom({ ...empty, drops: [old] }, today)).toEqual([]);
});

test("the day's alerts are one: the first, with the rest counted", () => {
  const many = Array.from({ length: 6 }, (_, i) =>
    out({ key: `out:${i}:1`, mangaId: i, series: `Series ${i}` }),
  );
  const batch = batchOf(alertsFrom({ ...empty, out: many }, today))!;
  expect(batch.title).toBe("Series 0 Vol. 3 is out");
  expect(batch.body).toBe(
    "Out today. Tap to see where to buy it. Also: Series 1 Vol. 3 is out, and 4 more.",
  );
  expect(batch.url).toBe("/new-releases?side=volumes&via=push-today");
  // every item is told
  expect(batch.keys).toHaveLength(6);
  // one thing is itself; nothing is nothing
  const [one] = alertsFrom({ ...empty, out: [out({})] }, today);
  expect(batchOf([one!])).toBe(one);
  expect(batchOf([])).toBeNull();
});

test("only the kinds they chose", () => {
  const news = { ...empty, out: [out({})], drops: [drop] };
  const kinds = (prefs: object) =>
    alertsFrom(news, today, "us", undefined, wantedKinds(prefs)).map(
      (a) => a.kind,
    );
  expect(kinds({})).toEqual(["releases", "prices"]);
  expect(kinds({ alertPrices: "off" })).toEqual(["releases"]);
  expect(kinds({ alertReleases: "off" })).toEqual(["prices"]);
  // all prices: the price channel; anything else, releases
  expect(batchOf(alertsFrom({ ...empty, drops: [drop] }, today))!.kind).toBe(
    "prices",
  );
  expect(batchOf(alertsFrom(news, today))!.kind).toBe("releases");
});

test("what the phone is sent", () => {
  const [alert] = alertsFrom({ ...empty, out: [out({})] }, today);
  expect(JSON.parse(payloadOf(alert!))).toEqual({
    title: "Blue Box Vol. 3 is out",
    body: "Out today. Tap to see where to buy it.",
    url: "/details/7?via=push-out",
    tag: "out-7",
  });
});

test("a volume coming within a week is an alert, once it's near", () => {
  const alerts = alertsFrom(
    {
      ...empty,
      soon: [
        out({
          key: "soon:7:4",
          kind: "soon",
          book: "Vol. 4",
          day: "2026-11-24",
        }),
        out({ key: "soon:8:10", kind: "soon", mangaId: 8, day: "2026-11-20" }),
        // a month off: not yet
        out({ key: "soon:9:3", kind: "soon", mangaId: 9, day: "2026-12-20" }),
      ],
    },
    today,
  );
  expect(alerts.map((a) => [a.title, a.body])).toEqual([
    [
      "Blue Box Vol. 4 comes out in 5 days",
      "Tuesday, Nov 24. Tap to see where to buy it.",
    ],
    [
      "Blue Box Vol. 3 comes out tomorrow",
      "Friday, Nov 20. Tap to see where to buy it.",
    ],
  ]);
  // "up for preorder" counts as told by it too
  expect(alerts[0]!.keys).toEqual(["push:soon:7:4", "push:preorder:7:4"]);
});

// ---------- the alerts that are only alerts ----------
const DAY_MS = 24 * 60 * 60 * 1000;
const dayFrom = (offset: number) =>
  new Date(Date.parse(today) + offset * DAY_MS).toISOString().slice(0, 10);
const coming = (
  days: number,
  over: Partial<ReleaseItem> = {},
): ReleaseItem => ({
  key: "soon:7:4",
  kind: "soon",
  mangaId: 7,
  series: "Blue Box",
  book: "Vol. 4",
  day: dayFrom(days),
  ...over,
});
const noon = new Date(`${today}T12:00:00Z`);
const book = (over: Partial<ToBuyBook>): ToBuyBook => ({
  isbn13: "9781421520544",
  title: "Vagabond, Vol. 12",
  addedAt: new Date(Date.parse(today) - 30 * DAY_MS),
  published: null,
  alertCents: null,
  new: null,
  used: null,
  ...over,
});
const copy = (cents: number, daysOld = 0) => ({
  cents,
  store: "eBay",
  checkedAt: new Date(noon.getTime() - daysOld * DAY_MS),
});

test("a next book with a day far off is up for preorder, once", () => {
  const news = { ...empty, ahead: [coming(40)] };
  const [alert, ...rest] = alertsFrom(news, today);
  expect(rest).toEqual([]);
  expect(alert).toMatchObject({
    keys: ["push:preorder:7:4"],
    title: "Blue Box Vol. 4 is up for preorder",
    url: "/details/7?via=push-soon",
  });
  // told: not again, however long it stays ahead
  const told = [{ item: "preorder:7:4", sentAt: noon }];
  expect(alertsFrom(withoutTold(news, told, noon), today)).toEqual([]);
});

test("a book a week off is one alert, not a preorder alert as well", () => {
  const near = coming(3);
  const alerts = alertsFrom({ ...empty, soon: [near], ahead: [near] }, today);
  expect(alerts).toHaveLength(1);
  expect(alerts[0]!.title).toBe("Blue Box Vol. 4 comes out in 3 days");
  // and it counts as the preorder told, so that never follows
  expect(alerts[0]!.keys).toEqual(["push:soon:7:4", "push:preorder:7:4"]);
});

test("a copy at or under the price they named is an alert, new or used", () => {
  const hits = targetHits(
    [
      book({ alertCents: 1000, new: copy(1499), used: copy(900) }),
      // not down to their price
      book({ isbn13: "9781421520551", alertCents: 500, new: copy(1499) }),
      // a price nobody has checked lately isn't quoted
      book({ isbn13: "9781421520568", alertCents: 2000, new: copy(1499, 9) }),
      // no price named
      book({ isbn13: "9781421520575", new: copy(100) }),
    ],
    noon,
  );
  expect(hits).toEqual([
    {
      key: "target:9781421520544:1000",
      isbn13: "9781421520544",
      title: "Vagabond, Vol. 12",
      cents: 900,
      targetCents: 1000,
      store: "eBay",
      used: true,
    },
  ]);
  // never in the day's batch: it goes on its own, at once
  expect(alertsFrom({ ...empty, targets: hits }, today)).toEqual([]);
  expect(targetAlert(hits[0]!, "us")).toMatchObject({
    title: "Vagabond, Vol. 12: $9.00",
    body: "Used, at eBay. Under your $10.00.",
    url: "/prices/9781421520544?via=push-target",
  });
});

test("their price beats the plain drop: one alert for the book, and the drop counts as told", () => {
  const targets = targetHits(
    [book({ alertCents: 1200, new: copy(1099) })],
    noon,
  );
  // the batch leaves the drop to it
  expect(alertsFrom({ ...empty, drops: [drop], targets }, today)).toEqual([]);
  expect(targetAlert(targets[0]!, "us").keys).toEqual([
    "push:target:9781421520544:1200",
    "push:drop:9781421520544",
  ]);
  // told at this price: silent, until they name another
  const told = [{ item: "target:9781421520544:1200", sentAt: noon }];
  expect(withoutTold({ ...empty, targets }, told, noon).targets).toEqual([]);
  // a month on, the same price is news again
  const nextMonth = new Date(noon.getTime() + 29 * DAY_MS);
  expect(
    withoutTold({ ...empty, targets }, told, nextMonth).targets,
  ).toHaveLength(1);
  const lower = targetHits([book({ alertCents: 1150, new: copy(1099) })], noon);
  expect(
    withoutTold({ ...empty, targets: lower }, told, noon).targets,
  ).toHaveLength(1);
});

test("a To buy volume they were waiting on, out now", () => {
  const waited = book({ published: today });
  expect(arrivedBooks([waited], today)).toEqual([
    {
      key: "arrived:9781421520544",
      isbn13: "9781421520544",
      title: "Vagabond, Vol. 12",
      day: today,
    },
  ]);
  const [alert] = alertsFrom(
    { ...empty, arrived: arrivedBooks([waited], today) },
    today,
  );
  expect(alert).toMatchObject({
    title: "Vagabond, Vol. 12 is out",
    body: "Out today. It's on your To buy list.",
  });
  // put on the list after it came out, out long ago, still to come, or
  // with no day in full: nothing to tell
  expect(
    arrivedBooks(
      [
        book({ published: dayFrom(-1), addedAt: noon }),
        book({ published: dayFrom(-10) }),
        book({ published: dayFrom(5) }),
        book({ published: today.slice(0, 7) }),
      ],
      today,
    ),
  ).toEqual([]);
});

test("a book on both the shelf and To buy is told once, as the shelf's", () => {
  const arrived = arrivedBooks([book({ published: today })], today);
  const alerts = alertsFrom(
    { ...empty, out: [out({ isbn13: "9781421520544" })], arrived },
    today,
  );
  expect(alerts).toHaveLength(1);
  expect(alerts[0]!.title).toBe("Blue Box Vol. 3 is out");
  expect(alerts[0]!.keys).toEqual([
    "push:out:7:3",
    "push:arrived:9781421520544",
  ]);
});

test("one batch a day, by their own day", () => {
  const earlier = new Date(`${today}T14:05:00Z`);
  expect(
    alertedToday([{ item: batchKey(today), sentAt: earlier }], today),
  ).toBe(true);
  expect(
    alertedToday([{ item: batchKey(today), sentAt: earlier }], dayFrom(1)),
  ).toBe(false);
  // a price they named, sent at once, isn't the day's batch
  expect(
    alertedToday(
      [{ item: "target:9781421520544:1000", sentAt: earlier }],
      today,
    ),
  ).toBe(false);
  // what was marked on the first look at their preorders never counts
  expect(
    alertedToday([{ item: "preorder:seen", sentAt: new Date(0) }], today),
  ).toBe(false);
});

test("a release alert with its book known opens the book's prices", () => {
  const [alert] = alertsFrom(
    { ...empty, out: [out({ isbn13: "9781421520544" })] },
    today,
  );
  expect(alert!.url).toBe("/prices/9781421520544?via=push-out");
});

test("an announcement's link keeps where it came from, before any #", async () => {
  const { withVia } = await import("../../push/pushRules.js");
  expect(withVia("/deals", "push-news")).toBe("/deals?via=push-news");
  expect(withVia("/deals?x=1", "push-news")).toBe("/deals?x=1&via=push-news");
  expect(withVia("/deals#top", "push-news")).toBe("/deals?via=push-news#top");
});

test("shelf-only mode: release alerts only, never a price", () => {
  expect([...wantedKinds({ shelfOnly: "on" })]).toEqual(["releases"]);
  expect([...wantedKinds({ shelfOnly: "off" })]).toEqual([
    "releases",
    "prices",
  ]);
});

test("shelf-only mode: a release alert opens its series, never a store", () => {
  const [one] = alertsFrom(
    { ...empty, out: [out({})] },
    today,
    "us",
    undefined,
    wantedKinds({ shelfOnly: "on" }),
    true,
  );
  expect(one!.url).toMatch(/^\/details\//);
  expect(one!.body).not.toMatch(/buy/i);
});

test("prices hidden: a far-off book says when it comes out, and opens its series", () => {
  const [alert] = alertsFrom(
    { ...empty, ahead: [coming(40)] },
    today,
    "us",
    undefined,
    wantedKinds({ shelfOnly: "on" }),
    true,
  );
  expect(alert!.title).toMatch(/^Blue Box Vol\. 4 comes out /);
  expect(alert!.body).toBe("Tap to see the series.");
  expect(alert!.url).toMatch(/^\/details\//);
});

test("prices hidden: a To buy volume out is told once, as the shelf's, and not again once prices show", () => {
  const arrived = arrivedBooks([book({ published: today })], today);
  const news = {
    ...empty,
    out: [out({ isbn13: "9781421520544" })],
    arrived,
  };
  const hidden = alertsFrom(
    news,
    today,
    "us",
    undefined,
    wantedKinds({ shelfOnly: "on" }),
    true,
  );
  expect(hidden).toHaveLength(1);
  expect(hidden[0]!.keys).toContain("push:arrived:9781421520544");
  expect(hidden[0]!.url).not.toMatch(/\/prices\//);
  // the next day, prices shown again: what that alert told isn't told again
  const told = hidden[0]!.keys.map((key) => ({
    item: key.slice("push:".length),
    sentAt: new Date(`${today}T12:00:00Z`),
  }));
  const nextDay = dayFrom(1);
  const left = withoutTold(news, told, new Date(`${nextDay}T12:00:00Z`));
  expect(alertsFrom(left, nextDay)).toEqual([]);
});

test("prices hidden: a To buy volume alone is never its own alert", () => {
  const arrived = arrivedBooks([book({ published: today })], today);
  expect(
    alertsFrom(
      { ...empty, arrived },
      today,
      "us",
      undefined,
      wantedKinds({ shelfOnly: "on" }),
      true,
    ),
  ).toEqual([]);
});

// ---------- the week a book came out ----------
test("a book out earlier this week is told by its day, older than a week never", () => {
  const titles = [2, 6, 7].map((ago) =>
    alertsFrom({ ...empty, out: [out({ day: dayFrom(-ago) })] }, today).map(
      (a) => a.body,
    ),
  );
  expect(titles).toEqual([
    ["Out Nov 17. Tap to see where to buy it."],
    ["Out Nov 13. Tap to see where to buy it."],
    [],
  ]);
});

test("a To buy volume coming within a week is told, only if it was put there before that week", () => {
  const early = book({ published: dayFrom(5) });
  expect(waitingBooks([early], today)).toEqual([
    {
      key: "waiting:9781421520544",
      isbn13: "9781421520544",
      title: "Vagabond, Vol. 12",
      day: dayFrom(5),
    },
  ]);
  // just added (they've read its day), too far off, out, or only a month
  expect(
    waitingBooks(
      [
        book({ published: dayFrom(5), addedAt: noon }),
        book({ published: dayFrom(8) }),
        book({ published: today }),
        book({ published: today.slice(0, 7) }),
      ],
      today,
    ),
  ).toEqual([]);
  const news = { ...empty, waiting: waitingBooks([early], today) };
  expect(alertsFrom(news, today)).toMatchObject([
    {
      title: "Vagabond, Vol. 12 comes out in 5 days",
      body: "Tuesday, Nov 24. It's on your To buy list.",
      url: "/prices/9781421520544?via=push-soon",
    },
  ]);
  const told = [{ item: "waiting:9781421520544", sentAt: noon }];
  expect(alertsFrom(withoutTold(news, told, noon), today)).toEqual([]);
});

// ---------- one book, said once ----------
const ISBN = "9781421520544";

test("coming this week, on the shelf and To buy: one alert, told as both", () => {
  const waiting = waitingBooks([book({ published: dayFrom(5) })], today);
  const news = { ...empty, soon: [coming(5, { isbn13: ISBN })], waiting };
  const alerts = alertsFrom(news, today);
  expect(alerts).toHaveLength(1);
  expect(alerts[0]!.keys).toEqual([
    "push:soon:7:4",
    "push:preorder:7:4",
    `push:waiting:${ISBN}`,
  ]);
});

test("told as a To buy book, then its series joins the shelf: not told again", () => {
  const told = [
    { item: `waiting:${ISBN}`, sentAt: noon },
    { item: `arrived:${ISBN}`, sentAt: noon },
  ];
  const soon = [coming(5, { isbn13: ISBN })];
  expect(withoutTold({ ...empty, soon }, told, noon).soon).toEqual([]);
  const now = [out({ isbn13: ISBN })];
  expect(withoutTold({ ...empty, out: now }, told, noon).out).toEqual([]);
});

test("a book just out and cheaper than usual is one line, not two", () => {
  const news = { ...empty, out: [out({ isbn13: ISBN })], drops: [drop] };
  const batch = batchOf(alertsFrom(news, today))!;
  expect(batch).toMatchObject({
    title: "Blue Box Vol. 3 is out",
    body: "Out today. $10.99 at Books-A-Million, usually $14.99.",
    url: `/prices/${ISBN}?via=push-out`,
    keys: ["push:out:7:3", `push:arrived:${ISBN}`, `push:drop:${ISBN}`],
  });
});

test("a price for a book named later goes today too: tomorrow it may be too old", () => {
  const news = {
    ...empty,
    out: [out({}), out({ key: "out:8:1", mangaId: 8, isbn13: ISBN })],
    drops: [drop],
  };
  const batch = batchOf(alertsFrom(news, today))!;
  expect(batch.keys).toEqual([
    "push:out:7:3",
    "push:out:8:1",
    `push:arrived:${ISBN}`,
    `push:drop:${ISBN}`,
  ]);
});

test("a price drop and its own book's preorder are one line", () => {
  const ahead = [coming(40, { isbn13: ISBN })];
  const alerts = alertsFrom({ ...empty, drops: [drop], ahead }, today);
  expect(batchOf(alerts)).toMatchObject({
    title: "Blue Box Vol. 4 is up for preorder",
    body: "Out Tuesday, Dec 29. $10.99 at Books-A-Million, usually $14.99.",
    keys: ["push:preorder:7:4", `push:drop:${ISBN}`],
  });
});

test("told by the shelf before To buy counted: To buy doesn't tell it again", () => {
  const soon = [coming(5, { isbn13: ISBN })];
  const waiting = waitingBooks([book({ published: dayFrom(5) })], today);
  const before = [
    { item: "soon:7:4", sentAt: noon },
    { item: "preorder:7:4", sentAt: noon },
  ];
  const left = withoutTold({ ...empty, soon, waiting }, before, noon);
  expect(alertsFrom(left, today)).toEqual([]);
  const news = {
    ...empty,
    out: [out({ isbn13: ISBN })],
    arrived: arrivedBooks([book({ published: today })], today),
  };
  const told = [{ item: "out:7:3", sentAt: noon }];
  expect(alertsFrom(withoutTold(news, told, noon), today)).toEqual([]);
});

test("the two lists give a book different days: told once, never out and coming", () => {
  const shelfOut = {
    ...empty,
    out: [out({ isbn13: ISBN })],
    waiting: waitingBooks([book({ published: dayFrom(2) })], today),
  };
  const [first, ...more] = alertsFrom(withoutTold(shelfOut, [], noon), today);
  expect(more).toEqual([]);
  // its day comes on To buy too, or the series is added again: not again
  const told = first!.keys.map((k) => ({ item: k.slice(5), sentAt: noon }));
  const later = {
    ...empty,
    out: [out({ key: "out:99:3", mangaId: 99, isbn13: ISBN })],
    arrived: arrivedBooks([book({ published: today })], today),
  };
  expect(alertsFrom(withoutTold(later, told, noon), today)).toEqual([]);
  // the other way round
  const toBuyOut = {
    ...empty,
    soon: [coming(5, { isbn13: ISBN })],
    arrived: arrivedBooks([book({ published: today })], today),
  };
  expect(
    alertsFrom(withoutTold(toBuyOut, [], noon), today).map((a) => a.title),
  ).toEqual(["Vagabond, Vol. 12 is out"]);
});

// ---------- where a tap goes ----------
test("several things at once open the page they're on", () => {
  const other = { ...drop, key: "drop:9781421520551", isbn13: "9781421520551" };
  const urlOf = (news: Partial<PushNews>) =>
    batchOf(alertsFrom({ ...empty, ...news }, today))!.url;
  // all on To buy
  const mine = [drop, other].map((d) => ({ ...d, toBuy: true }));
  expect(urlOf({ drops: mine })).toBe("/to-buy?via=push-today");
  // prices of books on the shelf: the first one's
  expect(urlOf({ drops: [drop, other] })).toBe(`/prices/${ISBN}?via=push-drop`);
  // anything of the shelf's: New
  expect(urlOf({ out: [out({})], drops: mine })).toBe(
    "/new-releases?side=volumes&via=push-today",
  );
});

test("a To buy book named first, its series not on the shelf, opens To buy", () => {
  const news = {
    ...empty,
    arrived: arrivedBooks([book({ published: today })], today),
    soon: [coming(4)],
  };
  expect(batchOf(alertsFrom(news, today))!.url).toBe("/to-buy?via=push-today");
});

test("an announcement to New opens New in a browser too", () => {
  const url = "/new-releases?via=push-news";
  const sent = { kind: "releases" as const, keys: [], title: "t", body: "b" };
  expect(JSON.parse(payloadOf({ ...sent, url, tag: "a" })).url).toBe(
    "/shelf?tab=new&via=push-news",
  );
});

test("a browser opens the New tab itself, not the page explaining it", () => {
  const two = [out({}), out({ key: "out:8:1", mangaId: 8 })];
  const batch = batchOf(alertsFrom({ ...empty, out: two }, today))!;
  expect(JSON.parse(payloadOf(batch)).url).toBe(
    "/shelf?tab=new&side=volumes&via=push-today",
  );
});

test("prices hidden: several things never open To buy", () => {
  const books = ["9781421520544", "9781421520551"];
  const news = {
    ...empty,
    out: books.map((isbn13, i) =>
      out({ key: `out:${i}:1`, mangaId: i, isbn13 }),
    ),
    arrived: arrivedBooks(
      books.map((isbn13) => book({ isbn13, published: today })),
      today,
    ),
  };
  const kinds = wantedKinds({ shelfOnly: "on" });
  const hidden = alertsFrom(news, today, "us", undefined, kinds, true);
  expect(batchOf(hidden)!.url).toBe(
    "/new-releases?side=volumes&via=push-today",
  );
  expect(batchOf(alertsFrom(news, today))!.url).toBe("/to-buy?via=push-today");
});
