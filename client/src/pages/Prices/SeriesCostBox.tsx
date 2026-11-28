// What a series costs, new and used, at the prices already stored: for
// someone deciding, collecting all of it ("Collect all 37"); for someone
// with it on their shelf, what's left ("Finish your series"). "About $1,060
// new", "About $830 used", each exact once every volume has a price. When
// an edition's books are clearly cheaper than singles (lib/finishWays.ts),
// the two side by side, each named: "Singles", then "VIZBIG 7–12 + vol. 37"
// (which opens that edition), what it comes to, a stamp with what it saves,
// and how many volumes each of its books holds. Never asks for a price
// (lib/finishCost.ts)
import { NavLink, useLocation } from "react-router";
import { formatCents, wholeMoney } from "../../lib/prices";
import { runTotal, type SeriesCost } from "../../lib/finishCost";
import { pricesStyles as styles } from "./styles";

// a total as it's said: to the cent when exact, else to the nearest $10
const shownCents = (cents: number, exact: boolean) =>
  exact ? cents : Math.round(cents / 1000) * 1000;

// "$1,059.43 new" when exact, else "About $1,060 new" (to the nearest $10)
function Total({
  cents,
  exact,
  kind,
}: {
  cents: number;
  exact: boolean;
  kind: string;
}) {
  return (
    <p className={styles.costTotal}>
      {exact ? "" : "About "}
      <strong>
        {exact
          ? formatCents(cents)
          : wholeMoney(Math.round(cents / 1000) * 1000)}
      </strong>{" "}
      {kind}
    </p>
  );
}

export default function SeriesCostBox({
  cost,
  used,
  isSignedIn,
  comingSoon,
  title,
  left,
  also = null,
  newTotal,
  cheaper = null,
  onCheaper,
}: {
  // what all of it comes to new; null with someone's own total in newTotal
  cost: SeriesCost | null;
  // what all of it comes to used (lib/finishCost.ts usedCopies); null when
  // no volume has a used copy on sale
  used: { estimateCents: number; complete: boolean } | null;
  isSignedIn: boolean | null;
  // volumes listed but not out yet: "all 9 out now" beside a title saying 12
  comingSoon: boolean;
  // an edition's own page: "Collect all 12 VIZBIG books", and what the
  // singles come to under it ("Singles: about $880 for all 37")
  title?: string;
  // their volumes still to get: "19 volumes to go" beside the title
  left?: number;
  also?: string | null;
  // what's left of theirs to get, new ("Finish your series"), in place of
  // the whole series' total
  newTotal?: { cents: number; exact: boolean } | null;
  // an edition's books, clearly cheaper than singles: "Definitive 7–9"
  cheaper?: { books: string; cents: number; perBook: string | null } | null;
  onCheaper?: () => void;
}) {
  const run = newTotal !== undefined ? newTotal : runTotal(cost);
  if (!run && !used) return null;
  // what the edition saves, from the totals as they're shown, so the sum on
  // the screen adds up
  const saves =
    cheaper && run
      ? shownCents(run.cents, run.exact) - shownCents(cheaper.cents, false)
      : 0;
  return (
    <aside
      className={styles.costBox}
      aria-labelledby="series-cost-title"
      data-tour="series-cost"
    >
      <div className={styles.costText}>
        <div className={styles.costHead}>
          <h2 id="series-cost-title" className={styles.costLabel}>
            {title ?? (
              <>
                Collect all {cost?.volumes}
                {comingSoon && " out now"}
              </>
            )}
          </h2>
          {left != null && (
            <span
              className={styles.costLeft}
              aria-label={`${left} ${left === 1 ? "volume" : "volumes"} to go`}
            >
              {left} to go
            </span>
          )}
        </div>
        {cheaper ? (
          // two ways to buy, a row each: its name, and what it comes to, so
          // a total is never read as another's
          <>
            {run && (
              <div className={styles.costRow}>
                <span className={styles.costWay}>Singles</span>
                <Total cents={run.cents} exact={run.exact} kind="new" />
              </div>
            )}
            {used && (
              <div className={styles.costRow}>
                <span className={styles.costWay}>Singles, used</span>
                <Total
                  cents={used.estimateCents}
                  exact={used.complete}
                  kind="used"
                />
              </div>
            )}
            <div className={`${styles.costRow} ${styles.costRowRuled}`}>
              <button
                type="button"
                className={`${styles.costWay} ${styles.costWayLink}`}
                onClick={onCheaper}
              >
                {cheaper.books}
              </button>
              <Total cents={cheaper.cents} exact={false} kind="new" />
            </div>
            <div className={`${styles.costRow} items-center`}>
              <span className={styles.costNote}>{cheaper.perBook}</span>
              {saves > 0 && (
                <span className={styles.saveStamp}>
                  Saves {wholeMoney(saves)}
                </span>
              )}
            </div>
          </>
        ) : (
          <>
            {run && <Total cents={run.cents} exact={run.exact} kind="new" />}
            {used && (
              <Total
                cents={used.estimateCents}
                exact={used.complete}
                kind="used"
              />
            )}
          </>
        )}
        {also && <p className="mt-1 text-ink-soft">{also}</p>}
      </div>
      {isSignedIn === false && <TrackButton />}
    </aside>
  );
}

// signing up brings them back to this series, not to an empty shelf
function TrackButton() {
  const { pathname } = useLocation();
  return (
    <NavLink
      to={`/signup?${new URLSearchParams({ next: pathname })}`}
      className="btn btn-primary"
      viewTransition
    >
      Track what you own
    </NavLink>
  );
}
