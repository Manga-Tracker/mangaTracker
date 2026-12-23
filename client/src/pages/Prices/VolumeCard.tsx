import { StarIcon } from "../../components/icons/Icons";
import { noteStoreClick } from "../../lib/support";
import { linkRel } from "./offerLabels";
import type { CardStoreLink } from "../../lib/types";
import { HARD_STAMP } from "../../lib/hardToFindWords";
import { scoreText } from "./reviews/reviewText";
import { NavLink } from "react-router";
import Cover from "../../components/cover/Cover";
import LightNovelBand from "../../components/cover/LightNovelBand";
import {
  formatCents,
  novelParts,
  offStamp,
  DEAL_BURST,
  volumePath,
} from "../../lib/prices";
import { stayInTrip, useFromShelf } from "../../lib/fromShelf";
import { pricesStyles as styles } from "./styles";

// one volume: cover, volume tag, title and, when we have one, the best known
// price. Used by search, series and home sections.

// how wide a card's cover is drawn (110 to 130px on a phone, up to about
// 160px on a laptop), and a small tile's, for the Cover to pick a size by
const CARD_COVER = "(max-width: 720px) 130px, 160px";
const TILE_COVER = "60px";

// What sits behind a volume's own cover, showing when it's missing: the
// series' cover, standing in (the English one where we know it, found by
// `seriesName`; see components/cover/SeriesPicture.tsx for the order). For vol. 1 that picture is its
// own art, so it's shown as it is. For any other volume it's a stand-in:
// washed out, with the volume's number over it, so it's never taken for
// that volume's real cover. With no series cover either, the drawn number.
//
// `numbered`: the card already carries the number on its corner tab
// (VolumeCard), so it isn't stamped a second time.
// `small`: for a small tile (the shelf's Volumes tab), the drawn number is
// drawn smaller
// `plain`: the series cover as it is, not washed out (a series page's grid,
// where each card's corner tab already says which volume it is)
export function CoverFallback({
  number,
  seriesCoverUrl,
  seriesName,
  numbered = false,
  small = false,
  plain = false,
}: {
  number?: number | null;
  seriesCoverUrl?: string | null;
  seriesName?: string;
  numbered?: boolean;
  small?: boolean;
  plain?: boolean;
}) {
  const isItsOwnArt = number == null || number <= 1 || (plain && numbered);
  const drawn = small ? styles.coverFallbackSmall : styles.coverFallback;
  if (!seriesCoverUrl || isItsOwnArt)
    return (
      <span className={drawn} aria-hidden>
        {number ?? "?"}
        <Cover
          url={seriesCoverUrl}
          series={seriesName}
          sizes={small ? TILE_COVER : CARD_COVER}
          className={styles.seriesFallback}
        />
      </span>
    );
  return (
    <span className={drawn} aria-hidden>
      {/* under the picture: shows if the series cover fails to load too */}
      {number}
      <Cover
        url={seriesCoverUrl}
        series={seriesName}
        sizes={small ? TILE_COVER : CARD_COVER}
        className={small ? styles.seriesStandInSmall : styles.seriesStandIn}
      />
      <span className={small ? styles.standInVeilSmall : styles.standInVeil} />
      {!numbered && <span className={styles.standInNumber}>{number}</span>}
    </span>
  );
}

