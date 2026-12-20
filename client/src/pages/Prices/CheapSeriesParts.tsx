// What the budget pages ("Complete manga series under $60") and their row on
// the price home share: the budgets to press, and a series with its total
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

// `current`: the budget whose page this is; none on the price home
export function BudgetLinks({
  all,
  current,
}: {
  all: CheapSeries[] | null;
  current?: Budget;
}) {
  // on a budget's page, as the other lists' filters: the page stays where it
  // is, and Back leaves it
  const stay = current !== undefined;
  return (
    <nav className={styles.budgets} aria-label="Your budget" data-keeps-focus>
      {BUDGETS.map((b) => (
        <Link
          key={b}
          to={cheapSeriesPath(b)}
          aria-current={b === current ? "page" : undefined}
          replace={stay}
          preventScrollReset={stay}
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
    </NavLink>
  );
}
