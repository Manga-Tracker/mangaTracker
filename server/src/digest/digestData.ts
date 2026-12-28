// One reader's weekly email, gathered from the database: their shelf with
// the saved volume lists and edition lines, their To buy list with the
// prices on file, less what they've been told already. Database only: it
// never asks a store or a catalog, so building one costs nothing.
import { prisma } from "../config/prisma.js";
import { ownedSet } from "../collector/shelfMath.js";
import { shelfEditions, shelfSeries } from "../collector/shelfSeries.js";
import { getCheapestCopies } from "../models/priceHistory.js";
import { getUsualPrices, usualAt } from "../models/priceLists.js";
import { getSavedVolume } from "../models/savedVolumes.js";
import { isShelfOnly, type Prefs } from "../models/userQueries.js";
import { storedVolumeStartsOf } from "../util/releases/releaseCache.js";
import { placeFor } from "../util/releases/releaseStatus.js";
import { volumeOfChapter } from "../util/releases/volumeStarts.js";
import { isNovelName, priceName } from "../prices/lightNovel.js";
import { savedSeriesInfos } from "../prices/sources/anilist.js";
import type { SeriesInfo } from "../prices/types.js";
import { shopName } from "../prices/volumeNames.js";
import { readerClock } from "../push/readerTime.js";
import { seriesCoversOf } from "./emailCovers.js";
import { mailingAddress } from "../owner/siteSettings.js";
import {
  alertFreshSince,
  arrivedBooks,
  targetHits,
  waitingBooks,
  type PushNews,
  type ToBuyBook,
} from "../push/pushRules.js";
import {
  EMAIL_BEHIND_UP_TO,
  EMAIL_SOON_DAYS,
  newestReleases,
  PRICES_TOLD,
  priceDrops,
  releaseNews,
  surelyOut,
  withoutSent,
  type Digest,
  type DigestSeries,
  type PricedVolume,
} from "./digestRules.js";

// their shelf, as the rules read it
export async function shelfOf(
  userId: number,
  trackBy?: unknown,
  // a page of the series they changed most lately: for a job that shouldn't
  // read a huge shelf whole (collector/emailVolumes.ts)
  page?: { take: number; skip: number },
): Promise<DigestSeries[]> {
  const manga = await prisma.manga.findMany({
    where: { userId },
    ...(page && {
      orderBy: [{ updatedAt: "desc" as const }, { id: "desc" as const }],
      ...page,
    }),
  });
  const [listed, editions, infos] = await Promise.all([
    shelfSeries(manga),
    shelfEditions(manga),
    // AniList's name and cover for each, where they've been looked up, as
    // the owner has corrected them (the email goes without them rather than
    // not at all)
    savedSeriesInfos(manga.map((m) => priceName(m))).catch(
      () => new Map<string, SeriesInfo>(),
    ),
  ]);
  // (a light novel's row saved before novels were looked up as novels holds
  // the manga's name and cover: not used)
  const infoOf = (m: (typeof manga)[number]) => {
    const name = priceName(m);
    const info = infos.get(name);
    return info && isNovelName(name) && !isNovelName(info.name) ? null : info;
  };
  const volumesOf = new Map(listed.map((s) => [s.manga.id, s.volumes]));
  return manga.map((m) => ({
    mangaId: m.id,
    name: m.name,
    novel: isNovelName(priceName(m)),
    seriesCovers: seriesCoversOf({
      names: [priceName(m), infoOf(m)?.name],
      theirs: m.image,
      catalog: infoOf(m)?.coverUrl,
    }),
    // by the volume only when they track volumes, as the release check
    // reads it (util/releases/releaseStatus.ts placeFor): an old "read up
    // to vol. 12" a chapter reader still has saved isn't where they are
    readVolume: placeFor(m, trackBy).readVolume ?? null,
    owned: [...ownedSet(m)],
    volumes: volumesOf.get(m.id) ?? [],
    line: editions.get(m.id)?.line ?? null,
    others: editions.get(m.id)?.others ?? [],
    recorded: editions.get(m.id)?.recorded ?? [],
    seenVolume: m.seenVolume,
    hiddenVolumes: m.hiddenVolumes,
    hiddenBooks: m.hiddenBooks,
  }));
}

