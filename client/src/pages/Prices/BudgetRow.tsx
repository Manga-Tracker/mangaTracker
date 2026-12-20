// The price home's row of series to buy whole. Press a budget and the covers
// change in place; "See all" opens that budget's page. Gone with nothing to
// show or when it can't be read
import { useEffect, useRef, useState } from "react";
import { NavLink } from "react-router";
import {
  BUDGETS,
  cheapSeriesPath,
  withinBudget,
  type Budget,
  type CheapSeries,
} from "../../lib/content/cheapSeries";
import { getCheapSeries } from "../../lib/cheapSeries";
import { CheapSeriesCard } from "./CheapSeriesParts";
import { pricesStyles as styles } from "./styles";

// the budget it opens on: the first with names most people know
const FIRST: Budget = 120;
const COVERS = 8;

export default function BudgetRow() {
  const [all, setAll] = useState<CheapSeries[] | null>(null);
  const [budget, setBudget] = useState<Budget>(FIRST);
  const row = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    getCheapSeries(controller.signal)
      .then((r) => setAll(r.series))
      .catch((e: Error) => {
        if (e.name !== "AbortError") setAll([]);
      });
    return () => controller.abort();
  }, []);

  // only budgets with something in them are offered
  const budgets = BUDGETS.filter((b) => !all || withinBudget(all, b).length);
  if (!budgets.length) return null;
  const picked = budgets.includes(budget) ? budget : budgets[0]!;
  const within = all && withinBudget(all, picked);

  return (
    <section aria-labelledby="budget-title" aria-busy={!all}>
      <div className={styles.linkHeadRow}>
        <h2 id="budget-title" className={styles.sectionTitle}>
          Buy a whole series
        </h2>
        <NavLink
          to={cheapSeriesPath(picked)}
          className={styles.textBtn}
          viewTransition
        >
          See all{within ? ` ${within.length}` : ""} →
        </NavLink>
      </div>
      <div className={styles.segmented} role="group" aria-label="Your budget">
        {budgets.map((b) => (
          <button
            key={b}
            type="button"
            aria-pressed={b === picked}
            onClick={() => {
              setBudget(b);
              // the new covers from the first one
              row.current?.scrollTo?.({ left: 0 });
            }}
          >
            Under ${b}
          </button>
        ))}
      </div>
      <ul className={styles.row} ref={row}>
        {within
          ? within.slice(0, COVERS).map((s) => (
              <li key={s.name}>
                <CheapSeriesCard series={s} />
              </li>
            ))
          : Array.from({ length: COVERS }, (_, i) => (
              // with room for the name and price, so the deals below stay put
              <li key={i} className="pb-[4.6rem]">
                <div className={`skeleton ${styles.cardSkeleton}`} />
              </li>
            ))}
      </ul>
    </section>
  );
}
