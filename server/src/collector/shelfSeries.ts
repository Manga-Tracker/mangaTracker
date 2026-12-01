// Each manga on a shelf, with the volumes the saved series lists know for it.
// The same lists the series pages save: the catalog's under the shelf's name
// and under AniList's official one, and Google Books' (which has the dates of
// new and upcoming volumes). Database only: a series nobody has opened yet
// just has no list, and is left out rather than looked up
import { countedBooks, shownLines } from "../util/shelf/editionReports.js";
import { prisma } from "../config/prisma.js";
import type { Manga } from "../../generated/prisma/client.js";
import { priceName } from "../prices/lightNovel.js";
import { withoutReprintDates } from "../prices/preorder.js";
import { slugify } from "../prices/stores/match.js";
import type { CatalogBook, SeriesInfo } from "../prices/types.js";
import { volumesKey } from "../prices/volumesKey.js";
import { guessedLine, type ListedVolume } from "./shelfMath.js";
import { isShown } from "../models/bookQueries.js";
import type { EditionLine } from "../prices/editionLines.js";

type ShelfSeries<T> = {
  manga: T;
  volumes: ListedVolume[];
};
// all it reads of a shelf entry: what the prices call the series
type Named = Pick<Manga, "name" | "lightNovel">;

const listed = (b: CatalogBook): ListedVolume => ({
  volume: b.volume,
  isbn13: b.isbn13,
  title: b.title,
  coverUrl: b.coverUrl ?? null,
  published: b.published ?? null,
});

// the catalog's volumes first (their ISBNs and titles are the ones priced),
// Google's filling in dates and the volumes not out yet
function merge(main: CatalogBook[], google: CatalogBook[]): ListedVolume[] {
  const byNumber = new Map<string, ListedVolume>();
  const keyOf = (b: CatalogBook) =>
    b.volume === null ? `isbn:${b.isbn13}` : `vol:${b.volume}`;
  for (const b of main)
    if (!byNumber.has(keyOf(b))) byNumber.set(keyOf(b), listed(b));
  for (const b of google) {
    const had = byNumber.get(keyOf(b));
    if (!had) byNumber.set(keyOf(b), listed(b));
    else if (!had.published && b.published) had.published = b.published;
  }
  return [...byNumber.values()];
}

// AniList's official name for each, where it's been looked up
async function officialNames(names: string[]) {
  const infos = await prisma.seriesInfo.findMany({
    where: { slug: { in: [...new Set(names.map(slugify))] } },
    select: { slug: true, info: true },
  });
  return new Map(
    infos.flatMap((r) => {
      const name = (r.info as SeriesInfo | null)?.name;
      return name ? [[r.slug, name] as const] : [];
    }),
  );
}

// the edition line each manga is collected in, by manga id: the one they
// picked (manga.edition), or with none picked, the one their recorded books
// point to. The saved lines only (prices/editionSource.ts saves them when
// the series' page is opened), so a series with none saved counts in single
// volumes
export async function shelfEditionLines(
  manga: Manga[],
): Promise<Map<number, EditionLine>> {
  const editions = await shelfEditions(manga);
  return new Map([...editions].map(([id, e]) => [id, e.line]));
}

// The same, with what's needed past that edition's end (util/shelf/
// editionPlace.ts others): the series' other lines, and the books they've
// recorded, which say which of those they've been buying
export async function shelfEditions(manga: Manga[]): Promise<
  Map<
    number,
    {
      line: EditionLine;
      others: EditionLine[];
      recorded: { edition: string; volumes: number[] }[];
    }
  >
> {
  const open = manga.filter((m) => !m.lightNovel && m.edition !== "singles");
  if (!open.length) return new Map();
  const recorded = await prisma.ownedBook.findMany({
    where: {
      mangaId: { in: open.map((m) => m.id) },
      edition: { not: "single" },
    },
    select: { mangaId: true, edition: true, volumes: true },
  });
  // only the books they have: one hidden by an unticked volume
  // (bookQueries isShown) doesn't point to its edition any more
  const mangaById = new Map(open.map((m) => [m.id, m]));
  const booksOf = new Map<number, typeof recorded>();
  for (const b of recorded) {
    const of = mangaById.get(b.mangaId);
    if (!of || !isShown(b, of)) continue;
    booksOf.set(b.mangaId, [...(booksOf.get(b.mangaId) ?? []), b]);
  }
  const collecting = open.filter((m) => m.edition || booksOf.has(m.id));
  if (!collecting.length) return new Map();
  const names = collecting.map((m) => priceName(m));
  const official = await officialNames(names);
  const keysOf = (name: string) =>
    [...new Set([official.get(slugify(name)) ?? name, name])].map(
      (n) => `${volumesKey(n)}:editions`,
    );
  const rows = await prisma.seriesVolumes.findMany({
    where: { key: { in: [...new Set(names.flatMap(keysOf))] } },
    select: { key: true, volumes: true },
  });
  const saved = new Map(
    rows.map((r) => [r.key, r.volumes as unknown as EditionLine[]]),
  );
  // the books readers' reports or the owner made count, as the series page
  // has them (util/shelf/editionReports.ts)
  const counted = await countedBooks().catch(() => new Map());
  return new Map(
    collecting.flatMap((m, i) => {
      const lines = shownLines(
        counted,
        names[i]!,
        keysOf(names[i]!)
          .flatMap((k) => saved.get(k) ?? [])
          .filter((l) => Array.isArray(l.books)),
      );
      const theirs = (booksOf.get(m.id) ?? []).map((b) => ({
        edition: b.edition,
        volumes: b.volumes,
      }));
      const line = m.edition
        ? lines.find((l) => l.key === m.edition)
        : guessedLine(
            lines,
            theirs,
            m.ownedList.length || (m.volumesOwned ?? 0),
          );
      if (!line) return [];
      const others = lines.filter((l) => l.key !== line.key);
      return [[m.id, { line, others, recorded: theirs }] as const];
    }),
  );
}

export async function shelfSeries<T extends Named>(
  manga: T[],
): Promise<ShelfSeries<T>[]> {
  if (!manga.length) return [];
  const names = manga.map((m) => priceName(m));
  const official = await officialNames(names);
  const keysOf = (name: string) => {
    const both = [...new Set([name, official.get(slugify(name)) ?? name])];
    return {
      // the series page's own list, when it's been built (service.ts finalKey)
      final: both.map((n) => `${volumesKey(n)}:final`),
      main: both.map((n) => volumesKey(n)),
      google: both.map((n) => `${volumesKey(n)}:google`),
    };
  };
  const allKeys = names.flatMap((n) => {
    const k = keysOf(n);
    return [...k.final, ...k.main, ...k.google];
  });
  const rows = await prisma.seriesVolumes.findMany({
    where: { key: { in: [...new Set(allKeys)] } },
    select: { key: true, volumes: true },
  });
  const lists = new Map(
    rows.map((r) => [
      r.key,
      withoutReprintDates(r.volumes as unknown as CatalogBook[]),
    ]),
  );
  const first = (keys: string[]) =>
    keys.map((k) => lists.get(k)).find((l) => l?.length) ?? [];
  return manga.flatMap((m, i) => {
    const k = keysOf(names[i]!);
    // the page's list as it is; before one exists, the two raw lists merged
    const final = first(k.final);
    const volumes = final.length
      ? final.map(listed)
      : merge(first(k.main), first(k.google));
    return volumes.length ? [{ manga: m, volumes }] : [];
  });
}
