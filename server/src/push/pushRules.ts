// What becomes an alert on a reader's phone, and what it says. Pure, so it
// can be tested on its own (pushSender.ts sends them).
//
// The weekly email's news (digest/digestRules.ts), sooner and shorter, and
// three kinds that are only ever alerts:
//   out       the newest volume or book out today or in the last week, of a
//             series they're no more than two books behind on
//   coming    one coming within a week
//   preorder  their next book has just been given a day, further off than
//             that ("is up for preorder"): once a book
//   drop      a To buy volume clearly under its usual price
//   target    a To buy volume at or under the price they named
//   waiting   a To buy volume they put there early comes out within a week
//   arrived   a To buy volume they were waiting on is out
//
// No spam is the rule everything here bends to: each thing is said once (a
// price again after a month), one book is never two alerts on one day, a
// reader gets one alert a day for all of it (one buzz), never at night their
// time, never one they've said "Seen it" to, and only the kinds they chose.
// A price they named themselves is the one exception: it goes the moment it's
// found (pushSender.ts sendNamedPrices), since they asked to hear it then.
import {
  DROP_AGAIN_DAYS,
  withoutSent,
  type Digest,
  type DropItem,
  type ReleaseItem,
} from "../digest/digestRules.js";

const DAY_MS = 24 * 60 * 60 * 1000;
// a release this many days old is still worth an alert: the week it came
// out, as a list can learn a book's day late, and a reader's one alert that
// day may have gone already
export const OUT_WITHIN_DAYS = 6;
// a price is only an alert if its store was asked this lately: a phone alert
// reads as "now", so a price from days ago may be gone when they tap it
export const ALERT_PRICE_FRESH_MS = DAY_MS;
// the oldest check a price alert may come from: one rule, for every place
// that looks (digestData's To buy prices, the named-price look, below)
export const alertFreshSince = (now: Date) =>
  new Date(now.getTime() - ALERT_PRICE_FRESH_MS);

// what an alert is about: the reader chooses each (prefs alertReleases,
// alertPrices), and the phone app has a channel for each
export type AlertKind = "releases" | "prices";

// the kinds a reader wants: never chosen means on
// (shelf-only mode: never a price)
export const wantedKinds = (prefs: {
  alertReleases?: string;
  alertPrices?: string;
  shelfOnly?: string;
}): Set<AlertKind> =>
  new Set<AlertKind>([
    ...(prefs.alertReleases === "off" ? [] : (["releases"] as const)),
    ...(prefs.alertPrices === "off" || prefs.shelfOnly === "on"
      ? []
      : (["prices"] as const)),
  ]);

export type Alert = {
  kind: AlertKind;
  // the items it tells of, for digest_items ("push:out:812:15")
  keys: string[];
  title: string;
  body: string;
  // the site's page it opens
  url: string;
  // alerts with the same tag replace each other on the phone
  tag: string;
  // the book it's about, when it's one we know
  isbn13?: string | null;
  // about a book on their To buy list
  toBuy?: boolean;
  // about a series on their shelf (it may be on To buy as well)
  onShelf?: boolean;
  // its two halves, so a release and a price for one book can be said as one
  // (batchOf): "Out today.", "$8.99 at Amazon, usually $12.99."
  when?: string;
  price?: string;
};

// a To buy volume they were waiting on, out now
export type ArrivedItem = {
  key: string;
  isbn13: string;
  title: string;
  // the day it came out
  day: string;
};
// a To buy volume they put there early, coming within a week (its key
// "waiting:<isbn>")
export type WaitingItem = ArrivedItem;
// a To buy volume at or under the price they named
export type TargetItem = {
  key: string;
  isbn13: string;
  title: string;
  cents: number;
  targetCents: number;
  store: string;
  used: boolean;
  // found to be there just before the email goes (digest/emailCovers.ts)
  coverUrl?: string | null;
  seriesCoverUrl?: string | null;
};
// what a reader's alerts start from: the email's news, and the three kinds
// that are only alerts
export type PushNews = Digest & {
  // every next book of theirs with a day, however far off
  ahead: ReleaseItem[];
  arrived: ArrivedItem[];
  waiting: WaitingItem[];
  targets: TargetItem[];
};

// a volume on their To buy list, with what the two rules below need
export type ToBuyBook = {
  isbn13: string;
  title: string;
  addedAt: Date;
  // its release day as the saved list has it; null when nobody knows
  published: string | null;
  // the price they named, if any
  alertCents: number | null;
  new: { cents: number; store: string; checkedAt: Date } | null;
  used: { cents: number; store: string; checkedAt: Date } | null;
};

