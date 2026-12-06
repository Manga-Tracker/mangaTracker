// What's left to read, volume by volume: each English volume after the
// anime, with its release day; each links to its page and prices. Under the "What's left to read" line (AfterAnimeShow.tsx); the
// rows are lib/afterAnimeText.ts leftBooks, the same ones the line counts
import { NavLink } from "react-router";
import type { leftBooks } from "../../lib/afterAnimeText";
import { volumePath } from "../../lib/pricePaths";
import { releaseDayText } from "../../lib/releaseDate";
import type { SeriesVolume } from "../../lib/types";
import { bookFor } from "./bookFor";
import { afterAnimeStyles as styles } from "./styles";

// a long run shows its first ones; the button beside it has the rest
const SHOWN = 10;

export default function LeftList({
  rows,
  volumes,
}: {
  rows: ReturnType<typeof leftBooks>;
  // the series' own list, for each volume's page; null while loading
  volumes: SeriesVolume[] | null;
}) {
  // a single volume is already said in the line above it
  if (rows.length < 2) return null;
  const shown = rows.slice(0, SHOWN);
  // on a laptop, two columns read top to bottom: 7 to 11, then 12 to 16
  const perColumn = Math.ceil(shown.length / 2);
  return (
    <>
      <ol
        className={styles.leftList}
        style={{ "--left-rows": perColumn } as React.CSSProperties}
      >
        {shown.map((row, place) => {
          // the last of a column draws no line under it
          const ends = place === perColumn - 1 || place === shown.length - 1;
          const book = volumes ? bookFor(volumes, row.volume) : null;
          const name = `Vol. ${row.volume}`;
          const words = (
            <>
              <span className={styles.leftVolume}>{name}</span>
              <span className={styles.leftDay}>
                {row.published
                  ? releaseDayText(row.published)
                  : "Date not listed"}
              </span>
            </>
          );
          return (
            <li
              key={row.volume}
              className={styles.leftRow}
              data-ends={ends || undefined}
            >
              {/* the whole row is the way to the volume's page and prices:
                  one line per row, and a bigger tap */}
              {book?.isbn13 ? (
                <NavLink
                  to={volumePath(book.isbn13.trim(), book.title)}
                  className={styles.leftLine}
                >
                  {words}
                </NavLink>
              ) : (
                <div className={styles.leftLine}>{words}</div>
              )}
            </li>
          );
        })}
      </ol>
      {rows.length > SHOWN && (
        <p className={styles.leftMore}>
          And {rows.length - SHOWN} more after vol. {shown.at(-1)!.volume}.
        </p>
      )}
    </>
  );
}
