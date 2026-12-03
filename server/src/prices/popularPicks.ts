// The price home's "Popular this season" row, picked by hand: series every
// collector knows, with English volumes in print. AniList's trending list
// alone showed awkward titles (adult ones, series barely in English), so it
// only fills the row when these run short. Edit the names here: AniList's
// English names, in the order shown
import { slugify } from "./stores/match.js";
import { getSeriesInfo } from "./sources/anilist.js";
import { withShownScore } from "./scores.js";
import type { SeriesHit } from "./types.js";

export const POPULAR_PICKS = [
  "Frieren: Beyond Journey’s End",
  "Dandadan",
  "Chainsaw Man",
  "JUJUTSU KAISEN",
  "SPY x FAMILY",
  "ONE PIECE",
  "Kaiju No. 8",
  "Blue Lock",
  "Demon Slayer: Kimetsu no Yaiba",
  "Vinland Saga",
  "Berserk",
  "Attack on Titan",
];

// each pick as the row shows it, from what's saved about the series (a week
// old at most); one AniList can't find is left out
export async function pickedPopular(): Promise<SeriesHit[]> {
  const infos = await Promise.all(
    POPULAR_PICKS.map((name) => getSeriesInfo(name).catch(() => null)),
  );
  const hits = infos.flatMap((info) =>
    info
      ? [
          {
            anilistId: info.anilistId,
            name: info.name,
            slug: slugify(info.name),
            coverUrl: info.coverUrl,
            score: info.score,
          },
        ]
      : [],
  );
  return withShownScore(hits);
}