const fullDay = (published: string | null) =>
  /^\d{4}-\d{2}-\d{2}$/.test(published ?? "") ? published! : null;

// To buy volumes that were put on the list before they came out, and came
// out today or in the last two days. One added after its release was never
// waited on: nothing to tell
export function arrivedBooks(books: ToBuyBook[], today: string): ArrivedItem[] {
  return books.flatMap((book) => {
    const day = fullDay(book.published);
    if (!day || day > today) return [];
    if (daysAgo(day, today) > OUT_WITHIN_DAYS) return [];
    if (book.addedAt.toISOString().slice(0, 10) >= day) return [];
    return [
      {
        key: `arrived:${book.isbn13}`,
        isbn13: book.isbn13,
        title: book.title,
        day,
      },
    ];
  });
}

// To buy volumes coming out within a week, put on the list before that week
// began: someone who added it days before it's out has just read its day
export function waitingBooks(books: ToBuyBook[], today: string): WaitingItem[] {
  return books.flatMap((book) => {
    const day = fullDay(book.published);
    if (!day || day <= today) return [];
    if (-daysAgo(day, today) > SOON_WITHIN_DAYS) return [];
    const added = book.addedAt.toISOString().slice(0, 10);
    if (-daysAgo(day, added) <= SOON_WITHIN_DAYS) return [];
    return [
      {
        key: `waiting:${book.isbn13}`,
        isbn13: book.isbn13,
        title: book.title,
        day,
      },
    ];
  });
}

// To buy volumes with a copy at or under the price they named, new or used
// (they named the price: either kind is what they asked for). Only a price
// its store was asked lately. The key carries the price named, so naming a
// new one can be told again
export function targetHits(books: ToBuyBook[], now: Date): TargetItem[] {
  const freshSince = alertFreshSince(now).getTime();
  return books.flatMap((book) => {
    const target = book.alertCents;
    if (target == null) return [];
    const copies = [
      book.new ? { ...book.new, used: false } : null,
      book.used ? { ...book.used, used: true } : null,
    ]
      .filter((copy) => copy !== null)
      .filter(
        (copy) =>
          copy.checkedAt.getTime() >= freshSince && copy.cents <= target,
      )
      .sort((a, b) => a.cents - b.cents);
    const best = copies[0];
    if (!best) return [];
    return [
      {
        key: `target:${book.isbn13}:${target}`,
        isbn13: book.isbn13,
        title: book.title,
        cents: best.cents,
        targetCents: target,
        store: best.store,
        used: best.used,
      },
    ];
  });
}

// "soon:812:15" as the preorder it once was: "preorder:812:15"
export const preorderKey = (item: ReleaseItem) =>
  `preorder:${item.key.slice(item.key.indexOf(":") + 1)}`;
// in digest_items once a reader's preorders have been looked at the first
// time (pushSender.ts): what was known before then is never sent as new
export const PREORDERS_SEEN = "preorder:seen";

// Less what alerts have told them already (`told`: their alert items, with
// no "push:" in front)
export function withoutTold(
  news: PushNews,
  told: { item: string; sentAt: Date }[],
  now: Date,
): PushNews {
  const sentAt = new Map(told.map((t) => [t.item, t.sentAt.getTime()]));
  // a price they named is told again only after a while, as a plain drop
  // is: the same sale isn't news twice, but next season's is
  const againAfter = now.getTime() - DROP_AGAIN_DAYS * DAY_MS;
  // a book whose named price is met is told by that alert, never as a plain
  // drop: judged before what's told is taken away, so it holds while that
  // alert is still on its way (claimed, not yet marked told)
  const named = new Set(news.targets.map((item) => item.isbn13));
  const left = withoutSent(news, told, now);
  // told already as a To buy book, before its series was on their shelf
  const toldAs = (kind: "arrived" | "waiting", item: ReleaseItem) =>
    Boolean(item.isbn13) && sentAt.has(`${kind}:${item.isbn13}`);
  // and the other way round: told by the shelf, before its alerts counted
  // for the To buy list too
  const toldByShelf = (items: ReleaseItem[]) =>
    new Set(items.filter((i) => sentAt.has(i.key)).map((i) => i.isbn13));
  return {
    ...left,
    out: left.out.filter((item) => !toldAs("arrived", item)),
    soon: left.soon.filter(
      (item) => !toldAs("waiting", item) && !toldAs("arrived", item),
    ),
    // (nor one the shelf says is out: the two lists can differ by days)
    waiting: news.waiting.filter(
      (item) =>
        !sentAt.has(item.key) &&
        !toldByShelf(news.soon).has(item.isbn13) &&
        !news.out.some((o) => o.isbn13 === item.isbn13),
    ),
    drops: left.drops.filter((item) => !named.has(item.isbn13)),
    ahead: news.ahead.filter((item) => !sentAt.has(preorderKey(item))),
    arrived: news.arrived.filter(
      (item) =>
        !sentAt.has(item.key) && !toldByShelf(news.out).has(item.isbn13),
    ),
    targets: news.targets.filter(
      (item) => (sentAt.get(item.key) ?? -Infinity) < againAfter,
    ),
  };
}

