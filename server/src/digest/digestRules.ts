// What goes in a reader's weekly email, worked out from what's already
// saved: nothing here asks a store, a catalog or the database.
//
// Three kinds of news, each said once (an item's `key` is remembered in
// digest_items):
//   out    the next book of a series they collect came out lately
//   soon   their next book has a day, and it's near
//   drop   a volume on their To buy list costs clearly less than usual
//
// Only what is certain is said. A release needs its day in full
// ("2026-11-24"): a month alone, or no date, and nothing is claimed. News is
// for someone caught up, as on the New tab: a reader three books behind has
// a backlog, not news. And what they've said "Seen it" to on the site, or
// hidden there, is never mailed: an email can't know less than the page.
import { bookName, type EditionLine } from "../prices/editionLines.js";
import { comesAfter, editionPlaceOf } from "../util/shelf/editionPlace.js";
import { pastTheEdition } from "../util/shelf/pastTheEdition.js";
import type { ListedVolume } from "../collector/shelfMath.js";
import type { TargetItem } from "../push/pushRules.js";

const DAY_MS = 24 * 60 * 60 * 1000;
// a book that came out up to this long ago is still news
export const NEW_FOR_DAYS = 45;
// a book due within this long is worth a line
export const SOON_WITHIN_DAYS = 60;
// the email's own reach: a book due this far ahead is news there (up for
// preorder), and a reader this many books behind still hears of the newest
export const EMAIL_SOON_DAYS = 180;
export const EMAIL_BEHIND_UP_TO = 2;
// a price counts as a drop at this share of the usual price or less, and
// when that saves at least a dollar
export const DROP_SHARE = 0.85;
export const DROP_LEAST_CENTS = 100;
// a price is only quoted if its store was asked this lately
export const PRICE_FRESH_DAYS = 3;
// the same volume's price isn't mailed again for this long
export const DROP_AGAIN_DAYS = 28;

// a series on their shelf, with what the saved lists know of it
export type DigestSeries = {
  mangaId: number;
  name: string;
  // the series' cover, for the email when a volume has none of its own
  image?: string | null;
  readVolume: number | null;
  // the volumes they own
  owned: number[];
  // the series' single volumes, as its saved list has them
  volumes: ListedVolume[];
  // the edition they collect it in, when they do; the series' other
  // editions, and the books they've recorded (which of those they've bought)
  line: EditionLine | null;
  others?: EditionLine[];
  recorded?: { edition: string; volumes: number[] }[];
  // the newest release they've said "Seen it" to on the site, and the
  // volumes they've hidden there one at a time
  seenVolume: number | null;
  hiddenVolumes: number[];
  // an edition's books hidden one at a time ("vizbig:5")
  hiddenBooks?: string[];
};

// a volume they've dismissed on the site (releaseStatus.ts isHidden)
const dismissed = (series: DigestSeries, volume: number) =>
  volume <= (series.seenVolume ?? 0) || series.hiddenVolumes.includes(volume);

// an edition's book they've dismissed: hidden as that book ("vizbig:5", New's
// Hide or the series page's x), or seen up to its first volume (as a book
// was hidden before books had keys: Definitive 4, vols. 10-12, as 10).
// Never by a single volume hidden with its number: that's another thing
// (client lib/editionNews.ts forEdition reads it the same way)
const bookDismissed = (
  series: DigestSeries,
  bookKey: string,
  firstVolume: number,
) =>
  firstVolume <= (series.seenVolume ?? 0) ||
  (series.hiddenBooks ?? []).includes(bookKey);

export type ReleaseItem = {
  key: string;
  kind: "out" | "soon";
  mangaId: number;
  series: string;
  // "Vol. 15", "VIZBIG 13"
  book: string;
  // the day it came out or comes out, "2026-11-24"
  day: string;
  // the book itself, when the saved list names it (a To buy alert about
  // the same book is then not sent as well: push/pushRules.ts)
  isbn13?: string | null;
  // its cover (else the series'), for the email
  coverUrl?: string | null;
  // how many of the series' volumes they own, for the email ("You own 14");
  // not for a series they collect in an edition (its books aren't volumes)
  owned?: number;
};

