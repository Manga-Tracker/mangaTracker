// Where each piece of a series comes from, in order: the first that has it
// wins. The only place the order is kept, so a source can be moved or
// dropped by changing these lists.
//
//   facts   names, genres, status, authors, volumes, popularity, anime
//           AniList, then MangaBaka when AniList can't answer or doesn't
//           know it (sources/anilist.ts askSeries)
//   cover   what was saved, then AniList (the Japanese vol. 1, already in
//           hand), MangaUpdates (one cover, mostly the latest volume). A
//           saved MangaUpdates cover is swapped for AniList's when it has
//           one. This is the series' own (Japanese) cover: the English
//           vol. 1 is picked by the cover route alone (pricesController.ts
//           englishCoverSource), so New's In Japan side and an old app
//           never get an English or third-party picture here
//   blurb   what was saved, then AniList, MangaUpdates
//   search  AniList, then MangaBaka (the price search, sources/anilist.ts
//           searchSeries). A list's covers: what was saved, then AniList
//           (one request for the whole list: MangaUpdates is one a second)
//
// MangaBaka's own covers and blurbs are other sites', which its licence
// doesn't let a paid app use: never taken (sources/mangabaka.ts)
import config from "../config/config.js";
import {
  getCoverAndBlurb,
  type CoverAndBlurb,
} from "./sources/mangaUpdates.js";
import { catalogSources } from "./sources/covers.js";
import { ANILIST_COVER, MANGAUPDATES_COVER } from "./coverHosts.js";
import type { SeriesInfo } from "./types.js";

export type FactSource = "mangabaka" | "anilist";
export type PictureSource = "mangaupdates" | "anilist";

export const FACT_SOURCES: FactSource[] = ["anilist", "mangabaka"];
export const COVER_SOURCES: PictureSource[] = ["anilist", "mangaupdates"];
export const BLURB_SOURCES: PictureSource[] = ["anilist", "mangaupdates"];
export type ListCoverSource = "saved" | "anilist";
export const LIST_COVER_SOURCES: ListCoverSource[] = ["saved", "anilist"];

// SERIES_SOURCE=anilist: AniList alone, as before MangaBaka
export const aniListAlone = () => config.SERIES_SOURCE === "anilist";

// a source that fails is skipped, said once in the log, and the next one
// asked: a lookup never fails because one site is down
const sayFailed = (source: string, e: unknown) => {
  const message = (e as Error).message;
  if (!/waiting before asking again|used up|kept for visitors/.test(message))
    console.error(`${source} lookup failed:`, message);
};
const quietly = async <T>(
  source: string,
  ask: () => Promise<T | null>,
): Promise<T | null> => {
  try {
    return await ask();
  } catch (e) {
    sayFailed(source, e);
    return null;
  }
};

// The first answer `has` likes, from the sources in FACT_SOURCES' order.
// One that answers but isn't liked (no match, a search with no results) is
// kept in case none does better. "Not found" is trusted from the first
// source only: when it couldn't be asked (down, busy, refusing us) and no
// backup found it, its failure is thrown, so "couldn't ask" is never saved
// as "there's no such series". A backup failing changes nothing: the first
// source's "not found" stands, as it did before there were backups. Unless
// `backupMustAnswer`: then a backup that couldn't be asked is thrown too, so
// a series only it knows isn't saved as none (a series' facts, kept a week)
export async function firstFound<T>(
  ask: Record<FactSource, () => Promise<T | null>>,
  has: (answer: T) => boolean = Boolean,
  { backupMustAnswer = false } = {},
): Promise<T | null> {
  let kept: T | null = null;
  let firstFailed: unknown = null;
  let backupFailed: unknown = null;
  const sources = aniListAlone() ? (["anilist"] as const) : FACT_SOURCES;
  for (const [i, source] of sources.entries()) {
    let answer: T | null;
    try {
      answer = await ask[source]();
    } catch (e) {
      sayFailed(source, e);
      if (i === 0) firstFailed = e;
      else backupFailed ??= e;
      continue;
    }
    if (answer == null) continue;
    if (has(answer)) return answer;
    kept ??= answer;
  }
  if (firstFailed) throw firstFailed;
  if (backupMustAnswer && kept == null && backupFailed) throw backupFailed;
  return kept;
}