// For the alerts: someone reading by the chapter, with no volume read or
// owned, is placed by it, as their New tab does (util/releases/
// releaseStatus.ts): on chapter 38, in vol. 5, vol. 4 is done and vol. 5 is
// next. From what's saved only; a chapter we can't place says nothing
async function withChapterPlaces(
  userId: number,
  shelf: DigestSeries[],
  trackBy: unknown,
): Promise<DigestSeries[]> {
  const blank = shelf.filter(
    (s) => !s.novel && s.readVolume == null && !s.owned.length,
  );
  if (!blank.length) return shelf;
  const rows = await prisma.manga.findMany({
    where: { userId, id: { in: blank.map((s) => s.mangaId) } },
    select: { id: true, name: true, bookmark: true, byVolume: true },
  });
  const chapters = rows.flatMap((row) => {
    const { bookmark } = placeFor(row, trackBy);
    return bookmark ? [{ id: row.id, name: row.name, bookmark }] : [];
  });
  const starts = await storedVolumeStartsOf(chapters.map((c) => c.name));
  const done = new Map(
    chapters.flatMap(({ id, name, bookmark }) => {
      const holdsNext = volumeOfChapter(
        Math.floor(bookmark) + 1,
        starts.get(name) ?? [],
      );
      return holdsNext != null && holdsNext > 1
        ? [[id, holdsNext - 1] as const]
        : [];
    }),
  );
  return shelf.map((s) =>
    done.has(s.mangaId) ? { ...s, readVolume: done.get(s.mangaId)! } : s,
  );
}

// A volume's release day never changes once it's out, so it's asked of the
// saved lists once and remembered; one still to come (or unknown) is asked
// again, since its day can be set or moved
const cameOut = new Map<string, string>();
async function publishedOf(isbn13: string, today: string) {
  const known = cameOut.get(isbn13);
  if (known) return known;
  const saved = await getSavedVolume(isbn13).catch(() => null);
  const published = saved?.published ?? null;
  if (published && /^\d{4}-\d{2}-\d{2}$/.test(published) && published <= today)
    cameOut.set(isbn13, published);
  return published;
}

// their To buy list, each volume with its cheapest copies on file and the
// price they named. `forAlerts`: the phone alerts' list, with each one's
// release day (a volume they were waiting on, out now), and only copies
// asked about lately (an alert tells only a fresh price: an older, cheaper
// copy mustn't hide one)
async function toBuyBooksOf(
  userId: number,
  country: "us" | "ca",
  forAlerts: { today: string; now: Date } | null,
): Promise<ToBuyBook[]> {
  const withDays = forAlerts?.today ?? null;
  const checkedSince = forAlerts ? alertFreshSince(forAlerts.now) : null;
  const rows = await prisma.toBuy.findMany({
    where: { userId },
    select: { isbn13: true, addedAt: true, alertCents: true },
  });
  const isbns = rows.map((row) => row.isbn13.trim());
  if (!isbns.length) return [];
  const [books, copies] = await Promise.all([
    prisma.book.findMany({
      where: { isbn13: { in: isbns } },
      select: { isbn13: true, title: true },
    }),
    getCheapestCopies(isbns, undefined, country, checkedSince),
  ]);
  const titleOf = new Map(books.map((b) => [b.isbn13.trim(), b.title]));
  const copyOf = (
    copy: { cents: number; store: string; checkedAt: Date } | null,
  ) =>
    copy
      ? {
          cents: copy.cents,
          store: shopName(copy.store),
          checkedAt: copy.checkedAt,
        }
      : null;
  return Promise.all(
    rows.flatMap((row) => {
      const isbn13 = row.isbn13.trim();
      const title = titleOf.get(isbn13);
      if (!title) return [];
      return [
        (async () => ({
          isbn13,
          title,
          addedAt: row.addedAt,
          published: withDays ? await publishedOf(isbn13, withDays) : null,
          alertCents: row.alertCents,
          new: copyOf(copies.get(isbn13)?.new ?? null),
          used: copyOf(copies.get(isbn13)?.used ?? null),
        }))(),
      ];
    }),
  );
}

