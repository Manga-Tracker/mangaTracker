// A reader's year in manga, read from the database (yearRules.ts adds it
// up, yearCollector.ts works out the collector's cards). One place, for
// their own year page (yearRouter.ts) and the shared one
import { prisma } from "../config/prisma.js";
import { isShown } from "../models/bookQueries.js";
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
  stillHere,
  type BookRef,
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

// a book's own cover by its ISBN: our cover route (prices covers.ts)
const isbnCover = (isbn13: string) => `/api/prices/cover/${isbn13}`;

// a big book's label: "Deluxe", "VIZBIG" (from its title), or its kind. A
// box set is a box set, whatever edition its title also names ("Deluxe ...
// Box Set")
const LABEL: Record<string, string> = {
  omnibus: "Omnibus",
  deluxe: "Deluxe",
  boxset: "Box set",
};
const labelOf = (b: { edition: string; title: string | null }) =>
  b.edition === "boxset"
    ? LABEL.boxset!
    : (editionNameOf(b.title ?? "")?.label ?? LABEL[b.edition] ?? "Edition");

// For their shared year (/u/:code/year): what the page may show of it
export type SharedAs = { reading: boolean };

// The history a year is added up from. Books of a series since deleted from
// the shelf didn't stay: they never count as joining it (its reading still
// counts in their own page's totals, unnamed: yearRules.ts isGone). The shelf keeps a deleted series'
// history, its manga_id cleared and its name kept. On their shared page a
// deleted series isn't shown at all, and with their reading kept private
// (shareProgress off) none of it is used: not hidden after the title is
// chosen, which would still say it ("The Binge Reader"), but left out first
const SHELF_KINDS = new Set(["owned", "added", "imported"]);
const READING_KINDS = new Set(["chapters", "volumes", "finished"]);
export function keptEvents<E extends Pick<YearEvent, "kind" | "mangaId">>(
  since: E[],
  shared?: SharedAs,
) {
  return since.filter((e) => {
    if (e.mangaId == null && (shared || SHELF_KINDS.has(e.kind))) return false;
    if (shared && !shared.reading && READING_KINDS.has(e.kind)) return false;
    return true;
  });
}

// Each event as its series is named now: an event keeps the name it had
// when it happened, so one renamed since ("Berserk" to "Berserk Deluxe")
// would split in two, and a tick before it never met its untick after. A
// series since deleted keeps the name it had
export function currentNames<E extends Pick<YearEvent, "series" | "mangaId">>(
  events: E[],
  shelf: { id: number; name: string }[],
) {
  const nameOf = new Map(shelf.map((m) => [m.id, m.name]));
  return events.map((e) => {
    const now = e.mangaId == null ? undefined : nameOf.get(e.mangaId);
    return now && now !== e.series ? { ...e, series: now } : e;
  });
}

