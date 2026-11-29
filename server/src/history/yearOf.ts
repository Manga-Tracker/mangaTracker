// A reader's year in manga, read from the database (yearRules.ts adds it
// up, yearCollector.ts works out the collector's cards). One place, for
// their own year page (yearRouter.ts) and the shared one
import { prisma } from "../config/prisma.js";
import { ownedSet } from "../collector/shelfMath.js";
import { shelfSeries } from "../collector/shelfSeries.js";
import { newestOutOf, volumeFacts } from "../util/shelf/sharedVolumes.js";
import { editionNameOf } from "../util/shelf/editionNames.js";
import { priceName } from "../prices/lightNovel.js";
import { slugify } from "../prices/stores/match.js";
import type { SeriesInfo } from "../prices/types.js";
import { yearInManga, type YearEvent } from "./yearRules.js";
import {
  biggestHaul,
  busiestMonthOf,
  editionsOf,
  fullSetsOf,
  joinedOf,
  milestoneOf,
  type CoverOf,
} from "./yearCollector.js";

// the years there can be one for: the history began in 2026
export const FIRST_YEAR = 2026;

export const yearAsked = (asked: unknown) => {
  const thisYear = new Date().getUTCFullYear();
  const year = Number(asked ?? thisYear);
  return Number.isInteger(year) && year >= FIRST_YEAR && year <= thisYear
    ? year
    : thisYear;
};

// a big book's label: "Deluxe", "VIZBIG" (from its title), or its kind
const LABEL: Record<string, string> = {
  omnibus: "Omnibus",
  deluxe: "Deluxe",
  boxset: "Box set",
};

export async function yearOf(userId: number, year: number) {
  const from = new Date(Date.UTC(year, 0, 1));
  const to = new Date(Date.UTC(year + 1, 0, 1));
  const [since, books, reviews, shelf, bigBooks] = await Promise.all([
    // from the year's start to now: the milestone counts back from today
    prisma.shelfEvent.findMany({
      where: { userId, at: { gte: from } },
      select: {
        series: true,
        kind: true,
        amount: true,
        at: true,
        volume: true,
        mangaId: true,
      },
    }),
    prisma.ownedBook.findMany({
      where: { manga: { userId }, boughtOn: { gte: from, lt: to } },
      select: { paidCents: true, boughtOn: true },
    }),
    prisma.volumeReview.findMany({
      where: { userId, createdAt: { gte: from, lt: to } },
      select: { createdAt: true },
    }),
    prisma.manga.findMany({
      where: { userId },
      select: {
        id: true,
        name: true,
        genre: true,
        rating: true,
        image: true,
        lightNovel: true,
        edition: true,
        volumesOwned: true,
        ownedList: true,
      },
    }),
    // omnibus, deluxe and other big books, for The heavyweights
    prisma.ownedBook.findMany({
      where: { manga: { userId }, edition: { not: "single" } },
      select: {
        mangaId: true,
        isbn13: true,
        edition: true,
        number: true,
        title: true,
        volumes: true,
      },
    }),
  ]);
  const events: YearEvent[] = since.filter(
    (e) => e.at.getUTCFullYear() === year,
  );

  // each series' volumes as the catalog knows them (covers, what's out), and
  // whether it has ended (its saved AniList entry)
  const listed = await shelfSeries(shelf).catch(() => []);
  const volumesOf = new Map(listed.map((l) => [l.manga.name, l.volumes]));
  const infos = await prisma.seriesInfo
    .findMany({
      where: {
        slug: { in: [...new Set(shelf.map((m) => slugify(priceName(m))))] },
      },
      select: { slug: true, info: true },
    })
    .catch(() => []);
  const infoOf = new Map(
    infos.map((i) => [i.slug, i.info as SeriesInfo | null]),
  );
  const imageOf = new Map(shelf.map((m) => [m.name, m.image]));
  const coverOf: CoverOf = (series, volume) => {
    const book =
      volume === null
        ? undefined
        : volumesOf.get(series)?.find((v) => v.volume === volume);
    return {
      image: book?.coverUrl ?? imageOf.get(series) ?? null,
      isbn13: book?.isbn13 ?? null,
    };
  };

  const joined = joinedOf(events);
  const perSeries = new Map<string, number>();
  for (const j of joined)
    perSeries.set(j.series, (perSeries.get(j.series) ?? 0) + j.amount);
  const first = joined[0];
  const nameOf = new Map(shelf.map((m) => [m.id, m.name]));
  // each big book's own cover, from the catalog by its ISBN
  const editionIsbns = bigBooks.flatMap((b) => (b.isbn13 ? [b.isbn13] : []));
  const bookCovers = new Map(
    (
      await prisma.book
        .findMany({
          where: { isbn13: { in: editionIsbns } },
          select: { isbn13: true, coverUrl: true },
        })
        .catch(() => [])
    ).map((b) => [b.isbn13, b.coverUrl]),
  );
  const collector = {
    haul: biggestHaul(joined, coverOf),
    busiestMonth: busiestMonthOf(joined, coverOf),
    milestone: milestoneOf(
      year,
      shelf.reduce((n, m) => n + ownedSet(m).size, 0),
      since,
      coverOf,
    ),
    editions: editionsOf(
      year,
      bigBooks.map((b) => ({
        mangaId: b.mangaId,
        series: nameOf.get(b.mangaId) ?? "",
        label:
          editionNameOf(b.title ?? "")?.label ?? LABEL[b.edition] ?? "Edition",
        number: b.number,
        volumes: b.volumes,
        isbn13: b.isbn13,
      })),
      since.filter((e) => e.kind === "owned" && e.amount > 0),
    ).map((e) => ({
      ...e,
      image:
        (e.isbn13 && bookCovers.get(e.isbn13)) ?? imageOf.get(e.series) ?? null,
    })),
    fullSets: fullSetsOf(
      shelf.flatMap((m) => {
        const volumes = volumesOf.get(m.name);
        if (!volumes || m.edition) return [];
        const facts = volumeFacts([...ownedSet(m)], volumes);
        const info = infoOf.get(slugify(priceName(m)));
        return [
          {
            name: m.name,
            image: m.image,
            ownsAll: facts.ownsAll,
            out: newestOutOf(volumes),
            lastVolume:
              info?.status === "FINISHED" && info.volumes ? info.volumes : null,
          },
        ];
      }),
      joined,
    ),
    joinedSeries: [...perSeries.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name, volumes]) => ({ name, volumes })),
    newSeries: events
      .filter((e) => e.kind === "added")
      .sort((a, b) => a.at.getTime() - b.at.getTime())
      .map((e) => e.series),
    firstVolume: first
      ? {
          series: first.series,
          volume: first.volume,
          day: first.at.toISOString().slice(0, 10),
          ...coverOf(first.series, first.volume),
        }
      : null,
  };

  return yearInManga(
    year,
    events,
    books,
    reviews.map((r) => r.createdAt),
    shelf.map((m) => ({
      name: m.name,
      genre: m.genre,
      rating: m.rating,
      image: m.image,
      lightNovel: m.lightNovel,
      owned: ownedSet(m).size,
    })),
    collector,
  );
}
