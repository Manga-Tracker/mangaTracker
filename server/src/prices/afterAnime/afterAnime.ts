// "Where does the anime leave off?" for one series, and the list of every
// series we can answer it for. What MangaUpdates says (animeSource.ts), read
// into seasons (animeLines.ts), with readers' accepted corrections over it
// (animeFixes.ts).
import { shownBanner } from "../animeBanners.js";
import { prisma } from "../../config/prisma.js";
import { isNovelName } from "../lightNovel.js";
import {
  getSeriesInfo,
  knownSeriesName,
  listKnownSeries,
} from "../sources/anilist.js";
import { slugify } from "../stores/match.js";
import type { SeriesInfo } from "../types.js";
import { withFixes, type ShownStop } from "./animeFixes.js";
import { withOwnerFacts } from "../../owner/catalog.js";
import { reachesTheEnd, readAnimeStops, type MangaEnd } from "./animeLines.js";
import { animeLinesFor } from "./animeSource.js";
import { acceptedFixes, slugsWithFixes } from "./fixStore.js";
import {
  agreeingStarts,
  buyChaptersOf,
  needsNextVolume,
  withNextVolumes,
  type BuyChapters,
} from "./nextVolume.js";
import { storedVolumeStarts } from "../../util/releases/releaseCache.js";
import { wikipediaVolumeStarts } from "../../util/releases/wikipediaVolumeStarts.js";
import type { Country } from "../../models/priceQueries.js";
import { savedBooksOf } from "./savedBooks.js";

// a season as it's sent: `coversAll` when it adapts the manga to its end, so
// there's nothing left to read (reachesTheEnd)
export type SentStop = ShownStop & {
  coversAll: boolean;
  // the chapters in the volume to buy, when the saved starts are sure
  buyChapters: BuyChapters | null;
};

const sameName = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

// the series as it's saved, without asking AniList; null when it isn't
async function savedSeriesInfo(name: string) {
  const saved = await prisma.seriesInfo.findUnique({
    where: { slug: slugify(name) },
  });
  const info = saved?.info as SeriesInfo | null | undefined;
  // the owner's facts over it (owner/catalog.ts)
  return info?.name ? withOwnerFacts(info) : null;
}

// null when we don't know the series at all. `mayAsk` false reads the
// database only (a crawler mustn't start lookups)
export async function getAfterAnime(
  asked: string,
  mayAsk: boolean,
  // whose prices the page's buying lines use
  country: Country = "us",
) {
  const name = await knownSeriesName(asked);
  // a crawler sending made-up names mustn't turn into AniList lookups: for
  // it, only a series we've already seen
  const info = mayAsk ? await getSeriesInfo(name) : await savedSeriesInfo(name);
  if (!info) return null;
  const slug = slugify(info.name);
  // MangaUpdates would be asked about the manga, and a novel's volumes and
  // chapters aren't the manga's
  const novel = isNovelName(info.name);
  // where each volume starts, for the volume a season's next chapter is in
  // (nextVolume.ts): the release check's saved list and Wikipedia's, only
  // what's saved (a series on nobody's shelf has no release check, so
  // Wikipedia's is often the only one; collector/animeFiller.ts fills it)
  const [saved, fixes, checkedStarts, wikiStarts, books] = await Promise.all([
    novel ? null : animeLinesFor(info, mayAsk),
    acceptedFixes(slug),
    novel ? [] : storedVolumeStarts(info.name),
    novel ? [] : wikipediaVolumeStarts(info.name, { lookUp: false }),
    novel ? [] : savedBooksOf(info.name, country),
  ]);
  // MangaUpdates names a first series after the manga ("Bleach", beside
  // "Thousand-Year Blood War part 1"). Beside later ones that's the original
  // series; on its own it's simply the anime
  const lines = readAnimeStops(saved?.startLine, saved?.endLine);
  const namedAfterManga = lines.length > 1 ? "Original series" : "The anime";
  const read = lines.map((stop) =>
    sameName(stop.label, info.name)
      ? { ...stop, label: namedAfterManga }
      : stop,
  );
  // a reader's fix first; then, where nothing says which volume the next
  // chapter is in, the saved volume starts (nextVolume.ts): a list only when
  // it agrees with every season, each list judged on its own
  const fixed = withFixes(read, fixes);
  const starts = agreeingStarts(fixed, [checkedStarts, wikiStarts]);
  const stops = withNextVolumes(fixed, starts);
  // a person's visit to a show that needs Wikipedia's list and has none
  // agreeing asks for it, in the background, for the next visit. Only then:
  // every price page view comes through here (learnAnimeAnswer)
  if (mayAsk && !starts.length && fixed.some(needsNextVolume))
    void wikipediaVolumeStarts(info.name);
  const manga: MangaEnd = {
    finished: info.status === "FINISHED",
    volumes: info.volumes,
    lastChapter: saved?.lastChapter ?? null,
  };
  return {
    name: info.name,
    slug,
    coverUrl: info.coverUrl,
    stops: stops.map((stop): SentStop => ({
      ...stop,
      coversAll: reachesTheEnd(stop, stops, manga),
      buyChapters: buyChaptersOf(stop, starts),
    })),
    // MangaUpdates' page for the series, for the credit; null when the
    // answer isn't theirs
    sourceUrl: saved?.endLine ? saved.sourceUrl : null,
    checkedAt: saved?.fetchedAt ?? null,
    // for "what's left, and what it costs": whether the manga has ended, and
    // each English volume that's out with its saved price (savedBooks.ts)
    manga: { finished: manga.finished, volumes: manga.volumes },
    books,
    // whether it has an anime and where that's up to, for a page with no
    // answer to say why, and its banner for the top of the page (as the
    // ANIME_BANNERS switch says); null for a series saved before this was
    // asked for
    anime: info.anime
      ? {
          state: info.anime.state,
          episodes: info.anime.episodes,
          banner: shownBanner(info.anime),
        }
      : null,
  };
}

