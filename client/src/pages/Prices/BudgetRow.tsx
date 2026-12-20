// The price home's row of series to buy whole: the budgets, and the best
// known of one of them. Gone with nothing to show or when it can't be read
import { useEffect, useState } from "react";
import { NavLink } from "react-router";
import {
  cheapSeriesPath,
  withinBudget,
  type CheapSeries,
} from "../../lib/content/cheapSeries";
import { getCheapSeries } from "../../lib/prices";
import { BudgetLinks, CheapSeriesCard } from "./CheapSeriesParts";
import { pricesStyles as styles } from "./styles";

// the budget whose series it shows: the first with names most people know
const SHOWN = 120;
const COVERS = 8;

export default function BudgetRow() {
  const [all, setAll] = useState<CheapSeries[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    getCheapSeries(controller.signal)
      .then((r) => setAll(r.series))
      .catch((e: Error) => {
        if (e.name !== "AbortError") setAll([]);
      });
    return () => controller.abort();
  }, []);

  const shown = all && withinBudget(all, SHOWN).slice(0, COVERS);
  if (shown?.length === 0) return null;
  return (
    <section aria-labelledby="budget-title" aria-busy={!shown}>
      <div className={styles.linkHeadRow}>
        <h2 id="budget-title" className={styles.sectionTitle}>
          Complete series for your budget
        </h2>
        <NavLink
          to={cheapSeriesPath(SHOWN)}
          className={styles.textBtn}
          viewTransition
        >
          See all →
        </NavLink>
      </div>
      <BudgetLinks all={all} />
      <ul className={styles.row}>
        {shown
          ? shown.map((s) => (
              <li key={s.name}>
                <CheapSeriesCard series={s} />
              </li>
            ))
          : Array.from({ length: COVERS }, (_, i) => (
              <li key={i} className={`skeleton ${styles.cardSkeleton}`} />
            ))}
      </ul>
    </section>
  );
}