export async function yearOf(
  userId: number,
  year: number,
  // their shared page's year: never what they spent, and their reading
  // only if they share it
  shared?: SharedAs,
) {
  const from = new Date(Date.UTC(year, 0, 1));
  const to = new Date(Date.UTC(year + 1, 0, 1));
  const [since, books, reviews, shelf, recordedBooks] = await Promise.all([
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
      select: {
        paidCents: true,
        boughtOn: true,
        mangaId: true,
        volumes: true,
      },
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
        createdAt: true,
      },
    }),
  ]);
  // only the books they still have: one with a volume unticked is kept in
  // the database but is on no list (isShown), so it isn't in their year
  const seriesOfId = new Map(shelf.map((m) => [m.id, m]));
  const isKept = (b: { mangaId: number; volumes: number[] }) => {
    const manga = seriesOfId.get(b.mangaId);
    return manga !== undefined && isShown(b, manga);
  };
  const bigBooks = recordedBooks.filter(isKept);
  const ownedByName = new Map<string, ReadonlySet<number>>();
  for (const m of shelf)
    ownedByName.set(
      m.name,
      new Set([...(ownedByName.get(m.name) ?? []), ...ownedSet(m)]),
    );
  const ownedOf = (series: string) =>
    ownedByName.get(series) ?? new Set<number>();
  const kept = currentNames(keptEvents(since, shared), shelf);
  const events: YearEvent[] = kept.filter(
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
  // A series' cover all through the year. One collected in big books (the
  // edition they picked, or big books holding at least half of what they
  // own, as the shelf decides: core lib/editions.ts) wears its first big
  // book's own cover, Berserk Deluxe's and not the paperback's
  const booksOf = new Map<number, typeof bigBooks>();
  for (const b of bigBooks)
    booksOf.set(b.mangaId, [...(booksOf.get(b.mangaId) ?? []), b]);
  const editionCover = (m: (typeof shelf)[number]) => {
    // (not a box set's: its cover is a photo of the box, not a cover)
    const books = (booksOf.get(m.id) ?? []).filter(
      (b) => b.isbn13 && b.edition !== "boxset",
    );
    if (!books.length) return null;
    const inside = books.reduce((n, b) => n + b.volumes.length, 0);
    if (!m.edition && inside * 2 < ownedSet(m).size) return null;
    const first = [...books].sort(
      (a, b) => (a.number ?? 0) - (b.number ?? 0),
    )[0]!;
    return isbnCover(first.isbn13!);
  };
  const imageOf = new Map(
    shelf.map((m) => [m.name, editionCover(m) ?? m.image]),
  );
  const coverOf: CoverOf = (series, volume) => {
    const book =
      volume === null
        ? undefined
        : volumesOf.get(series)?.find((v) => v.volume === volume);
    return {
      image:
        book?.coverUrl ??
        (book?.isbn13 ? isbnCover(book.isbn13) : null) ??
        imageOf.get(series) ??
        null,
      isbn13: book?.isbn13 ?? null,
    };
  };

  // the big book each of its volumes is in, so it joins as one book
  const bookByVolume = new Map<string, BookRef>();
  for (const b of bigBooks)
    for (const v of b.volumes)
      bookByVolume.set(`${b.mangaId}:${v}`, {
        key: `${b.mangaId}:${b.number ?? b.isbn13 ?? b.volumes.join(",")}`,
        label: labelOf(b),
        number: b.number,
        isbn13: b.isbn13,
      });
  // and a book the series is only sold as: the catalog lists two volumes
  // under one ISBN (Vinland Saga's hardcover Book 1 holds vols. 1 and 2)
  for (const m of shelf) {
    const byIsbn = new Map<string, number[]>();
    for (const v of volumesOf.get(m.name) ?? [])
      if (v.volume !== null && v.isbn13)
        byIsbn.set(v.isbn13, [...(byIsbn.get(v.isbn13) ?? []), v.volume]);
    for (const [isbn13, volumes] of byIsbn) {
      if (volumes.length < 2) continue;
      const sorted = [...volumes].sort((a, b) => a - b);
      for (const v of sorted)
        if (!bookByVolume.has(`${m.id}:${v}`))
          bookByVolume.set(`${m.id}:${v}`, {
            key: `${m.id}:${isbn13}`,
            label: "",
            number: null,
            isbn13,
            volumes: sorted,
          });
    }
  }
  const joined = stillHere(
    joinedOf(events, (mangaId, volume) =>
      mangaId != null && volume != null
        ? (bookByVolume.get(`${mangaId}:${volume}`) ?? null)
        : null,
    ),
    ownedOf,
  );
  const perSeries = new Map<string, number>();
  for (const j of joined)
    perSeries.set(j.series, (perSeries.get(j.series) ?? 0) + j.amount);
  const first = joined[0];
  // its shelf entry: a manga and its light novel can share a name
  const firstId = events.find(
    (e) => e.series === first?.series && e.at === first.at,
  )?.mangaId;
  const firstEntry =
    shelf.find((m) => m.id === firstId) ??
    shelf.find((m) => m.name === first?.series);
  const nameOf = new Map(shelf.map((m) => [m.id, m.name]));
  const collector = {
    haul: biggestHaul(joined, coverOf),
    busiestMonth: busiestMonthOf(joined, coverOf),
    milestone: milestoneOf(
      year,
      shelf.reduce((n, m) => n + ownedSet(m).size, 0),
      kept,
      coverOf,
      (series, volume) =>
        volume === null
          ? ownedOf(series).size > 0
          : ownedOf(series).has(volume),
    ),
    editions: editionsOf(
      year,
      bigBooks.map((b) => ({
        mangaId: b.mangaId,
        series: nameOf.get(b.mangaId) ?? "",
        label: labelOf(b),
        number: b.number,
        volumes: b.volumes,
        isbn13: b.isbn13,
        box: b.edition === "boxset",
        addedAt: b.createdAt,
      })),
      since.filter((e) => e.kind === "owned" && e.amount > 0),
    ).map((e) => ({
      ...e,
      // the book's own cover (Vagabond Definitive, not the series'), by its
      // ISBN through our cover route, which finds one when the catalog
      // saved none. A box set's own picture is a photo of the box (its
      // covers); this is the series' flat cover, for the box drawn when
      // that photo won't load
      image:
        e.isbn13 && !e.box
          ? isbnCover(e.isbn13)
          : (imageOf.get(e.series) ?? null),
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
    joined: joined.reduce((n, j) => n + j.amount, 0),
    joinedSeries: [...perSeries.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name, volumes]) => ({ name, volumes })),
    // series added with a volume owned (one only on a list isn't new to
    // the shelf, as the shelf counts it)
    newSeries: events
      .filter(
        (e) => e.kind === "added" && e.amount > 0 && ownedOf(e.series).size > 0,
      )
      .sort((a, b) => a.at.getTime() - b.at.getTime())
      .map((e) => e.series),
    firstVolume: first
      ? {
          series: first.series,
          volume: first.volume,
          day: first.at.toISOString().slice(0, 10),
          ...coverOf(first.series, first.volume),
          lightNovel: firstEntry?.lightNovel ?? false,
        }
      : null,
  };

  return yearInManga(
    year,
    events,
    // what they spent stays theirs
    shared ? [] : books.filter(isKept),
    reviews.map((r) => r.createdAt),
    shelf.map((m) => ({
      name: m.name,
      genre: m.genre,
      rating: m.rating,
      image: imageOf.get(m.name) ?? null,
      lightNovel: m.lightNovel,
      owned: ownedSet(m).size,
    })),
    collector,
  );
}
