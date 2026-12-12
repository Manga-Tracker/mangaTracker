// What a series' page says about new releases, worked out from what's loaded:
// how many books the little shelf draws, and the red "it's out" bar. No
// requests are made here.
//
// The red bar is news for someone who's caught up, never a list of what
// they're behind on (Buy next and the New tab's piles do that):
//   volumes: they have every English volume but the newest, just out
//            ("Vol. 44 is out!"), or all of them and the next is up for
//            preorder ("Vol. 44 comes out Dec 12")
//   chapters: they've read up to the one before the newest ("Ch. 124 is
//            out!"), or the newest and the next has a date ("Ch. 125
//            expected Dec 3")
// Never Japan's. Its × marks that one release seen, so the next brings the
// bar back. Volume news comes first when there's both
import { onSale, outLongAgo } from "../../lib/releaseDate";
import { formatReleaseDate } from "../../lib/releaseDates";
import { formatCents, volumePath } from "../../lib/prices";
import { editionRelease, todayOf } from "../../lib/editionNews";
import { fullDayOf } from "../../lib/editionShelf";
import { pastTheEdition } from "../../lib/pastTheEdition";
import type { EditionLine } from "../../lib/editions";
import type { Manga, ReleaseData, ReleaseStatus } from "../../lib/types";
import type { BuyOptions } from "./useBuyOptions";

type Volume = BuyOptions["volumes"][number];

// the most the shelf ever draws
const MOST_BOOKS = 999;

// How many books the shelf holds: the most we know is out, and never fewer
// than they own. Until that's known (the answer is on its way, or we've
// never heard of the series) it's theirs and a few to tick next, and
// `isKnown` is false: a number to draw with, not one to tell them
export function shelfSize(
  highestOwned: number,
  // the latest volume out, as the release check found it
  latestOut: number | null,
  buyOptions: BuyOptions,
) {
  // as the shelf's finish math counts it: a volume known to be coming means
  // every one before it is out, listed or not (vol. 17 due: 16 is out)
  const coming = buyOptions.volumes.filter(
    (v) => onSale([v]).length === 0 && Number.isInteger(v.volume),
  );
  const firstComing = Math.min(...coming.map((v) => v.volume));
  const knownOut = Math.floor(
    Math.max(
      latestOut ?? 0,
      buyOptions.latest?.volume ?? 0,
      coming.length ? firstComing - 1 : 0,
    ),
  );
  const isKnown = knownOut > 0;
  const size = isKnown
    ? Math.max(knownOut, highestOwned)
    : Math.max(highestOwned + 3, 10);
  return { size: Math.min(MOST_BOOKS, size), isKnown };
}

// "2026-12-22" is that day wherever they are (read at noon, so no time zone
// moves it to the 21st); a month alone is "Mar 2027"
function preorderDay(published?: string | null) {
  if (!published) return "";
  const isAFullDate = /^\d{4}-\d{2}-\d{2}$/.test(published);
  if (isAFullDate)
    return formatReleaseDate(`${published}T12:00:00`) ?? published;
  const [year, month] = published.split("-").map(Number);
  if (!year || !month) return published;
  const monthName = new Date(year, month - 1, 1).toLocaleString("en-US", {
    month: "short",
  });
  return `${monthName} ${year}`;
}

export type Release = {
  // "Vol. 44 is out!", "Vol. 44 comes out Dec 12", "Ch. 124 is out!"
  headline: string;
  // the white button on the bar: buy or preorder the volume. Null when
  // there's no book to send them to
  link: { to: string; label: string } | null;
  // what its × silences: only this release. One that's out is marked seen
  // (as New's Hide does); one still coming (a preorder, an expected
  // chapter) is only silenced as a notice, so the day it's out the bar and
  // the New tab still say so
  // (for an edition's book, `book` is its key, "vizbig:5": the x hides that
  // book on its own, as New's Hide does, never the single volumes it holds)
  seen: {
    kind: "volume" | "chapter";
    number: number;
    upcoming: boolean;
    book?: string;
    // a single volume past an edition's end: the x hides it on its own
    // (Manga.hiddenVolumes), as New's Hide does, not everything up to it
    alone?: boolean;
  };
  // the volume the button sells, so Buy next doesn't offer it twice
  sellsIsbn: string | null;
};