// One batch a day: the day's batch is marked "batch:<their day>" when it's
// sent, so a reader hears no more until tomorrow on their own clock. A price
// they named (sent the moment it's found) doesn't count
export const batchKey = (day: string) => `batch:${day}`;
export const alertedToday = (
  told: { item: string; sentAt: Date }[],
  day: string,
) => told.some((t) => t.item === batchKey(day));

// The push services browsers use. A device's address is only ever sent to
// if it's one of theirs: anything else could be an address inside our own
// network, made to look like a device
const PUSH_SERVICES = [
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
];
export function isPushService(endpoint: string) {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port) return false;
  return PUSH_SERVICES.some(
    (host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
  );
}

const daysAgo = (day: string, today: string) =>
  Math.round((Date.parse(today) - Date.parse(day)) / DAY_MS);

// "Dec 22"
const SHORT_DAY = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
// how a book out lately is said: its day, once it isn't today or yesterday
function outWhen(day: string, today: string) {
  const ago = daysAgo(day, today);
  if (ago === 0) return "Out today.";
  if (ago === 1) return "Out yesterday.";
  return `Out ${SHORT_DAY.format(new Date(`${day}T00:00:00Z`))}.`;
}

const money = (cents: number, country: "us" | "ca") =>
  `${country === "ca" ? "CA$" : "$"}${(cents / 100).toFixed(2)}`;

function releaseAlert(
  item: ReleaseItem,
  today: string,
  shelfOnly = false,
): Alert {
  const when = outWhen(item.day, today);
  return {
    kind: "releases",
    // told as the To buy list's too, on it or not: that list can learn the
    // day later, and the series can be added again under another id
    keys: [
      `push:${item.key}`,
      ...(item.isbn13 ? [`push:arrived:${item.isbn13}`] : []),
    ],
    isbn13: item.isbn13,
    onShelf: true,
    when,
    title: `${item.series} ${item.book} is out`,
    body: `${when} ${tapTo(shelfOnly)}`,
    url: bookUrl(item, shelfOnly),
    tag: `out-${item.mangaId}`,
  };
}

function dropAlert(item: DropItem, country: "us" | "ca"): Alert {
  return {
    kind: "prices",
    isbn13: item.isbn13,
    toBuy: item.toBuy,
    price: `${money(item.cents, country)} at ${item.store}, usually ${money(item.usualCents, country)}.`,
    keys: [`push:${item.key}`],
    title: `${item.title}: ${money(item.cents, country)}`,
    body: `At ${item.store}. Usually ${money(item.usualCents, country)}.`,
    url: `/prices/${item.isbn13}?via=push-drop`,
    tag: `drop-${item.isbn13}`,
  };
}

export function targetAlert(item: TargetItem, country: "us" | "ca"): Alert {
  return {
    kind: "prices",
    // the plain price drop for the same book is told by this too
    keys: [`push:${item.key}`, `push:drop:${item.isbn13}`],
    title: `${item.title}: ${money(item.cents, country)}`,
    body: `${item.used ? "Used, at" : "At"} ${item.store}. Under your ${money(item.targetCents, country)}.`,
    url: `/prices/${item.isbn13}?via=push-target`,
    tag: `drop-${item.isbn13}`,
  };
}

function arrivedAlert(item: ArrivedItem, today: string): Alert {
  const when = outWhen(item.day, today);
  return {
    kind: "releases",
    keys: [`push:${item.key}`],
    isbn13: item.isbn13,
    toBuy: true,
    when,
    title: `${item.title} is out`,
    body: `${when} It's on your To buy list.`,
    url: `/prices/${item.isbn13}?via=push-arrived`,
    tag: `out-${item.isbn13}`,
  };
}

// "tomorrow", "in 5 days"
const inDays = (day: string, today: string) => {
  const days = -daysAgo(day, today);
  return days === 1 ? "tomorrow" : `in ${days} days`;
};
const dayWords = (day: string) =>
  `${DAY_WORDS.format(new Date(`${day}T00:00:00Z`))}.`;