export type DropItem = {
  key: string;
  kind: "drop";
  isbn13: string;
  // "Vagabond, Vol. 12"
  title: string;
  cents: number;
  usualCents: number;
  store: string;
  // when its store was asked (an alert wants a fresher price than an email)
  checkedAt?: Date;
};

export type Digest = {
  out: ReleaseItem[];
  soon: ReleaseItem[];
  drops: DropItem[];
  // a To buy volume at or under the price they named (the email's; the
  // phone alerts have their own)
  targets?: TargetItem[];
};

const fullDay = (published?: string | null) =>
  /^\d{4}-\d{2}-\d{2}$/.test(published ?? "") ? published! : null;
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

// out lately, or due soon, or neither (null): by its day alone
function whenOf(
  day: string,
  today: string,
  soonWithin: number,
): "out" | "soon" | null {
  if (day <= today)
    return daysBetween(day, today) <= NEW_FOR_DAYS ? "out" : null;
  return daysBetween(today, day) <= soonWithin ? "soon" : null;
}

// a series collected in single volumes: the volume after their furthest
function singleVolumeNews(
  series: DigestSeries,
  today: string,
  soonWithin: number,
  // books out after their furthest that still count as news (the email's)
  behindUpTo = 0,
): ReleaseItem | null {
  if (behindUpTo > 0)
    return emailSingleNews(series, today, soonWithin, behindUpTo);
  const whole = series.owned.filter((v) => Number.isInteger(v) && v >= 1);
  const furthest = Math.max(0, series.readVolume ?? 0, ...whole);
  // nothing of it yet: it isn't theirs to hear about
  if (furthest < 1) return null;
  const numbered = (n: number) => series.volumes.find((v) => v.volume === n);
  const next = numbered(furthest + 1);
  const day = fullDay(next?.published);
  if (!day) return null;
  const kind = whenOf(day, today, soonWithin);
  if (!kind) return null;
  // out, and the one after it is out too: they're behind, which isn't news.
  // (One after it with no day may be out as well, so nothing is claimed)
  const after = numbered(furthest + 2);
  if (kind === "out" && after) {
    const afterDay = fullDay(after.published);
    if (!afterDay || afterDay <= today) return null;
  }
  const volume = furthest + 1;
  if (dismissed(series, volume)) return null;
  return {
    key: `${kind}:${series.mangaId}:${volume}`,
    kind,
    mangaId: series.mangaId,
    series: series.name,
    book: `Vol. ${volume}`,
    day,
    isbn13: next?.isbn13?.trim() || null,
  };
}

// The email's own reading of a series in single volumes: the run of
// volumes out since their furthest, each by its full day come, unbroken.
// Where it stops (a day still to come, a month alone, no day) nothing more
// is claimed, so a caught-up reader hears "Vol. 15 is out" even when
// vol. 16 has only a month. A short run ("Vol. 15-16") is told by its
// newest, while that one is new; a longer one is a backlog, not news.
// Nothing out: what's coming, as for the alerts
function emailSingleNews(
  series: DigestSeries,
  today: string,
  soonWithin: number,
  behindUpTo: number,
): ReleaseItem | null {
  const whole = series.owned.filter((v) => Number.isInteger(v) && v >= 1);
  const furthest = Math.max(0, series.readVolume ?? 0, ...whole);
  if (furthest < 1) return null;
  const numbered = (n: number) => series.volumes.find((v) => v.volume === n);
  let last = furthest;
  let lastDay: string | null = null;
  for (let n = furthest + 1; ; n++) {
    const d = fullDay(numbered(n)?.published);
    if (!d || d > today) break;
    last = n;
    lastDay = d;
  }
  if (last === furthest || !lastDay)
    return singleVolumeNews(series, today, soonWithin, 0);
  if (last - furthest > behindUpTo + 1) return null;
  if (daysBetween(lastDay, today) > NEW_FOR_DAYS) return null;
  if (dismissed(series, last)) return null;
  // the ones dismissed at its start aren't named
  let first = furthest + 1;
  while (first < last && dismissed(series, first)) first++;
  return {
    key: `out:${series.mangaId}:${last}`,
    kind: "out",
    mangaId: series.mangaId,
    series: series.name,
    book: first === last ? `Vol. ${last}` : `Vol. ${first}-${last}`,
    day: lastDay,
    // the first they lack: its prices are the next to buy
    isbn13: numbered(first)?.isbn13?.trim() || null,
  };
}