type Asked = {
  manga: Manga;
  releaseStatus: ReleaseStatus | null;
  releaseData: ReleaseData | null;
  buyOptions: BuyOptions;
  // they collect an omnibus or deluxe line: a single volume isn't theirs
  collectsEdition: boolean;
  // that line, and the volumes they own: its next book is their news. And
  // where they are in it as the server works it out (manga.editionPlace),
  // with the other editions' books past its end
  edition?: {
    line: EditionLine;
    owned: number[];
    place?: Manga["editionPlace"];
  } | null;
  // release checks are switched on in Settings
  checksOn: boolean;
  planned: boolean;
  tracksChapters: boolean;
  // they track volumes (the series' setting and Track by): only then is
  // "read up to a volume" where they are, as the release check reads it
  // (server util/releases/releaseStatus.ts placeFor). Missing: by the
  // series' own setting
  tracksVolumes?: boolean;
  highestOwned: number;
  // a coming release whose notice they've closed (Details keeps these)
  upcomingClosed: (kind: "volume" | "chapter", number: number) => boolean;
};

const byNumber = (a: Volume, b: Volume) => a.volume - b.volume;

// how far they've read by the volume, when they track volumes
const readVolumeOf = ({ manga, tracksVolumes }: Asked) =>
  (tracksVolumes ?? manga.byVolume) ? (manga.readVolume ?? null) : null;

// a volume out now: its prices, with the price when we know one
const buyLink = (v: Volume) => ({
  to: volumePath(v.isbn13, v.title),
  label:
    v.knownPriceCents != null
      ? `Buy for ${formatCents(v.knownPriceCents)}`
      : "See prices",
});
// a volume not out yet: its page, where it can be preordered
const preorderLink = (v: Volume) => ({
  to: volumePath(v.isbn13, v.title),
  label: "Preorder",
});

// a book or volume they've closed: up to its last volume seen, or that
// volume hidden on its own, as the email reads it (server digest/
// digestRules.ts dismissed) and New's Hide saves it (pages/Home/
// shelfViews.ts hideOf)
const dismissedVolume = (
  manga: Pick<Manga, "seenVolume" | "hiddenVolumes">,
  volume: number,
) =>
  volume <= (manga.seenVolume ?? 0) ||
  (manga.hiddenVolumes ?? []).includes(volume);

// an edition's book they've closed: hidden as that book ("vizbig:5"), or seen
// up to its first volume (how a book was hidden before books had keys). Never by a single volume hidden with a number it
// holds (server digest/digestRules.ts bookDismissed, lib/editionNews.ts
// forEdition)
const dismissedBook = (
  manga: Pick<Manga, "seenVolume" | "hiddenBooks">,
  bookKey: string,
  firstVolume: number,
) =>
  firstVolume <= (manga.seenVolume ?? 0) ||
  (manga.hiddenBooks ?? []).includes(bookKey);

// The bar for someone collecting an edition: its next book, just out or
// with a day it comes out (lib/editionNews.ts editionRelease has the rule).
// Its × hides that book on its own (seen.book), as New's Hide does
function editionBookNews(asked: Asked): Release | null {
  if (!asked.edition) return null;
  const { line, owned } = asked.edition;
  const { manga } = asked;
  const news = editionRelease(line, owned, readVolumeOf(asked), todayOf());
  if (!news) return pastEditionNews(asked);
  const { book } = news;
  const name = `${line.label} ${book.number}`;
  const lastVolume = Math.max(...book.volumes);
  const bookKey = `${line.key}:${book.number}`;
  const to = book.isbn13 ? volumePath(book.isbn13, book.title ?? name) : null;
  if (!news.isOut) {
    if (asked.upcomingClosed("volume", lastVolume)) return null;
    return {
      headline: `${name} comes out ${preorderDay(news.day)}`,
      link: to ? { to, label: "Preorder" } : null,
      seen: { kind: "volume", number: lastVolume, upcoming: true },
      sellsIsbn: book.isbn13,
    };
  }
  if (dismissedBook(manga, bookKey, Math.min(...book.volumes))) return null;
  const price = book.knownPriceCents;
  const label = price != null ? `Buy for ${formatCents(price)}` : "See prices";
  return {
    headline: `${name} is out!`,
    link: to ? { to, label } : null,
    seen: {
      kind: "volume",
      number: lastVolume,
      upcoming: false,
      book: bookKey,
    },
    sellsIsbn: book.isbn13,
  };
}