// the ones with a new copy on file, each with its usual price (what a
// plain price drop is measured against)
async function pricedVolumes(
  books: ToBuyBook[],
  country: "us" | "ca",
): Promise<PricedVolume[]> {
  const priced = books.filter((book) => book.new);
  if (!priced.length) return [];
  const usual = await getUsualPrices(
    priced.map((book) => book.isbn13),
    country,
  );
  return priced.map((book) => ({
    isbn13: book.isbn13,
    title: book.title,
    cents: book.new!.cents,
    store: book.new!.store,
    checkedAt: book.new!.checkedAt,
    usualCents: usualAt(book.new!.store, usual.get(book.isbn13)),
  }));
}

// The next volume of each series on their shelf, once it's out and not
// theirs yet: its price is watched too, not only their To buy list's (few
// keep one). Single volumes only (an edition's next book is its own
// question), each with its usual price. A To buy volume isn't counted twice
// each series' next volume as the email reads it: out, not theirs, not on
// their To buy list (that's priced as theirs). The background prices these
// ahead of the email too (collector/emailVolumes.ts)
export function shelfNextVolumes(
  shelf: DigestSeries[],
  onToBuy: Set<string>,
  today: string,
): { isbn13: string; title: string }[] {
  return shelf.flatMap((series) => {
    if (series.line) return [];
    const whole = series.owned.filter((v) => Number.isInteger(v) && v >= 1);
    const furthest = Math.max(0, series.readVolume ?? 0, ...whole);
    if (furthest < 1) return [];
    const volume = series.volumes.find((v) => v.volume === furthest + 1);
    const isbn13 = volume?.isbn13?.trim();
    const out = surelyOut(volume?.published, today);
    if (!isbn13 || !out || onToBuy.has(isbn13)) return [];
    return [
      {
        isbn13,
        title: volume!.title ?? `${series.name}, Vol. ${furthest + 1}`,
      },
    ];
  });
}

async function nextVolumesPriced(
  shelf: DigestSeries[],
  onToBuy: Set<string>,
  country: "us" | "ca",
  today: string,
  // only copies asked about since then: an alert's, as for To buy
  checkedSince: Date | null,
): Promise<PricedVolume[]> {
  const next = shelfNextVolumes(shelf, onToBuy, today);
  if (!next.length) return [];
  const isbns = next.map((n) => n.isbn13);
  const [copies, usual] = await Promise.all([
    getCheapestCopies(isbns, undefined, country, checkedSince),
    getUsualPrices(isbns, country),
  ]);
  return next.flatMap(({ isbn13, title }) => {
    const copy = copies.get(isbn13)?.new;
    if (!copy) return [];
    return [
      {
        isbn13,
        title,
        cents: copy.cents,
        store: shopName(copy.store),
        checkedAt: copy.checkedAt,
        usualCents: usualAt(copy.store, usual.get(isbn13)),
      },
    ];
  });
}

