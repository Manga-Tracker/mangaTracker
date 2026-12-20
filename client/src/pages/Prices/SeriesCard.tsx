import { NavLink } from "react-router";
import SeriesPicture from "../../components/cover/SeriesPicture";
import { novelParts, seriesCanonicalPath, seriesPath } from "../../lib/prices";
import { SeriesScoreBadge } from "./SeriesScore";
import { pricesStyles as styles } from "./styles";

// one series: cover, name and, where they're given (search results), a line
// of facts. Used on the price home
// (popular this season, search results) and the /series index
// the fields a card shows; search hits and index entries both fit
type SeriesCardData = {
  name: string;
  coverUrl: string | null;
  year?: number | null;
  // how many volumes Japan has (AniList's count)
  volumes?: number | null;
  score?: number | null;
  genre?: string;
};

const vols = (count: number) => `${count} vol${count === 1 ? "" : "s"}`;

// How many volumes there are. The count is Japan's, and says so: the US
// edition can be fewer, or omnibuses. A novel's is the English list we keep
function volumesText({ volumes }: SeriesCardData, lightNovel: boolean) {
  if (!volumes) return null;
  return lightNovel ? vols(volumes) : `${vols(volumes)} in Japan`;
}

// `canonical`: the name is AniList's own (a stored series), so the link can be
// the clean address search engines know it by, with no ?name=
export default function SeriesCard({
  series,
  canonical = false,
  to,
}: {
  series: SeriesCardData;
  canonical?: boolean;
  // where the card goes, when it isn't the series' price page
  to?: string;
}) {
  const pricePage = canonical
    ? seriesCanonicalPath(series.name)
    : seriesPath(series.name);
  // "Overlord Light Novel" is shown as Overlord, a light novel
  const shown = novelParts(series.name);
  const facts = [
    series.year,
    volumesText(series, shown.lightNovel),
    series.genre,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <NavLink to={to ?? pricePage} className={styles.card} viewTransition>
      <span className={styles.scoredCover}>
        <span className={styles.cover}>
          <SeriesPicture
            name={series.name}
            url={series.coverUrl}
            sizes="(max-width: 720px) 110px, 156px"
          />
        </span>
        {/* its score, as stars */}
        <SeriesScoreBadge percent={series.score} overBand={shown.lightNovel} />
      </span>
      <span className={styles.cardTitle} data-name>
        {shown.title}
      </span>
      {/* a light novel's cover says so (its band, big enough to read here) */}
      {facts && <span className={styles.cardMeta}>{facts}</span>}
    </NavLink>
  );
}
