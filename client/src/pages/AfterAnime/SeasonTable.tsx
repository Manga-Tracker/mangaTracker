// Every season of a long show at a glance: "You watched", "Start at
// chapter", "Volume". The volume opens its own price page. Only for a
// long show (the page decides): on a short one the panels say it all.
import { useShelfOnly } from "../../lib/prefs";
import { NavLink } from "react-router";
import {
  buyVolume,
  seasonAnchor,
  tableRow,
  type AnimeStop,
} from "../../lib/afterAnimeText";
import { seriesCanonicalPath, volumePath } from "../../lib/prices";
import type { SeriesVolume } from "../../lib/types";
import { bookFor } from "./bookFor";
import { afterAnimeStyles as styles } from "./styles";

// a season's "Volume" cell: the volume, as a link to its price page. A
// season with nothing to buy next gets a dash. One with no volume on record
// goes to the series' page, where every volume is. A volume not in the
// English list (or while the list loads) points to the season's panel, which
// says so, when the page shows one; else it's the number alone
function VolumeCell({
  stop,
  seriesName,
  volumes,
  anchors,
}: {
  stop: AnimeStop;
  seriesName: string;
  volumes: SeriesVolume[] | null;
  anchors: Set<string>;
}) {
  const shelfOnly = useShelfOnly();
  if (stop.coversAll)
    return (
      <span
        aria-label={shelfOnly ? "Nothing more to read" : "Nothing to buy next"}
      >
        —
      </span>
    );
  const volume = buyVolume(stop);
  if (volume === null)
    return (
      <NavLink to={seriesCanonicalPath(seriesName)} viewTransition>
        See volumes
      </NavLink>
    );
  const book = volumes ? bookFor(volumes, volume) : null;
  if (!book)
    return anchors.has(seasonAnchor(stop)) ? (
      <a href={`#${seasonAnchor(stop)}`}>{volume}</a>
    ) : (
      <>{volume}</>
    );
  return (
    <NavLink
      to={volumePath(book.isbn13, book.title)}
      aria-label={`${book.inBook ? `Book ${book.inBook.book}` : `Volume ${volume}`}${shelfOnly ? "" : " prices"}`}
      viewTransition
    >
      {book.inBook ? `Book ${book.inBook.book}` : volume}
    </NavLink>
  );
}

export default function SeasonTable({
  stops,
  seriesName,
  // the series' English volumes; null while they load
  volumes,
  // the seasons the page has a panel for (seasonAnchor)
  anchors,
}: {
  stops: AnimeStop[];
  seriesName: string;
  volumes: SeriesVolume[] | null;
  anchors: Set<string>;
}) {
  // shelf-only mode: the volume to read, nothing to buy
  const shelfOnly = useShelfOnly();
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <caption className="sr-only">
          {shelfOnly
            ? "The chapter to start at and the volume it's in, by the last season you watched"
            : "The chapter to start at and the volume to buy, by the last season you watched"}
        </caption>
        <thead>
          <tr>
            <th scope="col">You watched</th>
            <th scope="col">Start at chapter</th>
            <th scope="col">Volume</th>
          </tr>
        </thead>
        <tbody>
          {stops.map((stop) => {
            const row = tableRow(stop);
            return (
              <tr key={stop.label}>
                <th scope="row">{row.watched}</th>
                <td>{row.start || "Not known"}</td>
                <td>
                  <VolumeCell
                    stop={stop}
                    seriesName={seriesName}
                    volumes={volumes}
                    anchors={anchors}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
