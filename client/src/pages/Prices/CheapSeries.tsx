// /complete-series-under-60, -120 and -200: finished manga whose every
// volume can be bought new for that much or less in all (server
// prices/cheapSeries.ts). Press a budget and the list changes; each has its
// own address. The whole list is asked for once, so changing is instant. Each
// card opens the series' page, where every volume's prices are.
import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import SeriesPicture from "../../components/cover/SeriesPicture";
import Mascot from "../../components/mascot/Mascot";
import SlowLoadQuote from "../../components/slowLoadQuote/SlowLoadQuote";
import {
  budgetOf,
  BUDGETS,
  CHEAP_SERIES_INTRO,
  CHEAP_SERIES_NOTE,
  cheapSeriesDescription,
  cheapSeriesFacts,
  cheapSeriesPath,
  cheapSeriesTitle,
  nextBudget,
  noCheapSeries,
  withinBudget,
  type CheapSeries as Series,
} from "../../lib/content/cheapSeries";
import { inCanada } from "../../lib/country";
import {
  formatUsd,
  getCheapSeries,
  seriesCanonicalPath,
} from "../../lib/prices";
import { usePageMeta } from "../../lib/seo";
import { pricesStyles as styles } from "./styles";

export default function CheapSeries() {
  // worked out from US prices only, like the deals
  const canada = inCanada();
  const budget = budgetOf(useLocation().pathname) ?? BUDGETS[0];
  // every series up to the highest budget
  const [all, setAll] = useState<Series[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (canada) return;
    const controller = new AbortController();
    getCheapSeries(controller.signal)
      .then((r) => setAll(r.series))
      .catch((e: Error) => {
        if (e.name !== "AbortError") setFailed(true);
      });
    return () => controller.abort();
  }, [canada]);

  usePageMeta({
    title: cheapSeriesTitle(budget),
    screen: `Under $${budget}`,
    description: cheapSeriesDescription(budget),
    path: cheapSeriesPath(budget),
  });

  const series = all && withinBudget(all, budget);
  const next = all && nextBudget(all, budget);

  // what to say with no list to show
  const says = canada
    ? "This list is US-only for now."
    : failed
      ? "The list didn't load."
      : series?.length === 0
        ? noCheapSeries(budget)
        : null;

  return (
    <div className={`${styles.page} fade-in`}>
      <nav className={styles.crumbs} aria-label="Breadcrumb">
        <NavLink to="/" className="tap" viewTransition>
          Price check
        </NavLink>
        <span aria-hidden>/</span>
        <span aria-current="page">Under ${budget}</span>
      </nav>
      <header className={styles.indexHead}>
        <h1 className={styles.title}>{cheapSeriesTitle(budget)}</h1>
        <p className={styles.sub}>{CHEAP_SERIES_INTRO}</p>
        {/* nothing to pick between with no list at all */}
        {!canada && !failed && (
          <nav
            className={styles.budgets}
            aria-label="Your budget"
            data-keeps-focus
          >
            {BUDGETS.map((b) => (
              <Link
                key={b}
                to={cheapSeriesPath(b)}
                aria-current={b === budget ? "page" : undefined}
                // as the other lists' filters: the page stays where it is,
                // and Back leaves it
                replace
                preventScrollReset
              >
                <b>Under ${b}</b>
                <span>
                  {all ? `${withinBudget(all, b).length} series` : "\u00a0"}
                </span>
              </Link>
            ))}
          </nav>
        )}
      </header>

      {says ? (
        <div className={styles.empty} role={failed ? "alert" : undefined}>
          <span className="printed mascot-spot" aria-hidden>
            <Mascot mood="confused" />
          </span>
          <p className={styles.emptyTitle}>{says}</p>
          <p>
            {failed
              ? "Try again in a moment."
              : next && !canada
                ? "A bigger budget has some."
                : "Open any series to see what each volume costs."}
          </p>
          {next && !canada && !failed ? (
            <Link
              to={cheapSeriesPath(next.budget)}
              className="btn btn-secondary"
              replace
            >
              See {next.more} under ${next.budget}
            </Link>
          ) : (
            <NavLink to="/series" className="btn btn-secondary" viewTransition>
              Browse every series
            </NavLink>
          )}
        </div>
      ) : series === null ? (
        <div aria-busy="true" aria-label="Loading">
          <SlowLoadQuote />
          <div className={styles.grid}>
            {Array.from({ length: 12 }, (_, i) => (
              <div key={i} className={`skeleton ${styles.cardSkeleton}`} />
            ))}
          </div>
        </div>
      ) : (
        <>
          <ul className={styles.grid}>
            {series.map((s) => (
              <li key={s.name}>
                <NavLink
                  to={seriesCanonicalPath(s.name)}
                  className={styles.card}
                  viewTransition
                >
                  <span className={styles.cover}>
                    <SeriesPicture
                      name={s.name}
                      url={s.coverUrl}
                      sizes="(max-width: 720px) 110px, 156px"
                    />
                  </span>
                  <span className={styles.cardTitle}>{s.name}</span>
                  <span className={`${styles.cardPrice} flex-wrap`}>
                    {formatUsd(s.totalCents)}
                    {s.shippingExtra && (
                      <span className={styles.cardPriceKind}>+ shipping</span>
                    )}
                  </span>
                  {/* balanced: on two lines, the day stays in one piece */}
                  <span className={`${styles.cardMeta} text-balance`}>
                    {cheapSeriesFacts(s)}
                  </span>
                </NavLink>
              </li>
            ))}
          </ul>
          {next && (
            <Link
              to={cheapSeriesPath(next.budget)}
              className={`btn btn-secondary ${styles.budgetMore}`}
              replace
            >
              See {next.more} more under ${next.budget}
            </Link>
          )}
          <p className="max-w-[62ch] text-[0.85rem] leading-[1.5] text-muted">
            {CHEAP_SERIES_NOTE}
          </p>
        </>
      )}
    </div>
  );
}
