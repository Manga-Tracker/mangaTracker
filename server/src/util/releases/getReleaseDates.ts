import { estimateNextChapter } from "./estimateNextChapter.js";
import getFormatedDates from "./volumeDataFormatter.js";
import type { FormatedDates } from "./volumeDataFormatter.js";
import { estimateNextVolume } from "./estimateNextVolume.js";
import { volumeStartsFrom } from "./volumeStarts.js";
import { wikipediaVolumeStarts } from "./wikipediaVolumeStarts.js";
import { politeFetch } from "../politeFetch.js";

export type MangaReleaseDates<T> = {
  ok: boolean;
  data?: T;
};

// what we already know about the series from AniList, to find the right one
export type SeriesMatch = {
  anilistId?: number | null;
  altNames?: string[];
};

type MangaDexSearchHit = {
  id: string;
  attributes: {
    title: Record<string, string>;
    altTitles: Record<string, string>[];
    links: Record<string, string> | null;
  };
};

const sameTitle = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

// gets the manga id from the realtive to mangadex api. MangaDex's first search
// hit is often another series ("Monster" gives a monster girl romance), so the
// answer has to carry AniList's id, or failing that be the exact title and not
// be linked to some other AniList entry. No match means no id
const getMangaDexId = async (
  mangaName: string,
  { anilistId, altNames = [] }: SeriesMatch = {},
): Promise<string | null> => {
  const MANGADEX_BASE_URL = "https://api.mangadex.org/manga?";

  try {
    for (const title of [mangaName, ...altNames].slice(0, 3)) {
      const params: URLSearchParams = new URLSearchParams({
        title,
        limit: "25",
      });
      params.append("order[relevance]", "desc");
      const response = await politeFetch(`${MANGADEX_BASE_URL}${params}`, {
        timeoutMs: 10_000,
      });

      if (!response.ok)
        throw new Error("Unable to fetch manga details from MangaDex");
      const data = (await response.json()) as { data: MangaDexSearchHit[] };

      const linked = data.data.find(
        (hit) => anilistId && hit.attributes.links?.al === String(anilistId),
      );
      if (linked) return linked.id;

      const exact = data.data.find((hit) => {
        const al = hit.attributes.links?.al;
        if (anilistId && al) return false;
        return [
          ...Object.values(hit.attributes.title),
          ...hit.attributes.altTitles.flatMap((alt) => Object.values(alt)),
        ].some((name) => sameTitle(name, title));
      });
      if (exact) return exact.id;
    }
    return null;
  } catch (e) {
    console.error(e);
    throw e;
  }
};

//gets all the volumes cover data that includes publish date
async function getCoverData(seriesId: string) {
  try {
    const params = new URLSearchParams({});
    params.append("manga[]", `${seriesId}`);
    params.append("limit", "100"); // more data to make accurate estimate
    params.append("order[volume]", "desc"); // long series have more than 100
    const response = await politeFetch(
      `https://api.mangadex.org/cover?${params}`,
      {
        timeoutMs: 10_000,
      },
    );
    if (!response.ok) throw new Error(`MangaDex covers: ${response.status}`);
    const data = await response.json();
    return data;
  } catch (e) {
    console.error(e);
    throw e;
  }
}

//get's all the chapthers info
async function getAllChapthers(seriesId: string) {
  try {
    const params = new URLSearchParams([
      ["translatedLanguage[]", "en"],
      // by number, since the newest upload can be an old chapter posted again
      ["order[chapter]", "desc"],

      ["limit", String(1)],
      // "latest" means out already, not one scheduled for next week
      ["includeFuturePublishAt", "0"],
    ]);

    const res = await politeFetch(
      `https://api.mangadex.org/manga/${seriesId}/feed?${params.toString()}`,
      { timeoutMs: 10_000 },
    );
    if (!res.ok) throw new Error(`MangaDex feed: ${res.status}`);
    const data = await res.json();
    return data;
  } catch (e) {
    console.error(e);
    throw e;
  }
}

// which chapters are in which volume, in any language: English uploads alone
// mostly aren't sorted into volumes. Nice to have, so a failure just means none
async function getVolumeStarts(seriesId: string) {
  try {
    const res = await politeFetch(
      `https://api.mangadex.org/manga/${seriesId}/aggregate`,
      { timeoutMs: 10_000 },
    );
    if (!res.ok) return [];
    const data = await res.json();
    return volumeStartsFrom(data.volumes ?? {});
  } catch (e) {
    console.error(e);
    return [];
  }
}

// Where each volume starts: MangaDex's list, or Wikipedia's chapter list
// when that knows more volumes (wikipediaVolumeStarts.ts). Whichever covers
// more, never a mix: two lists can number a series' chapters differently
async function volumeStartsFor(seriesId: string, name: string) {
  const [fromMangaDex, fromWikipedia] = await Promise.all([
    getVolumeStarts(seriesId),
    wikipediaVolumeStarts(name),
  ]);
  return fromWikipedia.length > fromMangaDex.length
    ? fromWikipedia
    : fromMangaDex;
}

//main function to orchestrate small fucntions
async function getReleaseDates(
  mangaName: string,
  match: SeriesMatch = {},
): Promise<MangaReleaseDates<FormatedDates>> {
  try {
    const seriesId = await getMangaDexId(mangaName, match);
    // MangaDex answered and doesn't have it: an answer, not a failure (those
    // throw, and end below as ok: false)
    if (!seriesId) return { ok: true };
    const coverData = await getCoverData(seriesId);
    const chaptherData = await getAllChapthers(seriesId);
    const [chapterEstimate, volumeEstimate, volumeStarts] = await Promise.all([
      estimateNextChapter(seriesId),
      estimateNextVolume(seriesId, "en", 8, coverData.data),
      volumeStartsFor(seriesId, mangaName),
    ]);
    const formatedDates = getFormatedDates(
      seriesId,
      chaptherData,
      coverData,
      chapterEstimate,
      volumeEstimate,
    );

    return { ok: true, data: { ...formatedDates, volumeStarts } };
  } catch (e) {
    console.error(e);
    return {
      ok: false,
    };
  }
}

export default getReleaseDates;
