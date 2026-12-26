import { isbnFromTyped } from "../../lib/barcode";
import { askedEdition } from "../../lib/editions";
import { offersBudgets } from "../../lib/cheapSeries";
import { inCanada } from "../../lib/country";
import CountrySwitch from "./canada/CountrySwitch";
import { useCountry } from "../../lib/prefs";
import { useEffect, useState } from "react";
import {
  NavLink,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router";
import {
  storeLinkOf,
  type Highlights as HighlightsData,
  type SeriesHit,
} from "../../lib/types";
import { probablySignedIn, useAuth } from "../../store/auth";
import {
  findSeries,
  getHighlights,
  percentOff,
  seriesPath,
} from "../../lib/prices";
import SeriesSearchBox from "./SeriesSearchBox";
import VolumeCard from "./VolumeCard";
import BudgetRow from "./BudgetRow";
import SeriesCard from "./SeriesCard";
import { pricesStyles as styles } from "./styles";
import Mascot from "../../components/mascot/Mascot";
import { DID_YOU_MEAN } from "../../lib/nearMatches";
import SlowLoadQuote from "../../components/slowLoadQuote/SlowLoadQuote";
import { usePageMeta } from "../../lib/seo";
import WhatsNew from "../../components/whatsNew/WhatsNew";
import ReleaseTip from "../../components/whatsNew/ReleaseTip";
import TakeTourButton from "../../components/tour/TakeTourButton";
import DealsStrip from "../../components/deals/DealsStrip";
import { homeDeals } from "../../lib/dealsShown";
import { useShelfDeals } from "./useShelfDeals";
import WhyCollectors from "./WhyCollectors";
import InstallAppButton from "../../components/installApp/InstallAppButton";
import RangePager from "../../components/rangePager/RangePager";
import { useUrlPages } from "../../components/rangePager/useUrlPages";

// search results to a page; the rest are behind the pager under them
const RESULTS_A_PAGE = 30;

// phones get short names, so three even buttons fit across
const QUICK_PICKS = [
  { name: "One Piece", only: "upto-720:grid" },
  { name: "Jujutsu Kaisen", only: "upto-720:hidden" },
  { name: "Chainsaw Man", only: "upto-720:hidden" },
  { name: "Frieren", only: "upto-720:grid" },
  { name: "Berserk", only: "hidden upto-720:grid" },
  { name: "Dandadan", only: "hidden upto-720:grid" },
  { name: "Bleach", only: "hidden upto-720:grid" },
  { name: "Naruto", only: "hidden upto-720:grid" },
];

export default function PriceSearch() {
  const [params] = useSearchParams();
  // US or Canada: the volume pages follow whatever's picked here
  const country = useCountry();
  // as much as the server searches (a link can carry more than the box takes)
  const query = (params.get("q") ?? "").trim().slice(0, 100).trim();
  // an edition named in the search ("berserk deluxe"): each result opens on
  // that line's books (the series page's Other editions)
  const edition = params.get("edition");
  // results are kept with the query they belong to, so a stale answer
  // never shows under a newer search
  const [result, setResult] = useState<{
    query: string;
    items: SeriesHit[];
    // found by one of its words: a typo's guesses
    guessed?: boolean;
    error: string;
  }>({ query: "", items: [], error: "" });
  const [attempt, setAttempt] = useState(0);
  const { pageItems, pager } = useUrlPages(
    result.items,
    "results-title",
    RESULTS_A_PAGE,
  );
  // the front page is the one to find; result lists for a typed query are
  // thin and endless, so they stay out of search engines
  usePageMeta(
    query
      ? { title: `"${query}" manga prices`, path: "/", noindex: true }
      : { path: "/" },
  );

  // a search that came by link rather than the box, as the box would take
  // it: an ISBN (dashes and all) opens its volume, and "berserk deluxe" is
  // Berserk shown on its Deluxe books (SeriesSearchBox does the same)
  const navigate = useNavigate();
  const linkIsbn = isbnFromTyped(query);
  const linkEdition = askedEdition(query);
  const askedEditionAlready = params.get("edition");
  useEffect(() => {
    if (linkIsbn) {
      navigate(`/prices/${linkIsbn}`, { replace: true });
      return;
    }
    if (linkEdition.edition && !askedEditionAlready)
      navigate(
        `/?${new URLSearchParams({ q: linkEdition.series, edition: linkEdition.edition })}`,
        { replace: true },
      );
  }, [
    linkIsbn,
    linkEdition.edition,
    linkEdition.series,
    askedEditionAlready,
    navigate,
  ]);

  useEffect(() => {
    if (query.length < 2) return;
    const controller = new AbortController();
    findSeries(query, controller.signal)
      .then(({ hits, guessed }) =>
        setResult({ query, items: hits, guessed, error: "" }),
      )
      .catch((e) => {
        if (e.name !== "AbortError") {
          setResult({ query, items: [], error: e.message });
        }
      });
    return () => controller.abort();
  }, [query, attempt]);

  const searching = query.length >= 2;
  // typed like an ISBN (10 or 13 digits) but one doesn't check out: a typo,
  // not a missing series
  const isbnDigits = query.replace(/[\s-]/g, "");
  const badIsbn =
    /^(\d{13}|\d{9}[\dXx])$/.test(isbnDigits) && !isbnFromTyped(query);
  const isSignedIn = useAuth((s) => s.isSignedIn);
  // newcomers meet the tracker first; prices are what comes next
  const guest =
    !query &&
    (isSignedIn === false || (isSignedIn === null && !probablySignedIn()));
  const loading = searching && result.query !== query;
  // they've just deleted their account (Settings, Account)
  const accountDeleted = Boolean(
    (useLocation().state as { accountDeleted?: boolean } | null)
      ?.accountDeleted,
  );

  return (
    <div className={`${styles.page} fade-in`}>
      {accountDeleted && (
        <p className={styles.note} role="status">
          Your account is deleted, with your shelf and everything on it.
        </p>
      )}
      {guest && (
        <h1 className={styles.homeTitle}>
          Your manga, <span className={styles.homeHit}>tracked</span> and{" "}
          <span className={styles.homeHit}>priced</span>.
        </h1>
      )}
      {/* the sales strip and the front share one box, so the margin column
          (the margin's sales, then What's new) starts level with the strip,
          or with the front when there's no strip */}
      <div className={styles.frontBand}>
        {!searching && <DealsStrip page="home" spot="top" />}
        <div className={styles.front}>
          <div className={guest ? styles.halves : undefined}>
            {guest && (
              <section
                className={styles.trackHalf}
                aria-labelledby="track-title"
              >
                <span className={`printed ${styles.halfMascot}`} aria-hidden>
                  <Mascot mood="happy" />
                </span>
                <h2 id="track-title" className={styles.halfTitle}>
                  Track what you read
                </h2>
                {/* (a tablet's card is wide: clear of Kenji in its corner) */}
                <p className={`${styles.sub} upto-860:pr-16 upto-520:pr-0`}>
                  <span className="upto-720:hidden">
                    Save the last chapter you read, rate what you finish, and
                    see which series have a new volume out.
                  </span>
                  <span className="hidden upto-720:inline">
                    Keep your place and see what's out.
                  </span>
                </p>
                <ul className={styles.trackGets}>
                  {[
                    "Keep your place in every series",
                    "Get notified when new volumes come out",
                    "Find out how much the next volume costs",
                  ].map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                <div className={styles.halfActions}>
                  <NavLink
                    to="/signup"
                    className={`btn btn-primary ${styles.halfButton}`}
                    viewTransition
                  >
                    Start your shelf
                  </NavLink>
                  <TakeTourButton
                    className={`btn btn-secondary ${styles.halfButton}`}
                  >
                    Try the demo first →
                  </TakeTourButton>
                  <NavLink
                    to="/signin"
                    className={`btn btn-ghost ${styles.halfButton} upto-720:hidden`}
                    viewTransition
                  >
                    Sign in
                  </NavLink>
                </div>
                {/* the phone apps, for someone who came by a link: the App
                    Store and Google Play (nothing inside the Play app) */}
                <InstallAppButton className={styles.getApp}>
                  On iPhone or Android? Get the app{"\u00a0"}→
                </InstallAppButton>
              </section>
            )}

            <header className={styles.searchHead}>
              {guest ? (
                <h2 className={styles.halfTitle}>Find what it costs</h2>
              ) : (
                <h1 className={styles.title}>Price check</h1>
              )}
              <p className={styles.sub}>
                Find a series, then see what{" "}
                {country === "ca" ? "stores in Canada" : "US stores"} charge for
                each volume.
              </p>
              {/* a div: the switch is a group of buttons, which a <p> can't hold */}
              <div className="flex flex-wrap items-center gap-2 text-[0.9rem] text-ink-soft">
                <CountrySwitch />
              </div>

              <SeriesSearchBox
                initialQuery={query}
                autoFocus={!query && !guest}
              />

              {!searching && (
                <p className={styles.quick}>
                  <span>Try</span>
                  {QUICK_PICKS.map(({ name, only }) => (
                    <NavLink
                      key={name}
                      // short hand-picked names, not AniList's: found by name
                      to={seriesPath(name)}
                      className={only}
                      viewTransition
                    >
                      {name}
                    </NavLink>
                  ))}
                </p>
              )}
            </header>
          </div>

          {/* a third way in, for someone coming from the anime: one bold
            caption strip under the two panels, all of it a link */}
          {!searching && (
            <NavLink
              to="/after-the-anime"
              className={styles.animeDoor}
              viewTransition
            >
              <span className={styles.animeDoorTitle}>Finished the anime?</span>
              <span className={styles.animeDoorText}>
                Find the chapter and volume of the manga to start from.
              </span>
              <span className={styles.animeDoorGo}>Find where to start →</span>
            </NavLink>
          )}
        </div>
        {!searching && (
          <WhatsNew>
            <DealsStrip page="home" spot="margin" />
          </WhatsNew>
        )}
      </div>

      {loading && (
        <div className={styles.grid} aria-busy="true" aria-label="Searching">
          <SlowLoadQuote />
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className={`skeleton ${styles.cardSkeleton}`} />
          ))}
        </div>
      )}

      {!loading && searching && result.error && (
        <div className={styles.empty} role="alert">
          <span className="printed mascot-spot" aria-hidden>
            <Mascot mood="panic" />
          </span>
          <p className={styles.emptyTitle}>Couldn't search right now.</p>
          <p>Check your connection and try again in a moment.</p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setResult({ query: "", items: [], error: "" });
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}

      {!loading && searching && !result.error && result.items.length === 0 && (
        <div className={styles.empty}>
          <span className="printed mascot-spot" aria-hidden>
            <Mascot mood="confused" />
          </span>
          {badIsbn ? (
            <>
              <p className={styles.emptyTitle}>That ISBN doesn't add up.</p>
              <p>A digit may be off. Check it against the back of the book.</p>
            </>
          ) : (
            <>
              <p className={styles.emptyTitle}>No English series found.</p>
              <p>
                Try the name printed on the US cover, or paste the ISBN from the
                back of a volume.
              </p>
            </>
          )}
          <p className={styles.quick}>
            <NavLink to="/series" viewTransition>
              Browse every series
            </NavLink>
          </p>
        </div>
      )}

      {!loading && searching && result.items.length > 0 && (
        <section aria-labelledby="results-title">
          <h2 id="results-title" className={styles.count} aria-live="polite">
            {result.guessed
              ? DID_YOU_MEAN
              : `${result.items.length} series for “${query}”`}
          </h2>
          <ul className={`${styles.grid} ${styles.levelNames}`}>
            {pageItems.map((s) => (
              <li key={s.slug}>
                <SeriesCard
                  series={s}
                  to={
                    edition
                      ? `${seriesPath(s.name)}&${new URLSearchParams({ edition })}`
                      : undefined
                  }
                />
              </li>
            ))}
          </ul>
          <RangePager {...pager} label="Result pages" />
        </section>
      )}

      {!searching && <Highlights />}
      {/* someone new: what it does that a price list doesn't */}
      {!searching && guest && <WhyCollectors />}
      {!searching && <DealsStrip page="home" spot="bottom" />}
      <ReleaseTip enabled={!searching} />
    </div>
  );
}

