// A volume's price page: the book, the cheapest price and every store's
// offer, where to preorder it when it isn't out, its price history, and the
// volumes around it in its series. Its parts:
//   useVolumeLoad.ts      stored prices first, then a live check
//   volumePageRules.ts    what shows, which stores get a link (pure)
//   VolumePageStates.tsx  loading and not-found
//   OfferList, ShelfAction, BoxSetNote, canada/ (the Canadian prices)
import AffiliateNote from "../../components/affiliateNote/AffiliateNote";
import OlderPrices from "./OlderPrices";
import { InfoIcon } from "../../components/icons/Icons";
import {
  HARD_STAMP,
  hardUsedLine,
  hardToFindLine,
} from "../../lib/hardToFindWords";
import { bookName } from "../../lib/bookName";
import Cover from "../../components/cover/Cover";
import LightNovelBand from "../../components/cover/LightNovelBand";
import CanadaPrices from "./canada/CanadaPrices";
import { useCanadaPrices } from "./canada/useCanadaPrices";
import CountrySwitch from "./canada/CountrySwitch";
import { savePrefs, useCountry, useShelfOnly } from "../../lib/prefs";
import { useAuth } from "../../store/auth";
import BoxSetNote from "./BoxSetNote";
import { useEffect, useState } from "react";
import DealsStrip from "../../components/deals/DealsStrip";
import { marginColumn } from "../../components/whatsNew/styles";
import { noteStoreClick } from "../../lib/support";
import { ChevronDownIcon } from "../../components/icons/Icons";
import { NavLink, useLocation, useNavigate, useParams } from "react-router";
import {
  formatCents,
  volumePath,
  seriesCanonicalPath,
  seriesPath,
  novelParts,
  timeAgo,
  olderThanDays,
  seriesName as seriesOfTitle,
  shopName,
} from "../../lib/prices";
import SeriesFacts from "./SeriesFacts";
import VolumeFacts from "./VolumeFacts";
import BackToNew from "./BackToNew";
import VolumeCard, { CoverFallback } from "./VolumeCard";
import PriceAges from "./PriceAges";
import HumanCheck from "../../components/humanCheck/HumanCheck";
import { pricesStyles as styles } from "./styles";
import OfferList from "./OfferList";
import { TYPE_LABEL, linkRel } from "./offerLabels";
import { stayInTrip, useFromShelf } from "../../lib/fromShelf";
import { readLocal } from "../../lib/prefs";
import { usePageMeta } from "../../lib/seo";
import { isUnknownBook, volumeMeta } from "./pageMeta";
import { useVolumeReviews } from "./reviews/useVolumeReviews";
import VolumeReviews from "./reviews/VolumeReviews";
import ShelfAction from "./ShelfAction";
import { titleKey } from "../../lib/titleKey";
import { PRICE_FRESH_DAYS } from "../../lib/priceAge";
import { useVolumeLoad } from "./useVolumeLoad";
import { NotAnIsbn, VolumeNotOpened, VolumeSkeleton } from "./VolumePageStates";
import { isbnFromTyped } from "../../lib/barcode";
import {
  dayDate,
  nearbyVolumes,
  releaseDay,
  shortDate,
  shownHistory,
  shownOffers,
  storeLinksToShow,
} from "./volumePageRules";

// the Impact script that turns Walmart links into affiliate links: out of
// index.html until Walmart approves us, so this does nothing for now
declare global {
  interface Window {
    impactStat?: (command: string) => void;
  }
}

// the history's rows, labelled like the offers' type labels
const KIND_LABEL = {
  new: TYPE_LABEL.newPrint,
  marketplace: { label: "Used & marketplace", className: styles.labelMarket },
  ebook: TYPE_LABEL.ebook,
};

