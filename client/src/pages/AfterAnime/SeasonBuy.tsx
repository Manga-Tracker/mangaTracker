// What to buy after one season: the one volume to carry on with (BuyRow),
// the volume after it for someone who has that one, or why there's nothing
// to buy yet. Shown in the page's ticket for the latest season and in each
// earlier season's panel, so both say it the same way.
import { NavLink } from "react-router";
import type { VolumeOffers } from "../../lib/afterAnime";
import {
  buyVolume,
  keepNumbers,
  volumeAfter,
  whyThisVolume,
  type AnimeStop,
} from "../../lib/afterAnimeText";
import { seriesCanonicalPath, volumePath } from "../../lib/prices";
import type { SeriesVolume } from "../../lib/types";
import {
  bookAfter,
  bookFor,
  bookShort,
  noBook,
  type ListState,
} from "./bookFor";
import BuyRow from "./BuyRow";
import { ALL_VOLUMES, ALL_VOLUMES_SHORT } from "./words";
import { afterAnimeStyles as styles } from "./styles";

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
  const toBuy = buyVolume(stop);
  const book = toBuy !== null && volumes ? bookFor(volumes, toBuy) : null;
  const after = volumeAfter(stop);
  // the one after it: the next volume, or the next book of two
  const next =
    after !== null && toBuy !== null && volumes
      ? bookAfter(volumes, toBuy)
      : null;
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
      {/* for someone who already has the pick */}
      {book && next && (
        <p className={styles.volumesNote}>
          Already have{" "}
          {book.inBook ? bookShort(book, toBuy!) : `volume ${toBuy}`}?{" "}
          <NavLink
            to={volumePath(next.isbn13, next.title)}
            className={styles.link}
            viewTransition
          >
            {next.inBook ? bookShort(next, after!) : `Volume ${after}`} is next
          </NavLink>
        </p>
      )}
      {/* why there's no book: in the page's ticket, said large over the
          button (the ticket's one job is the way on); in an earlier season,
          one quiet line with the link at its end */}
      {why && lead && (
        <>
          <p className={styles.noBookLead}>{whyWords[why]}</p>
          {linksOn && (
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