// one series: cover, name and what AniList knows about it
// what to show before anyone searches: trending series (AniList), deals and
// recent checks (from prices already saved). None of it spends a search
function Highlights() {
  const [data, setData] = useState<HighlightsData | null>(null);
  // the deals row: their own series first, volumes they own left out
  const shelfDeals = useShelfDeals();

  useEffect(() => {
    const controller = new AbortController();
    getHighlights(controller.signal)
      .then(setData)
      .catch(() => setData({ trending: [], deals: [], recent: [] }));
    return () => controller.abort();
  }, []);

  // these rows are US prices: someone shopping in Canada is told deals are
  // US-only for now, and isn't shown US prices that read like Canadian ones
  const canada = inCanada();

  if (!data) {
    return (
      <div className={styles.grid} aria-busy="true" aria-label="Loading">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className={`skeleton ${styles.cardSkeleton}`} />
        ))}
      </div>
    );
  }
  // deals on their series, then the top ones (lib/dealsShown.ts); none while
  // their shelf is being asked, so no cover shows and then moves or vanishes
  const deals =
    shelfDeals === undefined
      ? []
      : homeDeals(data, shelfDeals?.owned ?? null, shelfDeals?.first);
  // just checked, less what the deals row above already shows; held back
  // with it while their shelf is asked, so no card shows and then vanishes
  const inDeals = new Set(deals.map((d) => d.isbn13));
  const recent =
    shelfDeals === undefined
      ? []
      : data.recent.filter((r) => !inDeals.has(r.isbn13));

  return (
    <>
      {data.trending.length > 0 && (
        <section aria-labelledby="trending-title">
          <div className={styles.linkHeadRow}>
            <h2 id="trending-title" className={styles.sectionTitle}>
              Popular this season
            </h2>
            <NavLink to="/series" className={styles.textBtn} viewTransition>
              All series →
            </NavLink>
          </div>
          <ul className={styles.row}>
            {data.trending.map((s) => (
              <li key={s.slug}>
                <SeriesCard series={s} canonical />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* worked out from US prices, like the deals; the website's only */}
      {!canada && offersBudgets() && <BudgetRow />}

      {canada && deals.length > 0 && (
        <section aria-labelledby="deals-title">
          <h2 id="deals-title" className={styles.sectionTitle}>
            Latest deals
          </h2>
          <p className={styles.sub}>Deals are US-only for now.</p>
        </section>
      )}

      {!canada && deals.length > 0 && (
        <section aria-labelledby="deals-title">
          <div className={styles.linkHeadRow}>
            <h2 id="deals-title" className={styles.sectionTitle}>
              Latest deals
            </h2>
            <NavLink to="/deals" className={styles.textBtn} viewTransition>
              All deals →
            </NavLink>
          </div>
          <ul className={`${styles.row} ${styles.levelPrices}`}>
            {deals.map((d) => (
              <li key={d.isbn13}>
                <VolumeCard
                  {...d}
                  priceCents={d.priceCents}
                  wasCents={d.avgCents}
                  // how much off, as a sticker on the cover, as on Deals
                  offPercent={percentOff(d)}
                  // straight to the store with that price, as on Deals
                  storeLink={storeLinkOf(d)}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* under the deals, where a sale is placed under the prices */}
      <DealsStrip page="home" spot="under" />

      {!canada && recent.length > 0 && (
        <section aria-labelledby="recent-title">
          <h2 id="recent-title" className={styles.sectionTitle}>
            Prices just checked
          </h2>
          <ul className={`${styles.row} ${styles.levelPrices}`}>
            {recent.map((r) => (
              <li key={r.isbn13}>
                <VolumeCard {...r} priceCents={r.priceCents} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
