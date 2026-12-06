// What a series page says about the run itself, written once for the page
// (pages/Prices/SeriesFacts.tsx) and the text search engines read
// (client/server.ts seriesBody), so the two never disagree. Pure: the site
// server imports it.
import { novelParts } from "./novelName.js";
import { notOutYet, releaseDayText } from "./releaseDate.js";

// where a comic first came out, by AniList's country code
const PLACE: Record<string, string> = {
  JP: "Japan",
  KR: "Korea",
  CN: "China",
  TW: "Taiwan",
};

// The original run, as AniList counts it: `count`, then "volumes in Japan,
// finished". A manga's count is the original country's, so it says where,
// and doesn't argue with the English count beside it; a light novel's says
// no place, as before. A country AniList didn't give is taken as Japan's
export function originalRun(info: {
  name: string;
  volumes?: number | null;
  status?: string | null;
  origin?: string | null;
}): { count: number; words: string } | null {
  if (info.volumes == null) return null;
  const place = novelParts(info.name).lightNovel
    ? ""
    : ` in ${PLACE[info.origin ?? ""] ?? "Japan"}`;
  const finished = info.status === "FINISHED" ? ", finished" : "";
  return { count: info.volumes, words: `volumes${place}${finished}` };
}

// "Next in English: Vol. 23, out Mar 30, 2027." The lowest-numbered whole
// volume with a release day still to come, in the words its card on the
// page uses ("Preorder · out Mar 30, 2027"). Nothing when none is listed
export function nextInEnglish(
  volumes: { volume?: number | null; published?: string | null }[],
  now = new Date(),
): string | null {
  const next = volumes
    .filter(
      (v) =>
        v.volume != null &&
        v.volume >= 1 &&
        Number.isInteger(v.volume) &&
        v.published &&
        notOutYet(v.published, now),
    )
    .sort((one, other) => one.volume! - other.volume!)[0];
  if (!next) return null;
  return `Next in English: Vol. ${next.volume}, out ${releaseDayText(next.published!)}.`;
}