// a series collected as an edition: the book after their furthest
function editionNews(
  series: DigestSeries,
  line: EditionLine,
  today: string,
  soonWithin: number,
): ReleaseItem | null {
  const place = editionPlaceOf(line, series.readVolume, series.owned, today, {
    others: series.others,
    recorded: series.recorded,
  });
  // every book of it theirs, none missing before their furthest either:
  // what comes after (pastEditionNews). With books of it missing, they're
  // behind in their own edition, which is a backlog, not news
  if (place.next == null && place.upTo != null)
    return place.behind === 0
      ? pastEditionNews(series, place, today, soonWithin)
      : null;
  const day = fullDay(place.nextPublished);
  if (place.upTo == null || place.next == null || !day) return null;
  const kind = whenOf(day, today, soonWithin);
  if (!kind) return null;
  // out and the only one they lack; or coming, with every book out theirs
  if (place.behind !== (kind === "out" ? 1 : 0)) return null;
  // dismissed on the site: hidden as this book by New's Hide or the series
  // page's x (client pages/Home/shelfViews.ts hideOf, pages/Details/
  // releaseNews.ts), or seen up to its last volume. A single volume hidden
  // with a number it holds never silences the book
  const book = line.books.find((b) => b.number === place.next);
  if (
    book &&
    bookDismissed(
      series,
      `${line.key}:${book.number}`,
      Math.min(...book.volumes),
    )
  )
    return null;
  return {
    key: `${kind}:${series.mangaId}:${line.key}${place.next}`,
    kind,
    mangaId: series.mangaId,
    series: series.name,
    book: bookName(line.label, place.next),
    day,
    isbn13: book?.isbn13?.trim() || null,
  };
}

// Their edition has run out (Definitive ends at book 4): what comes after
// is bought in other editions' books or single volumes (util/shelf/
// pastTheEdition.ts). Another edition's book is news when it's the only
// thing past their edition they don't have, and came out lately ("VIZBIG 12
// is out"). Only single volumes past it: the single volume news, which
// knows days still to come too ("Vol. 37 comes out Mar 4"). Anything more
// to get is a backlog, not news
function pastEditionNews(
  series: DigestSeries,
  place: ReturnType<typeof editionPlaceOf>,
  today: string,
  soonWithin: number,
): ReleaseItem | null {
  const mine = new Set(series.owned);
  // the single volumes past their edition that they don't have and that
  // are out (no date: out, as an edition's book; a month alone: from its
  // 1st, as the release check reads it)
  const comesLater = (published?: string | null) =>
    comesAfter(published, today);
  const wanted = series.volumes.flatMap((v) =>
    v.volume != null &&
    v.volume > (place.endsAt ?? 0) &&
    !mine.has(v.volume) &&
    !comesLater(v.published)
      ? [{ volume: v.volume, isbn13: v.isbn13, title: v.title }]
      : [],
  );
  const toBuy = pastTheEdition(wanted, place.others);
  if (!toBuy.some((b) => b.book))
    return singleVolumeNews(series, today, soonWithin);
  const only = toBuy.length === 1 ? toBuy[0]! : null;
  if (!only?.book) return null;
  // its own day, in full: none, and nothing is claimed
  const day = fullDay(only.published);
  if (!day || whenOf(day, today, soonWithin) !== "out") return null;
  // dismissed on the site, as editionNews
  if (
    bookDismissed(
      series,
      `${only.book.key}:${only.book.number}`,
      Math.min(...only.volumes),
    )
  )
    return null;
  // keyed as the edition's own news is ("out:7:vizbig12"), so the same book
  // isn't mailed twice if they later collect that edition
  return {
    key: `out:${series.mangaId}:${only.book.key}${only.book.number}`,
    kind: "out",
    mangaId: series.mangaId,
    series: series.name,
    book: only.name,
    day,
    isbn13: only.isbn13?.trim() || null,
  };
}

