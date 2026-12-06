import type { SeriesInfo } from "../../lib/types";
import { originalRun } from "../../lib/seriesFacts";
import { starsOf } from "./reviews/reviewText";
import { isLoved } from "../../lib/lovedRating";
import FoldedBlurb from "./FoldedBlurb";
import { pricesStyles as styles } from "./styles";

// MangaBaka's or AniList's take on a series: score, genres and the blurb,
// collapsed to a few lines until you ask for more. `completeInEnglish`: its
// last volume in English, when a trusted source marks it (Series).
// `annUrl`: its Anime News Network entry, credited as the release data's
// source (ANN's terms), on a line of its own
export default function SeriesFacts({
  info,
  completeInEnglish = null,
  annUrl = null,
}: {
  info: SeriesInfo;
  completeInEnglish?: number | null;
  annUrl?: string | null;
}) {
  const run = originalRun(info);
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
        {/* the original run, as the crawler text says it (lib/seriesFacts.ts) */}
        {run && (
          <li>
            <strong>{run.count}</strong> {run.words}
          </li>
        )}
        {completeInEnglish != null && (
          <li>
            Complete in English, <strong>{completeInEnglish}</strong>{" "}
            {completeInEnglish === 1 ? "volume" : "volumes"}
          </li>
        )}
      </ul>
      {annUrl && (
        <p className={styles.factRow}>
          <span>
            Release data:{" "}
            <a href={annUrl} target="_blank" rel="noreferrer">
              ANN
            </a>
          </span>
        </p>
      )}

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