// A reader's news as it stands, before what they've been told is taken off,
// and what they've been told (by email, and as alerts on their phone: an
// alert's items start "push:"). The weekly email and the alerts both start
// from this
export async function newsFor(
  user: { id: number; prefs: unknown },
  now = new Date(),
  // the phone alerts' own three kinds as well (push/pushRules.ts)
  forAlerts = false,
  // the reader's own day (push/readerTime.ts); the server's by default
  today = now.toISOString().slice(0, 10),
) {
  const prefs = (user.prefs ?? {}) as Prefs;
  const country = prefs.country === "ca" ? "ca" : "us";
  // release checks switched off in settings: no release news this way either
  const wantsReleases = prefs.releaseChecks !== "off";
  const [shelf, toBuy, told] = await Promise.all([
    wantsReleases ? shelfOf(user.id, prefs.trackBy) : [],
    toBuyBooksOf(user.id, country, forAlerts ? { today, now } : null),
    prisma.digestItem.findMany({
      where: { userId: user.id },
      select: { item: true, sentAt: true },
    }),
  ]);
  // Prices only with a postal address in Settings: an email that sends
  // readers to stores (affiliate links) is commercial mail, which US law
  // (CAN-SPAM) says must carry one. Without it the email is their shelf's
  // news alone, and price drops reach them as phone alerts; the prices
  // aren't looked up for an email that won't show them
  // (shelf-only mode: none, by email or alert)
  const shelfOnly = isShelfOnly(prefs);
  const withPrices = Boolean(mailingAddress()) && !shelfOnly;
  const needPrices = (forAlerts || withPrices) && !shelfOnly;
  // price drops on their To buy list, and on their shelf's next volumes
  const [toBuyPriced, nextPriced] = !needPrices
    ? [[], []]
    : await Promise.all([
        pricedVolumes(toBuy, country),
        nextVolumesPriced(
          shelf,
          new Set(toBuy.map((b) => b.isbn13)),
          country,
          today,
          forAlerts ? alertFreshSince(now) : null,
        ).catch((e: unknown) => {
          console.error(`shelf price watch for user ${user.id}:`, e);
          return [];
        }),
      ]);
  const news: Digest = {
    ...releaseNews(shelf, today),
    drops: priceDrops([...toBuyPriced, ...nextPriced], now),
  };
  // the weekly email's own: further ahead (preorders), a short run they're
  // behind on, and their price targets met
  const releases = releaseNews(
    shelf,
    today,
    EMAIL_SOON_DAYS,
    EMAIL_BEHIND_UP_TO,
  );
  const emailNews: Digest = {
    ...releases,
    drops: withPrices ? news.drops : [],
    targets: withPrices ? targetHits(toBuy, now) : [],
  };
  const alertShelf = forAlerts
    ? await withChapterPlaces(user.id, shelf, prefs.trackBy)
    : shelf;
  const onToBuy = new Set(toBuy.map((b) => b.isbn13));
  const alertNews: PushNews = {
    out: forAlerts ? newestReleases(alertShelf, today) : news.out,
    soon: forAlerts ? releaseNews(alertShelf, today).soon : news.soon,
    drops: news.drops.map((d) =>
      onToBuy.has(d.isbn13) ? { ...d, toBuy: true } : d,
    ),
    // every next book with a day, however far off (never by a chapter: every
    // one already known would be told as new)
    ahead: forAlerts ? releaseNews(shelf, today, Infinity).soon : [],
    // (kept while prices are hidden, never told alone: the shelf's "is out"
    // takes its key, so showing prices again doesn't say it twice)
    arrived: forAlerts ? arrivedBooks(toBuy, today) : [],
    waiting: forAlerts ? waitingBooks(toBuy, today) : [],
    targets: forAlerts && !shelfOnly ? targetHits(toBuy, now) : [],
  };
  return { news, emailNews, alertNews, told };
}

// what the weekly email would say: their news less what it's already said
export async function digestFor(
  user: { id: number; prefs: unknown },
  now = new Date(),
): Promise<Digest> {
  // by the reader's own day: a book out today in Auckland isn't "coming"
  const { day } = readerClock((user.prefs as Prefs | null)?.timeZone, now);
  const { emailNews, told } = await newsFor(user, now, false, day);
  const digest = withoutSent(
    emailNews,
    told.filter((t) => !t.item.startsWith(PUSH_PREFIX)),
    now,
  );
  // a volume said once in an email: at their price, not "cheaper than
  // usual" too; just out, its line goes to its prices. Only what this one
  // says: a volume told as out last week can be a drop this week
  const saidOnce = new Set([
    ...(digest.targets ?? []).map((t) => t.isbn13),
    ...digest.out.flatMap((r) => (r.isbn13 ? [r.isbn13] : [])),
  ]);
  return {
    ...digest,
    drops: digest.drops.filter((d) => !saidOnce.has(d.isbn13)),
    // said once to everyone: a yes given before there were prices in it
    // didn't cover them. Not while prices are hidden (no prices in the
    // email): kept for the first one with prices, if they show them again
    ...(mailingAddress() &&
      !isShelfOnly(user.prefs) &&
      !told.some((t) => t.item === PRICES_TOLD) && { tellPrices: true }),
  };
}

// an alert's item in digest_items: "push:out:812:15"
export const PUSH_PREFIX = "push:";
