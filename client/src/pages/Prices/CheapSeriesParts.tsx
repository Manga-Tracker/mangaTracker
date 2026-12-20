// The parts of the budget pages ("Complete manga series under $60"): the
// budgets to press, and a series with its total (the price home's row too)
import { Link, NavLink } from "react-router";
import SeriesPicture from "../../components/cover/SeriesPicture";
import {
  BUDGETS,
  cheapSeriesPath,
  withinBudget,
  type Budget,
  type CheapSeries,
} from "../../lib/content/cheapSeries";
import { formatUsd, seriesCanonicalPath } from "../../lib/prices";
import { pricesStyles as styles } from "./styles";
import { SEE_STORES } from "../../lib/seeStores";

// on a budget's page, as the other lists' filters: the page stays where it
// is, and Back leaves it
export function BudgetLinks({
  all,
  current,
}: {
  all: CheapSeries[] | null;
  current: Budget;
}) {
  return (
    <nav className={styles.budgets} aria-label="Your budget" data-keeps-focus>
      {BUDGETS.map((b) => (
        <Link
          key={b}
          to={cheapSeriesPath(b)}
          aria-current={b === current ? "page" : undefined}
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
  );
}

export function CheapSeriesCard({ series: s }: { series: CheapSeries }) {
  return (
    <NavLink
      to={seriesCanonicalPath(s.name)}
      state={SEE_STORES}
      className={`${styles.card} h-full`}
      viewTransition
    >
      <span className={styles.cover}>
        <SeriesPicture
          name={s.name}
          url={s.coverUrl}
          sizes="(max-width: 520px) 175px, 156px"
        />
        {/* the whole run, where a single book's card says "Vol. 3": the price
            is for all of them */}
        <span className={`card-vol ${styles.vol}`} data-range>
          <small>Vols.</small>1–{s.volumes}
        </span>
      </span>
      <span className={styles.cardTitle}>{s.name}</span>
      {/* at the card's foot, on one line: level with its neighbours' prices,
          whether a name takes one line or two */}
      <span className={`${styles.cardPrice} mt-auto whitespace-nowrap`}>
        {formatUsd(s.totalCents)}
        {s.shippingExtra && (
          <span className={styles.cardPriceKind}>+ shipping</span>
        )}
      </span>
    </NavLink>
  );
}
