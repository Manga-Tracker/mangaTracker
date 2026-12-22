// What to buy after one season: the one volume to carry on with (BuyRow),
// or why there's nothing to buy yet. Shown in the page's ticket for the latest season and in each
// earlier season's panel, so both say it the same way. In the ticket, an
// answer with no book is drawn in the same box as a book's (NoBookBox).
import { useShelfOnly } from "../../lib/prefs";
import { NavLink } from "react-router";
import type { VolumeOffers } from "../../lib/afterAnime";
import {
  buyVolume,
  keepNumbers,
  whyThisVolume,
  type AnimeStop,
} from "../../lib/afterAnimeText";
import { todayOf } from "../../lib/editionNews";
import { seriesCanonicalPath } from "../../lib/prices";
import { CoverFallback } from "../Prices/VolumeCard";
import type { SeriesVolume } from "../../lib/types";
import { bookFor, noBook, type ListState } from "./bookFor";
import BuyRow from "./BuyRow";
import Cover from "../../components/cover/Cover";
import { ALL_VOLUMES, ALL_VOLUMES_SHORT } from "./words";
import { afterAnimeStyles as styles } from "./styles";

// the page's answer with no book to show, in the same box as a book's: the
// series' cover dimmed, the volume's number on it when it's known, and one
// plain line on why. The whole story told: the series' own cover, as it is
function NoBookBox({
  number,
  seriesCoverUrl,
  seriesName,
  title,
  line,
  whole = null,
}: {
  number: number | null;
  seriesCoverUrl: string | null;
  seriesName: string;
  title: string;
  line: string;
  whole?: string | null;
}) {
  return (
    <div className={styles.cardBox}>
      <span className={styles.cardCover}>
        <CoverFallback
          number={number}
          seriesCoverUrl={seriesCoverUrl}
          seriesName={seriesName}
          numbered={number !== null}
        />
        {whole && <Cover url={whole} sizes="60px" />}
      </span>
      <div className={styles.buyWords}>
        <p className={styles.cardTitle}>{title}</p>
        <p className={styles.buyWhy}>{line}</p>
      </div>
    </div>
  );
}

