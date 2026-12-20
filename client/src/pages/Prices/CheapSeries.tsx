// /complete-series-under-60: finished manga whose every volume can be bought
// new for $60 or less in all (server prices/cheapSeries.ts). Each card opens
// the series' page, where every volume's prices are.
import { useEffect, useState } from "react";
import { NavLink } from "react-router";
import SeriesPicture from "../../components/cover/SeriesPicture";
import Mascot from "../../components/mascot/Mascot";
import SlowLoadQuote from "../../components/slowLoadQuote/SlowLoadQuote";
import {
  CHEAP_SERIES_DESCRIPTION,
  CHEAP_SERIES_INTRO,
  CHEAP_SERIES_NOTE,
  CHEAP_SERIES_PATH,
  CHEAP_SERIES_TITLE,
  cheapSeriesFacts,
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
  const [series, setSeries] = useState<Series[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (canada) return;
    const controller = new AbortController();
    getCheapSeries(controller.signal)
      .then((r) => setSeries(r.series))
      .catch((e: Error) => {
        if (e.name !== "AbortError") setFailed(true);
      });
    return () => controller.abort();
  }, [canada]);

  usePageMeta({
    title: CHEAP_SERIES_TITLE,
    screen: "Under $60",
    description: CHEAP_SERIES_DESCRIPTION,
    path: CHEAP_SERIES_PATH,
  });

  // what to say with no list to show
  const says = canada
    ? "This list is US-only for now."
    : failed
      ? "The list didn't load."
      : series?.length === 0
        ? "No series under $60 right now."
        : null;

  return (
    <div className={`${styles.page} fade-in`}>
      <nav className={styles.crumbs} aria-label="Breadcrumb">
        <NavLink to="/" className="tap" viewTransition>
          Price check
        </NavLink>
        <span aria-hidden>/</span>
        <span aria-current="page">Under $60</span>
      </nav>
      <header className={styles.indexHead}>
        <h1 className={styles.title}>{CHEAP_SERIES_TITLE}</h1>
        <p className={styles.sub}>{CHEAP_SERIES_INTRO}</p>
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
              : "Open any series to see what each volume costs."}
          </p>
          <NavLink to="/series" className="btn btn-secondary" viewTransition>
            Browse every series
          </NavLink>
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
                  <span className={styles.cardMeta}>{cheapSeriesFacts(s)}</span>
                </NavLink>
              </li>
            ))}
          </ul>
          <p className="max-w-[62ch] text-[0.85rem] leading-[1.5] text-muted">
            {CHEAP_SERIES_NOTE}
          </p>
        </>
      )}
    </div>
  );
}