// Their edition has run out (Definitive ends at book 4) and every book of it
// is theirs: what comes after, as New and the email say it (lib/
// pastTheEdition.ts, server digest/digestRules.ts pastEditionNews). Another
// edition's book is news when it's the only thing past their edition they
// don't have, and just out ("VIZBIG 12 is out!"). Only single volumes past
// it: the single volume news ("Vol. 37 is out!", "comes out Mar 4").
// Anything more to get is being behind, not news
function pastEditionNews(asked: Asked): Release | null {
  const place = asked.edition?.place;
  const endsAt = place?.endsAt;
  // the server's place for another edition than the page's (or none, from
  // an older server): nothing past it to go by
  if (!place || endsAt == null || place.label !== asked.edition?.line.label)
    return null;
  // books of their own edition still to get, or one still to come
  if (place.next != null || (place.behind ?? 0) > 0) return null;
  const owned = new Set(asked.edition!.owned);
  const wanted = onSale(asked.buyOptions.volumes)
    .filter((v) => v.volume > endsAt && !owned.has(v.volume))
    .map((v) => ({ volume: v.volume, isbn13: v.isbn13, title: v.title }));
  const toBuy = pastTheEdition(wanted, place.others ?? []);
  if (!toBuy.some((b) => b.book)) return singleVolumeNews(asked, true);
  const only = toBuy.length === 1 ? toBuy[0]! : null;
  if (!only?.book) return null;
  const day = fullDayOf(only.published);
  if (!day || day > todayOf() || outLongAgo(day)) return null;
  const lastVolume = Math.max(...only.volumes);
  const bookKey = `${only.book.key}:${only.book.number}`;
  if (dismissedBook(asked.manga, bookKey, Math.min(...only.volumes)))
    return null;
  return {
    headline: `${only.name} is out!`,
    link: only.isbn13
      ? {
          to: volumePath(only.isbn13, only.title ?? only.name),
          label: "See prices",
        }
      : null,
    seen: {
      kind: "volume",
      number: lastVolume,
      upcoming: false,
      book: bookKey,
    },
    sellsIsbn: only.isbn13,
  };
}

function volumeNews(asked: Asked): Release | null {
  if (asked.collectsEdition) return editionBookNews(asked);
  return singleVolumeNews(asked);
}