function waitingAlert(item: WaitingItem, today: string): Alert {
  return {
    kind: "releases",
    keys: [`push:${item.key}`],
    isbn13: item.isbn13,
    toBuy: true,
    when: dayWords(item.day),
    title: `${item.title} comes out ${inDays(item.day, today)}`,
    body: `${dayWords(item.day)} It's on your To buy list.`,
    url: `/prices/${item.isbn13}?via=push-soon`,
    tag: `out-${item.isbn13}`,
  };
}

// a release alert opens the book's own prices when its ISBN is known (the
// stores, cheapest first: one tap from buying), else its series' page. The
// link says it came from an alert (counted: stats/messageVisits.ts)
// (shelf-only mode: always its series' page, with nothing about buying)
const bookUrl = (item: ReleaseItem, shelfOnly = false) =>
  `${item.isbn13 && !shelfOnly ? `/prices/${item.isbn13}` : `/details/${item.mangaId}`}?via=push-${item.kind === "out" ? "out" : "soon"}`;
const tapTo = (shelfOnly: boolean) =>
  shelfOnly ? "Tap to see the series." : "Tap to see where to buy it.";

// a book due in this many days is worth an alert of its own
export const SOON_WITHIN_DAYS = 7;

const DAY_WORDS = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

function comingAlert(
  item: ReleaseItem,
  today: string,
  shelfOnly = false,
): Alert {
  return {
    kind: "releases",
    // this close, "up for preorder" would be a second alert for one book:
    // it's told by this one
    keys: [
      `push:${item.key}`,
      `push:${preorderKey(item)}`,
      ...(item.isbn13 ? [`push:waiting:${item.isbn13}`] : []),
    ],
    isbn13: item.isbn13,
    onShelf: true,
    when: dayWords(item.day),
    title: `${item.series} ${item.book} comes out ${inDays(item.day, today)}`,
    body: `${dayWords(item.day)} ${tapTo(shelfOnly)}`,
    url: bookUrl(item, shelfOnly),
    tag: `soon-${item.mangaId}`,
  };
}

// (shelf-only mode: when it comes out, never "up for preorder")
function preorderAlert(item: ReleaseItem, shelfOnly = false): Alert {
  return {
    kind: "releases",
    keys: [`push:${preorderKey(item)}`],
    isbn13: item.isbn13,
    onShelf: true,
    when: `Out ${dayWords(item.day)}`,
    title: shelfOnly
      ? `${item.series} ${item.book} comes out ${DAY_WORDS.format(new Date(`${item.day}T00:00:00Z`))}`
      : `${item.series} ${item.book} is up for preorder`,
    body: shelfOnly
      ? tapTo(true)
      : `Out ${DAY_WORDS.format(new Date(`${item.day}T00:00:00Z`))}. ${tapTo(false)}`,
    url: bookUrl(item, shelfOnly),
    tag: `soon-${item.mangaId}`,
  };
}

// A reader's alerts, from their news less what's been sent before, the
// most pressing first, of the kinds they want. One book is one alert: a To
// buy volume that's also their shelf's next is told as the shelf's, and a
// book a week off is "comes out", not "up for preorder" as well. Prices
// they named aren't here: they go on their own, at once (targetAlert)
export function alertsFrom(
  news: PushNews,
  today: string,
  country: "us" | "ca" = "us",
  now = new Date(`${today}T12:00:00Z`),
  kinds: Set<AlertKind> = new Set(["releases", "prices"]),
  // shelf-only mode: release alerts open their series, never a store
  shelfOnly = false,
): Alert[] {
  const out = news.out.filter(
    (item) => daysAgo(item.day, today) <= OUT_WITHIN_DAYS,
  );
  const daysTo = (item: ReleaseItem) => -daysAgo(item.day, today);
  const soon = news.soon.filter(
    (item) =>
      daysTo(item) >= 1 &&
      daysTo(item) <= SOON_WITHIN_DAYS &&
      // the To buy list says it's out: never both
      (shelfOnly || !news.arrived.some((a) => a.isbn13 === item.isbn13)),
  );
  const preorders = news.ahead.filter(
    (item) => daysTo(item) > SOON_WITHIN_DAYS,
  );
  // the shelf's alert says it for the To buy list's copy of the book
  const andToBuy = (
    alert: Alert,
    item: ReleaseItem,
    theirs: { isbn13: string }[],
  ): Alert => {
    const same = theirs.find((b) => b.isbn13 === item.isbn13);
    return same ? { ...alert, toBuy: !shelfOnly } : alert;
  };
  const outAlerts = out.map((item) =>
    andToBuy(releaseAlert(item, today, shelfOnly), item, news.arrived),
  );
  const outIsbns = new Set(out.map((item) => item.isbn13));
  const soonIsbns = new Set(soon.map((item) => item.isbn13));
  const waiting = shelfOnly
    ? []
    : news.waiting.filter((item) => !soonIsbns.has(item.isbn13));
  // (prices hidden: a To buy volume is never told on its own, its link is
  // its prices)
  const arrived = shelfOnly
    ? []
    : news.arrived.filter((item) => !outIsbns.has(item.isbn13));
  // a book they named a price for is told by that alert, not as a drop too
  // (withoutTold); and a drop only from a price asked lately
  const named = new Set(news.targets.map((item) => item.isbn13));
  const freshSince = alertFreshSince(now).getTime();
  const drops = news.drops.filter(
    (item) =>
      !named.has(item.isbn13) && (item.checkedAt?.getTime() ?? 0) >= freshSince,
  );
  return [
    ...outAlerts,
    ...arrived.map((item) => arrivedAlert(item, today)),
    ...soon.map((item) =>
      andToBuy(comingAlert(item, today, shelfOnly), item, news.waiting),
    ),
    ...waiting.map((item) => waitingAlert(item, today)),
    ...drops.map((item) => dropAlert(item, country)),
    ...preorders.map((item) => preorderAlert(item, shelfOnly)),
  ].filter((alert) => kinds.has(alert.kind));
}