export default function VolumeCard({
  isbn13,
  title,
  // the book's full title when `title` is a short label like "Vol. 3"
  fullTitle,
  volume,
  coverUrl,
  seriesCoverUrl,
  seriesName,
  subtitle,
  priceCents,
  wasCents,
  mark,
  markAs,
  holds,
  rating,
  hardToFindNew = false,
  usedCents = null,
  labelled = false,
  usedWhenNoNew = false,
  offPercent,
  plainStandIn = false,
  titleOnCover = false,
  bookNumber = null,
  lightNovel = false,
  storeLink = null,
  compareStores = false,
  shippingCents = null,
}: {
  // a deal: the card opens that store's listing, in a new tab
  storeLink?: CardStoreLink | null;
  // with it, a link under the card to the volume's page, where every store's
  // price is (the Deals page; the home row goes without)
  compareStores?: boolean;
  // the eBay shipping counted in priceCents (lib/shipping.ts): free shipping
  // gets a stamp on the cover; a cost isn't said, the price includes it
  shippingCents?: number | null;
  // none for a book no catalog lists yet: it's drawn, but opens nothing
  isbn13: string | null;
  title: string;
  fullTitle?: string;
  volume?: number | null;
  coverUrl?: string | null;
  seriesCoverUrl?: string | null;
  // the series it belongs to, for the stand-in to be its English cover
  seriesName?: string;
  subtitle?: string;
  priceCents?: number | null;
  // the usual price, struck through when this one is a deal
  wasCents?: number | null;
  // on a series page, for a series on their shelf: one they own, or the
  // next one they need
  mark?: "yours" | "next" | "as" | "in";
  // with "as": how they have its volumes instead, on an edition's book that
  // isn't theirs as that edition ("Definitive", "singles"); with "in": the
  // book of theirs a single volume is in ("Def. 3"), "Yours · Def. 3"
  markAs?: string;
  // no store we check has had it new for a while (lib/hardToFindWords.ts):
  // a red "!" on its cover, and its used price under it in place of a new
  // one
  hardToFindNew?: boolean;
  usedCents?: number | null;
  // its price said as new or used ("$8.99 new", "$3.40 used"), the used
  // one shown when no new price is known: a series page's cards
  labelled?: boolean;
  // its used price, tagged "used", when no new price is known: an edition's
  // books, many long out of print (Prices/OtherEditions.tsx)
  usedWhenNoNew?: boolean;
  // a deal: how much under its usual price, as a sticker on the cover
  offPercent?: number;
  // a book holding several volumes (Vinland Saga, Book 5 is vols 9 and 10):
  // drawn as a fanned stack of that many cards, tagged with its volumes
  holds?: { from: number; to: number };
  // readers' average rating of it, on a series page: a small score on the
  // cover's corner, which is how reviews get found from the grid
  rating?: number | null;
  // a missing cover shows the series' plainly, not washed out (CoverFallback)
  plainStandIn?: boolean;
  // the title only says what the cover's own "Vol. 13" badge says: in the
  // app it's left to screen readers (index.css .app-said-above)
  titleOnCover?: boolean;
  // a book holding several volumes: the number its stand-in cover shows
  // (VIZBIG 4 is "4"), its badge saying the volumes
  bookNumber?: number | null;
  // a light novel's volume, when the page knows it and the title doesn't
  // say ("Vol. 3" on a novel series' page): the band goes on its cover
  lightNovel?: boolean;
}) {
  const fromShelf = useFromShelf();
  // a deal's burst: yellow when it's a real steal, quiet, or none (offStamp)
  const stamp = offStamp(offPercent);
  const shown = novelParts(title);
  // no new price, but a used copy is priced: said in its place (a series
  // page's cards, `labelled`, or a volume hard to find new)
  const showsUsed =
    priceCents == null &&
    usedCents != null &&
    (labelled || hardToFindNew || usedWhenNoNew);
  const inner = (
    <>
      <span className={holds ? styles.stack : "contents"}>
        {holds &&
          Array.from({ length: holds.to - holds.from }, (_, i) => (
            <span
              key={i}
              className={`card-stack-back ${styles.stackBack} group-hover:translate-x-1`}
              style={{
                rotate: `calc(${5 * (holds.to - holds.from - i)}deg * var(--fan) * var(--fan-dir))`,
                translate: `calc(${8 * (holds.to - holds.from - i)}px * var(--fan) * var(--fan-dir)) calc(${-4 * (holds.to - holds.from - i)}px * var(--fan))`,
              }}
              aria-hidden
            >
              <Cover url={coverUrl} sizes={CARD_COVER} />
            </span>
          ))}
        {/* a deal's sticker hangs over the cover's corner, outside its
            clipped edge, so all of it shows */}
        <span className={stamp ? styles.stickered : "contents"}>
          <span className={styles.cover}>
            <CoverFallback
              number={volume ?? bookNumber}
              seriesCoverUrl={seriesCoverUrl}
              seriesName={seriesName}
              numbered={volume != null}
              plain={plainStandIn}
            />
            <Cover url={coverUrl} sizes={CARD_COVER} />
            {(lightNovel || shown.lightNovel) && <LightNovelBand />}
            {hardToFindNew && mark !== "yours" && mark !== "in" && (
              <HardFlag besideMark={Boolean(mark)} />
            )}
            {mark && (
              <span
                className={`card-mark ${mark === "next" ? styles.markNext : mark === "as" ? styles.markAs : styles.markYours} ${stamp ? styles.markLow : ""}`}
              >
                {mark === "next"
                  ? "Next"
                  : mark === "as"
                    ? `As ${markAs ?? "singles"}`
                    : mark === "in"
                      ? `Yours · ${markAs}`
                      : "Yours"}
              </span>
            )}
            {shippingCents === 0 && (
              <span
                className={`${styles.freeShipping} ${mark && stamp ? styles.freeShippingOverMark : lightNovel || shown.lightNovel ? styles.freeShippingOverBand : styles.freeShippingFoot} ${mark && !stamp ? styles.freeShippingOverPhoneMark : ""}`}
              >
                Free shipping
              </span>
            )}
            {rating != null && (
              <span
                className={styles.coverRating}
                aria-label={`Readers rate it ${scoreText(rating)} out of 5`}
              >
                <StarIcon filled aria-hidden />
                {scoreText(rating)}
              </span>
            )}
            {holds ? (
              // data-range: a book's "Vols. 34–36", which needs a wider cover
              // than a volume's number (index.css .app-cover-grid)
              <span className={`card-vol ${styles.vol}`} data-range>
                <small>Vols.</small>
                {holds.from}–{holds.to}
              </span>
            ) : (
              volume != null && (
                <span className={`card-vol ${styles.vol}`}>
                  <small>Vol.</small>
                  {volume}
                </span>
              )
            )}
          </span>
          {stamp && (
            <span className={`deal-burst deal-burst-${stamp}`}>
              <svg viewBox="0 0 100 100" aria-hidden>
                <polygon points={DEAL_BURST} />
              </svg>
              <span className="sr-only">{offPercent}% off</span>
              <span aria-hidden>−{offPercent}%</span>
            </span>
          )}
          {/* too small a discount for a sticker: still said to screen readers */}
          {offPercent != null && !stamp && (
            <span className="sr-only">{offPercent}% off</span>
          )}
        </span>
      </span>
      <span
        className={`${styles.cardTitle} ${titleOnCover ? "app-said-above" : ""}`}
      >
        {shown.title}
      </span>
      {/* (a novel says so on its cover's band, not in words) */}
      {subtitle && (
        <span className={styles.cardMeta}>{novelParts(subtitle).title}</span>
      )}
      {/* one price, said as what it is where the card is labelled: "$8.99
          new", or "$3.40 used" when no new price is known */}
      {showsUsed && (
        <span className={styles.cardPrice}>
          {formatCents(usedCents!)}{" "}
          <span className={styles.cardPriceKind}>used</span>
        </span>
      )}
      {priceCents != null && (
        // data-price: what a row of cards keeps level (styles.levelPrices)
        <span className={styles.cardPrice} data-price>
          {formatCents(priceCents)}
          {labelled && (
            <>
              {" "}
              <span className={styles.cardPriceKind}>new</span>
            </>
          )}
          {wasCents != null && (
            // relative: the hidden word stays inside the sideways-scrolling row,
            // or it stretches the whole page on phones
            <s className={`relative ${styles.cardWas}`}>
              <span className="sr-only">usually </span>
              {formatCents(wasCents)}
            </s>
          )}
        </span>
      )}
    </>
  );
  // a book no catalog lists yet (an edition's): drawn the same, opening nothing
  if (!isbn13) return <div className={styles.card}>{inner}</div>;
  // a deal: straight to the store with that price. Under it, on the Deals
  // page, the way to every other store: the one copy behind it can be gone
  if (storeLink)
    return (
      <>
        <a
          href={storeLink.url}
          target="_blank"
          rel={linkRel(storeLink)}
          onClick={noteStoreClick}
          onAuxClick={noteStoreClick}
          className={styles.card}
        >
          {inner}
          <span className="sr-only">
            {" "}
            at {storeLink.store}. Opens the store in a new tab
          </span>
        </a>
        {compareStores && (
          <NavLink
            to={volumePath(isbn13, fullTitle ?? title)}
            // close under the price; its tap area sits lower than its words, so
            // a tap on the price still opens the store
            className={`${styles.textBtn} mt-1.5 inline-block before:top-[calc(50%+7px)]`}
            viewTransition
            {...stayInTrip(fromShelf)}
          >
            Compare stores
            <span className="sr-only"> for {shown.title}</span>
          </NavLink>
        )}
      </>
    );
  return (
    <NavLink
      to={volumePath(isbn13, fullTitle ?? title)}
      className={styles.card}
      viewTransition
      {...stayInTrip(fromShelf)}
    >
      {inner}
    </NavLink>
  );
}

// a red "!" flag hanging from the cover's top edge at its right corner, as in
// the app: no store we check has had it new for a while. The browser's own
// tooltip says so on a hover; screen readers hear it with the card. Beside a
// "Next" mark on a laptop, it sits to the mark's left
function HardFlag({ besideMark }: { besideMark: boolean }) {
  return (
    <span
      className={`${styles.hardFlag} ${besideMark ? "right-14 upto-720:right-2" : "right-2"}`}
      title={HARD_STAMP}
    >
      <span aria-hidden>!</span>
      <span className="sr-only">{HARD_STAMP}</span>
    </span>
  );
}
