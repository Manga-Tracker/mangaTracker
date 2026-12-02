import type { SeriesInfo } from "../../lib/types";
import { novelParts } from "../../lib/prices";
import { starsOf } from "./reviews/reviewText";
import { isLoved } from "../../lib/lovedRating";
import FoldedBlurb from "./FoldedBlurb";
import { pricesStyles as styles } from "./styles";

// MangaBaka's or AniList's take on a series: score, genres and the blurb,
// collapsed to a few lines until you ask for more. `completeInEnglish`: its
// last volume in English, when a trusted source marks it (Series)
export default function SeriesFacts({
  info,
  completeInEnglish = null,
}: {
  info: SeriesInfo;
  completeInEnglish?: number | null;
}) {
  return (
    <div className={styles.facts}>
      <ul className={`${styles.factRow} empty:hidden`}>
        {info.score != null && (
          <li>
            Rated <Stars info={info} />
          </li>
        )}
        {/* the link stands beside the rating it comes from (no popularity
            rank: it says nothing about the books) */}
        {info.siteUrl && (
          <li>
            <a href={info.siteUrl} target="_blank" rel="noreferrer">
              {info.source === "mangabaka" ? "MangaBaka" : "AniList"}
            </a>
          </li>
        )}
      </ul>
      {/* the volumes on a line of their own, under the rating */}
      <ul className={`${styles.factRow} empty:hidden`}>
        {info.volumes != null && (
          <li>
            {/* a manga's count is AniList's, which counts Japan's volumes:
                said, so it doesn't argue with the English count beside it */}
            <strong>{info.volumes}</strong> volumes
            {novelParts(info.name).lightNovel ? "" : " in Japan"}
            {info.status === "FINISHED" ? ", finished" : ""}
          </li>
        )}
        {completeInEnglish != null && (
          <li>
            Complete in English, <strong>{completeInEnglish}</strong>{" "}
            {completeInEnglish === 1 ? "volume" : "volumes"}
          </li>
        )}
      </ul>

      {info.genres.length > 0 && (
        <ul className={styles.genres}>
          {info.genres.map((g: string) => (
            <li key={g} className={styles.genre}>
              {g}
            </li>
          ))}
        </ul>
      )}

      {info.description && <FoldedBlurb text={info.description} />}
    </div>
  );
}

// "★ 4.6": the star in its gold, the number in a moving rainbow for a series
// readers love (lib/lovedRating.ts; it holds still for reduced motion,
// index.css .loved-rating)
function Stars({ info }: { info: SeriesInfo }) {
  const loved = isLoved(info.score, info.popularityRank);
  return (
    <strong>
      <span className="text-star">★</span>{" "}
      <span className={loved ? "loved-rating" : undefined}>
        {starsOf(info.score!)}
      </span>
    </strong>
  );
}
