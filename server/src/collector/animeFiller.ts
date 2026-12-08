// Anime answers for every series we know, without anyone having to open its
// page first.
//
// "After the anime" asks MangaUpdates where a series' anime leaves off the
// first time a person opens that series; a search engine's visit never asks
// (afterAnime/afterAnime.ts). So a series nobody has opened had an empty
// page that search engines are told to skip, and nobody arrives from a
// search to fill it. This job asks about each known series once, most
// popular first, one a minute. After that the answer is kept like any
// other: asked again when a page is opened and it's over a month old.
//
// MangaUpdates is free and needs no key. A light novel has no answer to
// look for (its volumes and chapters aren't the manga's).
//
// What it shares with the price jobs is in fillShared.ts.
import { prisma } from "../config/prisma.js";
import { animeLinesFor } from "../prices/afterAnime/animeSource.js";
import { readAnimeStops } from "../prices/afterAnime/animeLines.js";
import {
  fillWikipediaStarts,
  wikipediaStartsFresh,
} from "../util/releases/wikipediaVolumeStarts.js";
import { isNovelName } from "../prices/lightNovel.js";
import { slugify } from "../prices/stores/match.js";
import type { SeriesInfo } from "../prices/types.js";
import {
  fillSwitchOn,
  knownSeries,
  startEvery,
  triedLately,
} from "./fillShared.js";

const EVERY_MS = 60_000;

// asked about lately, whatever came of it: when MangaUpdates can't be
// reached nothing is saved, and the series would be asked about every minute
const tried = triedLately();
export const resetAnimeFiller = () => tried.clear();

// a series' place in the queue: the most popular first, the unranked last
const rankOf = (series: SeriesInfo) => series.popularityRank ?? Infinity;

// the manga series MangaUpdates has never been asked about, most popular
// first. Database only
export async function animeQueue(): Promise<SeriesInfo[]> {
  const [everySeries, asked] = await Promise.all([
    knownSeries(),
    prisma.animeStops.findMany({ select: { slug: true } }),
  ]);
  const done = new Set(asked.map((row) => row.slug));
  return everySeries
    .filter((series) => !isNovelName(series.name))
    .filter((series) => !done.has(slugify(series.name)))
    .sort((one, other) => rankOf(one) - rankOf(other));
}

// one run: the next waiting series, if there is one. Says which it asked
// about, for the logs and the tests
export async function fillOneAnime(
  now = Date.now(),
): Promise<"off" | "nothing" | { asked: string }> {
  if (!fillSwitchOn()) return "off";
  const waiting = await animeQueue();
  const series = waiting.find((one) => tried.isDue(slugify(one.name), now));
  if (!series) return "nothing";
  tried.mark(slugify(series.name), now);
  // asks, and keeps the answer ("it has no anime" is one, and is kept too;
  // "its anime is still airing" isn't, and is asked again another day)
  await animeLinesFor(series, true);
  return { asked: series.name };
}

// ---------- where each volume starts, for a show's next volume ----------
//
// A season whose next chapter's volume MangaUpdates doesn't name gets it from
// where each volume starts (afterAnime/nextVolume.ts). Those come from the
// release check, which runs only for series on a shelf: a show nobody keeps
// had none, so its page fell back to the volume the season ends in, even
// when the season ends on that volume's last chapter ("I'm in Love with the
// Villainess" ends at chapter 25, the last of vol. 5, and said "Buy volume
// 5"). So the shows that need one get Wikipedia's list, kept a week like any
// other (wikipediaVolumeStarts.ts), most popular first, one a minute.
// Wikipedia is free; MangaDex isn't asked here.

const triedStarts = triedLately();
export const resetStartsFiller = () => triedStarts.clear();

// a season that needs its next volume worked out: it ends in a known
// volume, the chapter after it is known, and nothing named its volume
const needsNextVolume = (startLine: string | null, endLine: string | null) =>
  readAnimeStops(startLine, endLine).some(
    (stop) =>
      stop.nextVolume == null &&
      stop.endVolume != null &&
      stop.nextChapter != null,
  );

// the shows with such a season, most popular first. Database only
export async function startsQueue(): Promise<string[]> {
  const [everySeries, rows] = await Promise.all([
    knownSeries(),
    prisma.animeStops.findMany({
      where: { endLine: { not: null } },
      select: { name: true, startLine: true, endLine: true },
    }),
  ]);
  const rank = new Map(
    everySeries.map((series) => [slugify(series.name), rankOf(series)]),
  );
  const place = (name: string) => rank.get(slugify(name)) ?? Infinity;
  return rows
    .filter((row) => needsNextVolume(row.startLine, row.endLine))
    .map((row) => row.name)
    .sort((one, other) => place(one) - place(other));
}

// one run: the next show whose volume list isn't saved this week
export async function fillOneVolumeStarts(
  now = Date.now(),
): Promise<"off" | "nothing" | { looked: string; volumes: number }> {
  if (!fillSwitchOn()) return "off";
  const waiting = await startsQueue();
  const fresh = await wikipediaStartsFresh(waiting);
  for (const name of waiting) {
    if (fresh.has(name) || !triedStarts.isDue(slugify(name), now)) continue;
    triedStarts.mark(slugify(name), now);
    const starts = await fillWikipediaStarts(name);
    return { looked: name, volumes: starts.length };
  }
  return "nothing";
}

let timer: ReturnType<typeof setInterval> | null = null;

// started by server.ts, never by the tests
export function startAnimeFiller() {
  if (timer || !fillSwitchOn()) return;
  timer = startEvery("Anime answers", () => fillOneAnime(), {
    everyMs: EVERY_MS,
    firstAfterMs: 150_000,
  });
  // the same switch and pace, its own turn (timer guards both)
  startEvery("Volume starts", () => fillOneVolumeStarts(), {
    everyMs: EVERY_MS,
    firstAfterMs: 180_000,
  });
  console.log("Anime answers on: one series a minute until every one is asked");
}