// whether a series has an answer, for its price page's "Watched the anime?"
// bar. Sent with the page, so the bar is there from the start and never
// pushes the page down by arriving late. From the database only: the page
// never waits on MangaUpdates, and nothing reading a series (a crawler, a
// background job) can start a lookup from here
export async function hasAnimeAnswer(name: string) {
  const saved = await getAfterAnime(name, false);
  return Boolean(saved?.stops.length);
}

// A person opened this series' price page: MangaUpdates is asked about it
// in the background if it never was (or not for a month), so the bar is
// there from their next visit. Called by the series endpoint for people
// only, never a crawler. A light novel has no answer to look for
export function learnAnimeAnswer(name: string) {
  if (isNovelName(name)) return;
  getAfterAnime(name, true).catch((e: Error) =>
    console.error("anime answer lookup failed:", e.message),
  );
}

// every series with an answer, for the list of shows and the sitemap: the
// most popular first. Database only
export async function getAfterAnimeIndex() {
  const fixed = await slugsWithFixes();
  const [rows, known] = await Promise.all([
    prisma.animeStops.findMany({
      where: { OR: [{ endLine: { not: null } }, { slug: { in: [...fixed] } }] },
      select: {
        slug: true,
        name: true,
        startLine: true,
        endLine: true,
        fetchedAt: true,
      },
    }),
    listKnownSeries(),
  ]);
  const infoBySlug = new Map(known.map((info) => [slugify(info.name), info]));
  const shows = [];
  for (const row of rows) {
    const info = infoBySlug.get(row.slug);
    const seasons = readAnimeStops(row.startLine, row.endLine).length;
    // a line nothing could be read from isn't an answer
    if (!info || (!seasons && !fixed.has(row.slug))) continue;
    shows.push({
      name: info.name,
      slug: row.slug,
      coverUrl: info.coverUrl,
      popularityRank: info.popularityRank,
      // for "More shows": the others most like it (afterAnimeText.ts
      // relatedShows)
      genres: info.genres ?? [],
      seasons,
      // when MangaUpdates was last asked, for the sitemap
      checkedAt: row.fetchedAt,
    });
  }
  const last = Number.MAX_SAFE_INTEGER;
  return shows.sort(
    (a, b) => (a.popularityRank ?? last) - (b.popularityRank ?? last),
  );
}