// a release's cover: its own volume's from the saved list, else the
// series'; and how many they own
function withCover(item: ReleaseItem, series: DigestSeries): ReleaseItem {
  const own =
    (item.isbn13 &&
      series.volumes.find((v) => v.isbn13?.trim() === item.isbn13)?.coverUrl) ||
    null;
  const coverUrl = own || series.image || null;
  // whole volumes only: a .5 or a special isn't one of the run
  const owned = series.line ? 0 : series.owned.filter(Number.isInteger).length;
  return {
    ...item,
    ...(coverUrl ? { coverUrl } : {}),
    ...(owned ? { owned } : {}),
  };
}

// `soonWithin`: how far ahead a coming book still counts. The email's 60
// days by default; the phone alerts ask for every one with a day, however
// far (a book going up for preorder is their news: push/pushRules.ts)
export function releaseNews(
  shelf: DigestSeries[],
  today: string,
  soonWithin = SOON_WITHIN_DAYS,
  // the email's: a short run of books they're behind on still counts
  behindUpTo = 0,
) {
  const items = shelf.flatMap((series) => {
    const item = series.line
      ? editionNews(series, series.line, today, soonWithin)
      : singleVolumeNews(series, today, soonWithin, behindUpTo);
    return item ? [withCover(item, series)] : [];
  });
  const byDay = (a: ReleaseItem, b: ReleaseItem) => a.day.localeCompare(b.day);
  return {
    // the newest out first; the soonest coming first
    out: items.filter((i) => i.kind === "out").sort((a, b) => byDay(b, a)),
    soon: items.filter((i) => i.kind === "soon").sort(byDay),
  };
}

// a volume on their To buy list, with its cheapest new copy on file
export type PricedVolume = {
  isbn13: string;
  title: string;
  cents: number;
  store: string;
  // when that store was last asked
  checkedAt: Date;
  // the volume's usual new price: the middle of every one saved. Null with
  // no history to compare against
  usualCents: number | null;
};

export function priceDrops(volumes: PricedVolume[], now: Date): DropItem[] {
  const freshSince = now.getTime() - PRICE_FRESH_DAYS * DAY_MS;
  return volumes
    .filter(
      (v) =>
        v.usualCents != null &&
        v.checkedAt.getTime() >= freshSince &&
        v.cents <= v.usualCents * DROP_SHARE &&
        v.usualCents - v.cents >= DROP_LEAST_CENTS,
    )
    .map((v) => ({
      key: `drop:${v.isbn13}`,
      kind: "drop" as const,
      isbn13: v.isbn13,
      title: v.title,
      cents: v.cents,
      usualCents: v.usualCents!,
      store: v.store,
      checkedAt: v.checkedAt,
    }))
    .sort((a, b) => b.usualCents - b.cents - (a.usualCents - a.cents));
}

// Less what they've been told already. A release is told once, ever. A
// price is told again only after a while: the same sale isn't news weekly
export function withoutSent(
  digest: Digest,
  sent: { item: string; sentAt: Date }[],
  now: Date,
): Digest {
  const sentAt = new Map(sent.map((s) => [s.item, s.sentAt.getTime()]));
  const dropAgainAfter = now.getTime() - DROP_AGAIN_DAYS * DAY_MS;
  return {
    out: digest.out.filter((i) => !sentAt.has(i.key)),
    soon: digest.soon.filter((i) => !sentAt.has(i.key)),
    drops: digest.drops.filter(
      (i) => (sentAt.get(i.key) ?? 0) < dropAgainAfter,
    ),
    // (a price at their target is told again after a while, as a drop is)
    targets: (digest.targets ?? []).filter(
      (i) => (sentAt.get(i.key) ?? 0) < dropAgainAfter,
    ),
  };
}

export const isEmpty = (d: Digest) =>
  d.out.length + d.soon.length + d.drops.length + (d.targets?.length ?? 0) ===
  0;
// (a price target told stands for that volume's plain drop too, as the
// alerts do: push/pushRules.ts targetAlert)
export const keysOf = (d: Digest) => [
  ...[...d.out, ...d.soon, ...d.drops, ...(d.targets ?? [])].map((i) => i.key),
  ...(d.targets ?? []).map((t) => `drop:${t.isbn13}`),
];

// the most lines of each kind one email carries: the rest wait for the site
export const MOST_PER_KIND = 8;