export default function PriceVolume() {
  // US or Canada: switched right on the page, by anyone
  const country = useCountry();
  // shelf-only mode: the book, its facts and reviews, no prices; unless
  // they ask to see this one's
  const shelfOnly = useShelfOnly();
  const isSignedIn = useAuth((s) => s.isSignedIn);
  // the route always has an :isbn
  const isbn = useParams().isbn!;
  const [shownFor, setShownFor] = useState<string | null>(null);
  const pricesHidden = shelfOnly && shownFor !== isbn;
  const page = useVolumeLoad(isbn, country, pricesHidden);
  const loadedBook = page.data?.book ?? null;
  // with Canada picked, the Canadian prices: the price box, the headline and
  // the history all show these, never the US ones
  const canada = useCanadaPrices(
    country === "ca" ? (loadedBook?.isbn13 ?? null) : null,
  );
  // readers' reviews of it: the section below, and the rating in the tags
  const reviews = useVolumeReviews(loadedBook?.isbn13 ?? null);
  let meta = page.data ? volumeMeta(page.data, reviews.data) : null;
  // with prices hidden the tab is named for the book alone, not its prices
  if (pricesHidden && meta?.screen) meta = { ...meta, title: meta.screen };
  usePageMeta(meta);

  // an ISBN-only or outdated link: show the address with the title in it,
  // without loading the page again
  const navigate = useNavigate();
  const { pathname, search, hash, state: linkState } = useLocation();
  const fromShelf = useFromShelf();
  useEffect(() => {
    if (!loadedBook) return;
    const path = volumePath(loadedBook.isbn13, loadedBook.title);
    if (pathname !== path)
      navigate(path + search + hash, { replace: true, state: linkState });
  }, [loadedBook, pathname, search, hash, navigate, linkState]);

  // Impact (Walmart affiliate) rewrites links once when its script loads,
  // before this page has drawn them, so ask it again once they exist
  const loaded = Boolean(page.data);
  // (and once prices hidden are shown)
  useEffect(() => {
    if (loaded) window.impactStat?.("transformLinks");
  }, [loaded, isbn, pricesHidden]);

  // linked from the release calendar (#preorder): once the page has loaded,
  // straight to where to preorder it
  // (the US box or the Canadian one, whichever is shown)
  useEffect(() => {
    if (loaded && hash === "#preorder")
      document.getElementById("preorder")?.scrollIntoView({ block: "center" });
  }, [loaded, hash]);

  // not an ISBN at all (/prices/123): said so, not "check your connection"
  if (!isbnFromTyped(isbn)) return <NotAnIsbn />;
  if (page.loading) return <VolumeSkeleton />;
  if (page.error || !page.data) return <VolumeNotOpened onRetry={page.retry} />;

  const {
    book,
    series,
    volume,
    inBook,
    preorder,
    hardToFindNew,
    siblings,
    edition,
    offers: allOffers,
    olderOffers,
    history: allHistory,
    checkedAt,
    liveSources,
    storeLinks,
  } = page.data;
  // the series page: its clean address when AniList knows the series (the
  // address search engines know it by), else by name
  const seriesLink = series.info
    ? seriesCanonicalPath(series.info.name)
    : seriesPath(series.name);
  const seriesLabel = series.info?.name ?? series.name;
  // a light novel's are named "Overlord Light Novel, Vol. 3": shown as the
  // series' own name, tagged
  const shownSeries = novelParts(seriesLabel).title;
  // the name a shelf entry made here gets, and whether the series we know
  // (its cover, its genre) goes by it
  const shelfTitle = edition ? seriesLabel : seriesOfTitle(book.title);
  const isTheSeries = [
    series.info?.name,
    ...(series.info?.altNames ?? []),
  ].some(
    (name) =>
      name &&
      titleKey(novelParts(name).title) ===
        titleKey(novelParts(shelfTitle).title),
  );
  // its heading ("Series, Vol. N" when the stored title has no number)
  const shownBook = novelParts(page.data.heading ?? book.title);
  // set in settings: they only want physical copies
  const hideEbooks = readLocal("hideEbooks") === "yes";
  const inCanada = country === "ca";
  const { shown: offers, hiddenEbooks } = shownOffers(allOffers, hideEbooks);
  // nothing recent and today's being checked: the last ones, from months
  // ago, meanwhile (OlderPrices). Gone if the check can't run
  const older =
    page.refreshing && !offers.length
      ? shownOffers(olderOffers ?? [], hideEbooks).shown
      : [];
  // the history: the country's own prices
  const { history, lowestCents: lowestInHistory } = shownHistory(
    inCanada ? (canada?.history ?? null) : allHistory,
    hideEbooks,
  );
  const nearby = nearbyVolumes(siblings, volume, inBook);
  // a book we don't know as a manga: no shelf button, no reviews
  const unknownBook = isUnknownBook({ series, volume });
  // a preorder's main buttons, and the other stores listed under them
  const { buttons: preorderAt, others: otherStores } = storeLinksToShow(
    storeLinks,
    offers,
    Boolean(preorder),
  );
  // the headline: the one price its series card shows, from the server, so
  // the two never disagree (volumeService.ts cardPrice)
  const cardPrice = page.data.cardPrice ?? null;
  // above the other stores' links: what they're for
  let otherStoresTitle = "Check price at:";
  if (preorder) otherStoresTitle = "Or preorder at:";
  // (eBay is among them even with a price above: that row is one seller)
  else if (offers.length > 0) otherStoresTitle = "More places to look:";
  // an old price (past the site's fresh week), said beside it: that price's
  // own age, not the page's
  const stale =
    cardPrice && olderThanDays(cardPrice.checkedAt, PRICE_FRESH_DAYS)
      ? timeAgo(cardPrice.checkedAt)
      : null;

  return (
    <div className="fade-in">
      {fromShelf && <BackToNew />}
      <nav className={styles.crumbs} aria-label="Breadcrumb">
        {/* (shelf-only mode: their shelf, not the price search) */}
        <NavLink to={shelfOnly ? "/shelf" : "/"} className="tap" viewTransition>
          {shelfOnly ? "My shelf" : "Price check"}
        </NavLink>
        <span aria-hidden>/</span>
        <NavLink
          to={seriesLink}
          className="tap"
          viewTransition
          {...stayInTrip(fromShelf)}
        >
          {shownSeries}
        </NavLink>
        <span aria-hidden>/</span>
        <span aria-current="page">
          {volume != null ? `Vol. ${volume}` : shownBook.title}
        </span>
      </nav>
      {/* the sales strip and the margin column beside it. The page is block
          flow, so the strip's margins pass through this box: its top is the
          strip's edge, or the article's when there's no strip */}
      <div className="relative">
        {!pricesHidden && (
          <>
            <DealsStrip page="volume" spot="top" />
            <div className={marginColumn}>
              <DealsStrip page="volume" spot="margin" />
            </div>
          </>
        )}
      </div>

      <article className={styles.volume}>
        <figure className={styles.volumeCover}>
          <CoverFallback
            number={volume}
            seriesCoverUrl={series.info?.coverUrl}
            seriesName={seriesLabel}
          />
          {/* the page's own cover: the widest it's drawn anywhere */}
          <Cover
            url={book.coverUrl}
            sizes="(max-width: 720px) 102px, 238px"
            alt={book.title}
            eager
          />
          {shownBook.lightNovel && <LightNovelBand />}
        </figure>

        <header className={styles.volumeHead}>
          <h1 className={styles.volumeTitle}>{shownBook.title}</h1>
          <p className={styles.volumeMeta}>
            {[book.authors, book.publisher, book.year]
              .filter(Boolean)
              // the dot stays at a line's end, never starts the next
              .join("\u00a0· ")}
          </p>
          <p className={styles.isbn}>
            {/* the title says the number already: on a phone the room
                goes to the prices, so they show before any scrolling */}
            {/* not out yet: said first, before anything else about it */}
            {preorder && (
              <span className={`${styles.tag} border-accent! text-accent`}>
                {pricesHidden
                  ? `Not out yet · ${releaseDay(preorder)}`
                  : `Preorder · out ${releaseDay(preorder)}`}
              </span>
            )}
            {volume != null && (
              <span className={`${styles.tag} upto-720:hidden`}>
                Vol. {volume}
              </span>
            )}
            {inBook && (
              <span className={styles.tag}>
                Vols. {inBook.from}–{inBook.to} in one book
              </span>
            )}
            {/* no store we check has had it new for a while: what that means
                on a hover or a keyboard's focus (a button, so it's reached
                and named; Escape puts the bubble away). Not with prices
                hidden: it's about stores */}
            {hardToFindNew && !pricesHidden && (
              <button
                type="button"
                className={styles.hardTag}
                aria-describedby="hard-to-find-tip"
                onKeyDown={(e) => {
                  if (e.key === "Escape") e.currentTarget.blur();
                }}
              >
                {HARD_STAMP}
                <InfoIcon aria-hidden className="size-3.5" />
                <span
                  id="hard-to-find-tip"
                  className={styles.hardTagBubble}
                  role="tooltip"
                >
                  {hardToFindLine(hardToFindNew.lastNewAt)}{" "}
                  {hardUsedLine(
                    allOffers.some(
                      (o) =>
                        o.condition !== "new" &&
                        o.inStock !== false &&
                        o.format === "print",
                    ),
                  )}
                </span>
              </button>
            )}
            <span className={styles.tag}>ISBN-13 {book.isbn13}</span>
          </p>
          <p className={styles.partOf}>
            Part of{" "}
            <NavLink to={seriesLink} viewTransition {...stayInTrip(fromShelf)}>
              {shownSeries}
            </NavLink>
          </p>
          {/* the country's own numbers: Canadian ones with Canada picked */}
          {cardPrice && !pricesHidden && (
            <p className={styles.bestLine}>
              {cardPrice.kind === "used"
                ? "Used from"
                : preorder
                  ? "Preorder from"
                  : "New from"}{" "}
              <strong>{formatCents(cardPrice.cents)}</strong> at{" "}
              {shopName(cardPrice.store)}
              {stale && (
                // this price's own age: the list's "checked" is the newest
                // look at any store, which reads as a second answer
                <span className={styles.bestAside}>
                  {" "}
                  · this price seen {stale}
                </span>
              )}
            </p>
          )}
          {/* where it's seen before anyone heads off to a store */}
          <div className={styles.volumeActions}>
            {/* nothing to put on a manga shelf for a book that isn't a manga */}
            {unknownBook ? (
              <p className={styles.bestAside}>
                We don't know this book as a manga.
              </p>
            ) : (
              <ShelfAction
                isbn13={book.isbn13.trim()}
                series={seriesLabel}
                alsoCalled={series.name}
                // a book of an edition goes on its series' own entry
                title={shelfTitle}
                seriesCover={isTheSeries ? series.info?.coverUrl : null}
                seriesGenre={isTheSeries ? series.info?.genre : undefined}
                volume={volume}
                editionBook={
                  edition && volume != null
                    ? {
                        name: bookName(edition.label, volume),
                        title: book.title,
                        holds: edition.volumes,
                      }
                    : undefined
                }
              />
            )}
          </div>
        </header>

        <div className={styles.volumeBody}>
          {/* Cloudflare's question, if it asks before a live check */}
          <HumanCheck />
          {pricesHidden && (
            <p className={styles.note}>
              Prices are hidden.{" "}
              <button
                type="button"
                className="cursor-pointer font-medium text-ink underline decoration-accent underline-offset-3"
                onClick={() => setShownFor(isbn)}
              >
                Show them for this volume
              </button>{" "}
              ·{" "}
              <button
                type="button"
                className="cursor-pointer text-ink-soft underline underline-offset-3"
                onClick={() => void savePrefs({ shelfOnly: "off" }, isSignedIn)}
              >
                Show everywhere
              </button>
            </p>
          )}
          {/* one country's prices at a time */}
          {inCanada && !pricesHidden && (
            <CanadaPrices
              isbn={book.isbn13}
              data={canada}
              volume={volume}
              preorder={preorder ? releaseDay(preorder) : null}
              seriesLink={seriesLink}
            />
          )}
          {!inCanada && !pricesHidden && (
            // the tour points at all of it, heading and US/Canada switch
            // included, so Kenji sits above and covers none of it
            <section aria-labelledby="offers-title" data-tour="prices">
              <div className={styles.sectionHeadRow}>
                <h2 id="offers-title" className={styles.sectionTitle}>
                  Prices
                </h2>
                <span className={styles.checkedRow}>
                  {/* (older prices say it under them) */}
                  {page.refreshing && older.length ? null : page.refreshing ? (
                    <span className={styles.checked} role="status">
                      checking stores…
                    </span>
                  ) : (
                    <PriceAges offers={offers} checkedAt={checkedAt} />
                  )}
                  <CountrySwitch />
                </span>
              </div>

              {preorder ? (
                // not out yet: what the stores ask first, then the other
                // places to order it
                <div className="flex flex-col gap-4">
                  {/* the stores' live prices for it, each said to be a preorder */}
                  {offers.length > 0 && (
                    <OfferList
                      key={isbn}
                      offers={offers}
                      formatPrice={formatCents}
                      volume={volume}
                      preorder
                    />
                  )}
                  <div id="preorder" className={styles.preorder}>
                    <p className="m-0">
                      <b>Preorder</b>: out <b>{releaseDay(preorder)}</b>. Order
                      it now and it ships on release day.
                    </p>
                    {preorderAt.length > 0 && (
                      <div className={styles.preorderButtons}>
                        {preorderAt.map((s, i) => (
                          <a
                            key={s.store}
                            href={s.url}
                            target="_blank"
                            rel={linkRel(s)}
                            onClick={noteStoreClick}
                            onAuxClick={noteStoreClick}
                            className={`btn ${i === 0 ? "btn-primary" : "btn-secondary"}`}
                            aria-label={`Preorder on ${s.store}. Opens the store in a new tab`}
                          >
                            {i === 0 ? `Preorder on ${s.store}` : s.store}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : older.length > 0 ? (
                <OlderPrices key={isbn} offers={older} volume={volume} />
              ) : offers.length > 0 ? (
                <OfferList
                  key={isbn}
                  offers={offers}
                  formatPrice={formatCents}
                  volume={volume}
                />
              ) : (
                <p className={styles.note}>
                  {page.refreshing ? (
                    // nothing stored yet and the live check still going: not
                    // "no prices" until it answers
                    <>Checking stores for prices…</>
                  ) : hardToFindNew ? (
                    // hard to find new: never "it's often still in stock"
                    <>
                      {hardToFindLine(hardToFindNew.lastNewAt)}{" "}
                      <a href="#links-title">The store links below</a> find used
                      copies too.
                    </>
                  ) : liveSources.length ? (
                    <>
                      No live prices for this one right now. It's often still in
                      stock, so{" "}
                      <a href="#links-title">check the store links below</a> for
                      Amazon, Barnes &amp; Noble and more.
                    </>
                  ) : (
                    <>
                      Live prices aren't switched on yet.{" "}
                      <a href="#links-title">Check the store links below</a> for
                      now.
                    </>
                  )}
                </p>
              )}

              <BoxSetNote offers={allOffers} to={seriesLink} />

              {hiddenEbooks > 0 && (
                <p className={styles.checked}>
                  {hiddenEbooks} ebook {hiddenEbooks === 1 ? "price" : "prices"}{" "}
                  hidden.{" "}
                  <NavLink to="/settings/prices" viewTransition>
                    Change in settings
                  </NavLink>
                </p>
              )}

              {otherStores.length > 0 && (
                <div className={styles.otherStores}>
                  <h3 id="links-title" className={styles.otherStoresTitle}>
                    {otherStoresTitle}
                  </h3>
                  <ul className={styles.storeLinks}>
                    {otherStores.map((s) => (
                      <li key={s.store}>
                        <a
                          href={s.url}
                          target="_blank"
                          rel={linkRel(s)}
                          onClick={noteStoreClick}
                          onAuxClick={noteStoreClick}
                          aria-label={`${s.store}. Opens the store in a new tab`}
                        >
                          {s.store}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {/* one note under the links */}
              {storeLinks.some((s) => s.affiliate) && (
                <AffiliateNote
                  amazon={storeLinks.some(
                    (s) => s.store === "Amazon" && s.affiliate,
                  )}
                />
              )}
            </section>
          )}
          {!pricesHidden && <DealsStrip page="volume" spot="under" />}

          {history && !pricesHidden && (
            // open to start with; its heading still folds it away
            <details className={styles.historyFold} open>
              <summary className={styles.historySummary}>
                <h2 className={styles.sectionTitle}>Price history</h2>
                <span className={styles.checked}>
                  lowest {formatCents(lowestInHistory)}
                </span>
                <ChevronDownIcon />
              </summary>
              <div className={styles.history}>
                {history.kinds.map((k) => (
                  <div key={k.kind} className={styles.historyRow}>
                    <span className={KIND_LABEL[k.kind].className}>
                      {KIND_LABEL[k.kind].label}
                    </span>
                    <dl className={styles.historyStats}>
                      <div>
                        <dt>Lowest</dt>
                        <dd>{formatCents(k.lowCents)}</dd>
                        <dd className={styles.statDate}>{dayDate(k.lowAt)}</dd>
                        <dd className={styles.statStore} title={k.lowStore}>
                          {k.lowStore}
                        </dd>
                      </div>
                      <div>
                        <dt>Highest</dt>
                        <dd>{formatCents(k.highCents)}</dd>
                        <dd className={styles.statDate}>{dayDate(k.highAt)}</dd>
                        <dd className={styles.statStore} title={k.highStore}>
                          {k.highStore}
                        </dd>
                      </div>
                      <div>
                        <dt>Median</dt>
                        <dd>{formatCents(k.medianCents)}</dd>
                        <dd className={styles.statDate}>
                          {k.listings} price{k.listings === 1 ? "" : "s"} seen
                        </dd>
                      </div>
                    </dl>
                  </div>
                ))}
              </div>
              <p className={styles.checked}>
                Every in-stock price at the stores we check, across{" "}
                {history.checks} check{history.checks === 1 ? "" : "s"},{" "}
                {shortDate(history.since)}
                {history.checks > 1 && ` to ${shortDate(history.lastSeen)}`}
              </p>
            </details>
          )}

          {page.data.about && (
            <section aria-labelledby="volume-about">
              <h2 id="volume-about" className={styles.sectionTitle}>
                About this volume
              </h2>
              <VolumeFacts
                about={page.data.about}
                pricesHidden={pricesHidden}
              />
            </section>
          )}

          {series.info && (
            <section aria-labelledby="series-about">
              <h2 id="series-about" className={styles.sectionTitle}>
                About this series
              </h2>
              <SeriesFacts info={series.info} />
            </section>
          )}
        </div>
      </article>

      {reviews.data && !unknownBook && (
        <VolumeReviews
          isbn13={book.isbn13}
          volumeLabel={volume != null ? `vol. ${volume}` : "this book"}
          data={reviews.data}
          reload={reviews.reload}
        />
      )}

      {nearby.length > 0 && (
        <section className={styles.siblings} aria-labelledby="siblings-title">
          <div className={styles.sectionHeadRow}>
            <h2 id="siblings-title" className={styles.sectionTitle}>
              From the same series
            </h2>
            <NavLink
              to={seriesLink}
              className={styles.textBtn}
              viewTransition
              {...stayInTrip(fromShelf)}
            >
              See them all
            </NavLink>
          </div>
          <ul className={styles.row}>
            {nearby.map((v) => (
              <li key={v.isbn13}>
                <VolumeCard
                  {...v}
                  title={
                    v.inBook ? `Book ${v.inBook.book}` : `Vol. ${v.volume}`
                  }
                  fullTitle={v.title}
                  seriesCoverUrl={series.info?.coverUrl}
                  seriesName={seriesLabel}
                  priceCents={pricesHidden ? null : v.knownPriceCents}
                  usedCents={pricesHidden ? null : v.usedCents}
                  hardToFindNew={!pricesHidden && v.hardToFindNew}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
      {!pricesHidden && (
        <DealsStrip page="volume" spot="bottom" className="mt-10 mb-6" />
      )}
    </div>
  );
}