// The first alert is the one whose words are shown. When its book has both a
// release and a price drop today, they're one line ("Out today. $8.99 at
// Amazon, usually $12.99."). Every other alert stays in the batch: a price
// held back for tomorrow would often be too old to send by then
function oneABook(alerts: Alert[]): Alert[] {
  const isbn13 = alerts[0]?.isbn13;
  if (!isbn13) return alerts;
  const its = alerts.filter((a) => a.isbn13 === isbn13);
  const release = its.find((a) => a.when);
  const drop = its.find((a) => a.price);
  if (!release || !drop) return alerts;
  return [
    {
      ...release,
      keys: [...release.keys, ...drop.keys],
      body: `${release.when} ${drop.price}`,
    },
    ...alerts.filter((a) => a !== release && a !== drop),
  ];
}

// Where a tap on several things at once goes: To buy when they're all on
// that list, or the first is only there; the first one's prices when they're
// all prices; else New, on its volumes (a chapter reader's opens on chapters)
const NEW_PAGE = "/new-releases";
function batchUrl(alerts: Alert[]) {
  const [first] = alerts;
  if (alerts.every((a) => a.toBuy)) return "/to-buy?via=push-today";
  if (alerts.every((a) => a.kind === "prices")) return first!.url;
  if (first!.toBuy && !first!.onShelf) return "/to-buy?via=push-today";
  return `${NEW_PAGE}?side=volumes&via=push-today`;
}

// The day's alerts as one: a phone buzzes once a day at most. One thing is
// said as itself; more is the first, with the rest counted under it, and a
// tap opens where they are (batchUrl). Null with nothing to say
export function batchOf(all: Alert[]): Alert | null {
  const alerts = oneABook(all);
  const [first, ...rest] = alerts;
  if (!first) return null;
  if (!rest.length) return first;
  const also =
    rest.length === 1
      ? `Also: ${rest[0]!.title}.`
      : `Also: ${rest[0]!.title}, and ${rest.length - 1} more.`;
  return {
    // a price channel only when it's all prices
    kind: alerts.every((a) => a.kind === "prices") ? "prices" : "releases",
    keys: alerts.flatMap((alert) => alert.keys),
    title: first.title,
    body: `${first.body} ${also}`,
    url: batchUrl(alerts),
    tag: "today",
  };
}

// what a browser is sent: the alert, as its service worker reads it
// (client public/sw.js "push"). The New tab's address there is the shelf's;
// "/new-releases", which the phone app opens it by, is a help page
export const payloadOf = (alert: Alert) =>
  JSON.stringify({
    title: alert.title,
    body: alert.body,
    url: alert.url.startsWith(`${NEW_PAGE}?`)
      ? alert.url.replace(`${NEW_PAGE}?`, "/shelf?tab=new&")
      : alert.url,
    tag: alert.tag,
  });

// a link with where it came from, before any "#" (else it'd be lost there)
export function withVia(url: string, via: string) {
  const [path = "", hash] = url.split(/#(.*)/s);
  const tagged = `${path}${path.includes("?") ? "&" : "?"}via=${via}`;
  return hash === undefined ? tagged : `${tagged}#${hash}`;
}