// a series collected in single volumes: the newest just out, or the next
// with a day, for someone caught up
function singleVolumeNews(
  asked: Asked,
  // past the end of their edition: what's out is hidden on its own
  pastEdition = false,
): Release | null {
  const alone = pastEdition ? { alone: true } : {};
  const { manga, buyOptions, releaseStatus } = asked;
  const whole = buyOptions.volumes.filter((v) => Number.isInteger(v.volume));
  const out = onSale(whole).sort(byNumber);
  const coming = whole.filter((v) => !out.includes(v)).sort(byNumber);
  // where they are: the furthest they own, or read when they keep their
  // place by volume without owning the books
  const place = Math.max(asked.highestOwned, readVolumeOf(asked) ?? 0);
  // a gap before that is being behind, not news
  if (!place || buyOptions.gaps.length > 0) return null;
  // closed: up to it seen, or it hidden on its own (New's Hide on a card
  // past an edition's end hides one volume), as the release check and the
  // email read it
  const closed = (volume: number) => dismissedVolume(manga, volume);

  // the catalog's list can be short (still loading, or a search that came
  // back thin) while the server knows a newer volume is out: its news, from
  // the server's own book, and never a preorder for what's already out
  const serverLatest = releaseStatus?.latestVolume ?? 0;
  if (serverLatest > (out.at(-1)?.volume ?? 0)) {
    const book = releaseStatus?.nextVolumeBook;
    if (
      place !== serverLatest - 1 ||
      releaseStatus?.nextVolume !== serverLatest ||
      !book ||
      closed(serverLatest)
    )
      return null;
    return {
      headline: `Vol. ${serverLatest} is out!`,
      link: { to: volumePath(book.isbn13, book.title), label: "See prices" },
      seen: { kind: "volume", number: serverLatest, upcoming: false, ...alone },
      sellsIsbn: book.isbn13,
    };
  }
  const newest = out.at(-1);
  if (!newest) return null;

  if (place === newest.volume - 1) {
    // out long ago (a list that only now has it): one to get, not news
    if (closed(newest.volume) || outLongAgo(newest.published)) return null;
    return {
      headline: `Vol. ${newest.volume} is out!`,
      link: buyLink(newest),
      seen: {
        kind: "volume",
        number: newest.volume,
        upcoming: false,
        ...alone,
      },
      sellsIsbn: newest.isbn13,
    };
  }
  const next = coming[0];
  if (
    place >= newest.volume &&
    next &&
    !closed(next.volume) &&
    !asked.upcomingClosed("volume", next.volume)
  ) {
    const day = preorderDay(next.published);
    return {
      headline: day
        ? `Vol. ${next.volume} comes out ${day}`
        : `Vol. ${next.volume} is coming`,
      link: preorderLink(next),
      seen: { kind: "volume", number: next.volume, upcoming: true },
      sellsIsbn: next.isbn13,
    };
  }
  return null;
}

// a chapter's news goes to the book that will hold it: the volume it's in
// when that's out or can be preordered, else the next volume coming
function chapterLink(asked: Asked) {
  const { buyOptions, releaseStatus } = asked;
  const holding = buyOptions.volumes.find(
    (v) => v.volume === releaseStatus?.nextChapterVolume,
  );
  if (holding)
    return onSale([holding]).length ? buyLink(holding) : preorderLink(holding);
  const coming = buyOptions.volumes
    .filter((v) => Number.isInteger(v.volume) && !onSale([v]).length)
    .sort(byNumber)[0];
  return coming ? preorderLink(coming) : null;
}

function chapterNews(asked: Asked): Release | null {
  const { manga, releaseStatus, releaseData } = asked;
  const read = manga.bookmark ?? 0;
  const latest = releaseStatus?.latestChapter ?? 0;
  if (!asked.tracksChapters || !read || !latest) return null;
  const seen = manga.seenChapter ?? 0;

  if (read === latest - 1 && seen < latest) {
    return {
      headline: `Ch. ${latest} is out!`,
      link: chapterLink(asked),
      seen: { kind: "chapter", number: latest, upcoming: false },
      sellsIsbn: null,
    };
  }
  // caught up: the next one, when it has a date still to come
  const next = releaseData?.chapter?.estimateRelease;
  const nextNumber = Number(next?.chapterNumber);
  const nextDay = next?.releaseDate ? new Date(next.releaseDate) : null;
  const when = formatReleaseDate(next?.releaseDate);
  if (
    read >= latest &&
    Number.isFinite(nextNumber) &&
    nextNumber > seen &&
    !asked.upcomingClosed("chapter", nextNumber) &&
    nextDay &&
    nextDay.getTime() > Date.now() &&
    when
  ) {
    return {
      headline: `Ch. ${nextNumber} expected ${when}`,
      link: chapterLink(asked),
      seen: { kind: "chapter", number: nextNumber, upcoming: true },
      sellsIsbn: null,
    };
  }
  return null;
}

export function releaseNews(asked: Asked) {
  if (!asked.releaseStatus || !asked.checksOn || asked.planned)
    return { release: null, hideNextTicket: false };
  const release = volumeNews(asked) ?? chapterNews(asked);
  // the bar sells the volume Buy next would: Buy next leaves it out,
  // unless the next is the newest, or it's all Buy next has (BuyStrip)
  const { next, latest } = asked.buyOptions;
  const hideNextTicket = Boolean(
    release?.sellsIsbn &&
    next?.isbn13 === release.sellsIsbn &&
    next.isbn13 !== latest?.isbn13,
  );
  return { release, hideNextTicket };
}