// a series' facts: the first source in FACT_SOURCES with an answer
export const firstFacts = (
  ask: Record<FactSource, () => Promise<SeriesInfo | null>>,
) => firstFound(ask, Boolean, { backupMustAnswer: true });

// A list's covers (a search's), each from the first source in
// LIST_COVER_SOURCES that has it. Each source is given the ones still
// without, and answers with what it found for each
type Pictured = { coverUrl: string | null; thumbUrl?: string | null };
export async function withListCovers<T extends Pictured>(
  items: T[],
  ask: Record<ListCoverSource, (missing: T[]) => Promise<Map<T, Pictured>>>,
): Promise<T[]> {
  const found = new Map<T, Pictured>();
  for (const source of LIST_COVER_SOURCES) {
    const missing = items.filter((i) => !i.coverUrl && !found.has(i));
    if (!missing.length) break;
    const answer = await quietly(source, () => ask[source](missing));
    for (const [item, picture] of answer ?? [])
      if (picture.coverUrl) found.set(item, picture);
  }
  return items.map((i) => {
    const picture = found.get(i);
    return picture ? { ...i, ...picture } : i;
  });
}

// the same entry as what was saved: its cover and blurb can stay
export const sameSeries = (info: SeriesInfo, before: SeriesInfo | null) =>
  Boolean(
    before &&
    ((info.mangabakaId != null && before.mangabakaId === info.mangabakaId) ||
      (info.anilistId != null && before.anilistId === info.anilistId)),
  );

// which source a saved cover came from, by its address; null for any other
const COVER_ADDRESS: Record<PictureSource, RegExp> = {
  anilist: ANILIST_COVER,
  mangaupdates: MANGAUPDATES_COVER,
};
export const coverSourceOf = (url: string | null | undefined) =>
  url
    ? (COVER_SOURCES.find((source) => COVER_ADDRESS[source].test(url)) ?? null)
    : null;

// a cover the cover route will fetch and resize (covers.ts catalogSources):
// one in any other shape (a Hardcover .gif, say) would show as no cover at
// all, so the next source's is taken instead
const usableCover = (url: string | null | undefined) =>
  url && catalogSources(url, 220).length ? url : null;

// A series' cover and blurb, each from the first source in its list that
// has one. Each source is asked at most once (MangaUpdates gives both).
// `aniList` is AniList's, asked only when it's reached: an answer already
// in hand (AniList gave the facts) costs nothing
export async function withCoverAndBlurb(
  info: SeriesInfo,
  before: SeriesInfo | null,
  aniList: () => Promise<CoverAndBlurb | null>,
): Promise<SeriesInfo> {
  if (aniListAlone()) return info;
  const saved = sameSeries(info, before) ? before : null;
  // A saved cover stays, unless a source above the one it came from might
  // have one: those are asked, and the saved one kept if none does. One
  // from anywhere else stays as it is
  const savedCover = saved?.coverUrl || null;
  const savedFrom = coverSourceOf(savedCover);
  const coverSources = savedCover
    ? savedFrom
      ? COVER_SOURCES.slice(0, COVER_SOURCES.indexOf(savedFrom))
      : []
    : COVER_SOURCES;
  let description = saved?.description || null;
  const names = [info.name, ...info.altNames];
  const sources: Record<PictureSource, () => Promise<CoverAndBlurb | null>> = {
    mangaupdates: () => getCoverAndBlurb({ code: info.mangaUpdatesId, names }),
    anilist: aniList,
  };
  const answers = new Map<PictureSource, Promise<CoverAndBlurb | null>>();
  const ask = (source: PictureSource) => {
    if (!answers.has(source))
      answers.set(source, quietly(source, sources[source]));
    return answers.get(source)!;
  };
  let coverUrl: string | null = null;
  for (const source of coverSources) {
    const found = (await ask(source))?.coverUrl;
    // AniList's taken as it always was
    coverUrl = source === "anilist" ? found || null : usableCover(found);
    if (coverUrl) break;
  }
  coverUrl ||= savedCover;
  for (const source of BLURB_SOURCES) {
    if (description) break;
    description = (await ask(source))?.description || null;
  }
  return { ...info, coverUrl, description: description ?? "" };
}