export default function SeasonBuy({
  stop,
  seriesName,
  // the series' English volumes; null while they load
  volumes,
  // each volume's saved buy link, by ISBN
  offers,
  seriesCoverUrl,
  // the page's ticket, for the latest season: its price is said larger
  lead = false,
  noEnglish = false,
  list,
}: {
  stop: AnimeStop;
  seriesName: string;
  volumes: SeriesVolume[] | null;
  offers: Record<string, VolumeOffers>;
  seriesCoverUrl: string | null;
  lead?: boolean;
  // the series loaded, whole, and none of it is in English print: said so,
  // with no link to a page of no volumes. Told by the page, never guessed
  // from an empty list (a list that failed or came back short is empty too)
  noEnglish?: boolean;
  // how far the series' list can be trusted (bookFor.ts ListState)
  list: ListState;
}) {
  const shelfOnly = useShelfOnly();
  const toBuy = buyVolume(stop);
  const book = toBuy !== null && volumes ? bookFor(volumes, toBuy) : null;
  // no one book to point at: why, and the way to every volume
  const why = noBook(stop, volumes, list);
  const whyWords = {
    unknown: "Volume not known yet",
    notOut: noEnglish
      ? "No English print volumes yet"
      : `Volume ${toBuy} isn't out in English yet`,
    unlisted: `Volume ${toBuy} isn't in our list yet`,
    coversAll: "Want it on your shelf?",
  };
  // no way on to a page of no volumes
  const linksOn = why !== null && !noEnglish;
  // not out in English yet: how far English print has got. Only books
  // already out count, not ones announced for later
  const today = todayOf();
  const outNow =
    why === "notOut" && !noEnglish && volumes
      ? volumes
          .filter((v) => !v.published || v.published <= today)
          .map((v) => v.inBook?.to ?? v.volume)
      : [];
  const englishUpTo = outNow.length ? Math.max(...outNow) : null;
  // the anime told all of it: how many volumes the manga is, said only when
  // the English list is whole
  const wholeRun =
    why === "coversAll" && list === "whole" && volumes?.length
      ? Math.max(...volumes.map((v) => v.inBook?.to ?? v.volume))
      : null;
  // its cover: the last volume's, else the series'
  const lastCover =
    (wholeRun !== null
      ? volumes?.find((v) => (v.inBook?.to ?? v.volume) === wholeRun)?.coverUrl
      : null) ??
    seriesCoverUrl ??
    null;
  // the page's answer with no book: what its box says
  const box =
    why === "unknown"
      ? {
          title: "Volume not known yet",
          line:
            stop.nextChapter !== null
              ? `It starts at chapter ${stop.nextChapter}, but it isn't in a volume we know of yet.`
              : "It isn't in a volume we know of yet.",
        }
      : why === "unlisted"
        ? {
            title: `Volume ${toBuy}`,
            line: "It's out in English, but not in our list yet.",
          }
        : why === "notOut"
          ? {
              title: toBuy !== null ? `Volume ${toBuy}` : "Not in English yet",
              line: noEnglish
                ? "There are no English books yet."
                : englishUpTo
                  ? `The English books are behind the anime. They're up to volume ${englishUpTo}.`
                  : "It isn't out in English yet.",
            }
          : why === "coversAll"
            ? {
                title: "Nothing left to read",
                line: wholeRun
                  ? `The anime covers the whole manga. There are ${wholeRun} volumes in English.`
                  : "The anime covers the whole manga.",
              }
            : null;

  return (
    <>
      {/* waiting for the list; none when it couldn't be asked */}
      {toBuy !== null && volumes === null && list === "loading" && (
        <div className={`skeleton ${styles.buySkeleton}`} aria-busy="true" />
      )}
      {book && (
        <ul className={styles.buyList}>
          <BuyRow
            volume={toBuy!}
            why={keepNumbers(whyThisVolume(stop))}
            book={book}
            offer={offers[book.isbn13.trim()]?.new ?? null}
            used={offers[book.isbn13.trim()]?.used ?? null}
            seriesCoverUrl={seriesCoverUrl}
            seriesName={seriesName}
            lead={lead}
          />
        </ul>
      )}
      {/* why there's no book: in the page's ticket, said large over the
          button (the ticket's one job is the way on); in an earlier season,
          one quiet line with the link at its end */}
      {/* the page's answer with no book: the same box as a book's, and why
          in a line (its volume not out in English: how far English has
          got). With prices hidden no button under it: the box says it all */}
      {lead && box && (
        <>
          <NoBookBox
            number={why === "unknown" || why === "coversAll" ? null : toBuy}
            seriesCoverUrl={seriesCoverUrl}
            seriesName={seriesName}
            whole={why === "coversAll" ? lastCover : null}
            title={box.title}
            line={box.line}
          />
          {linksOn && !shelfOnly && (
            <NavLink
              to={seriesCanonicalPath(seriesName)}
              className="btn btn-primary w-fit"
              viewTransition
            >
              {ALL_VOLUMES}
            </NavLink>
          )}
        </>
      )}
      {why && !lead && (
        <p className={styles.noBook}>
          <span>{whyWords[why]}</span>
          {/* only for a volume not out yet: a volume unknown or missing
              from our list wouldn't be found there either */}
          {linksOn && why === "notOut" && (
            <>
              <span aria-hidden className={styles.noBookDot}>
                ·
              </span>
              <NavLink
                to={seriesCanonicalPath(seriesName)}
                className={styles.link}
                viewTransition
              >
                {ALL_VOLUMES_SHORT}
              </NavLink>
            </>
          )}
        </p>
      )}
    </>
  );
}
