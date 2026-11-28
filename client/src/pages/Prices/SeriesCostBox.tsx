// What a series costs, new and used, at the prices already stored: for
// someone deciding, collecting all of it ("Collect all 37"); for someone
// with it on their shelf, what's left ("Finish your series", with how many
// volumes to go on a sticker after it). "About $1,060 new",
// "About $830 used", each exact once every volume has a price. When an
// edition's books are clearly cheaper than singles (lib/finishWays.ts), the
// two as little comic panels, "vs" between: each says new, then used, never
// mixed, so every number is compared with its like; the edition's is inked
// in, with what it saves stamped on its corner. Never asks for a
// price (lib/finishCost.ts)
import { NavLink, useLocation } from "react-router";
import { formatCents, wholeMoney } from "../../lib/prices";
import { runTotal, toNearestTen, type SeriesCost } from "../../lib/finishCost";
import type { CheaperWords } from "../../lib/finishWays";
import { pricesStyles as styles } from "./styles";

type Total = { cents: number; exact: boolean };

// a total as it's said: to the cent when exact, else to the nearest $10
const shownCents = ({ cents, exact }: Total) =>
  exact ? cents : toNearestTen(cents);
const money = (total: Total) =>
  total.exact ? formatCents(total.cents) : wholeMoney(shownCents(total));

// "$1,059.43 new" when exact, else "About $1,060 new" (to the nearest $10)
function TotalLine({ total, kind }: { total: Total; kind: string }) {
  return (
    <p className={styles.costTotal}>
      {total.exact ? "" : "About "}
      <strong>{money(total)}</strong> {kind}
    </p>
  );
}

// one line of a panel: "about $460 new"; blank where nothing's on sale in
// that condition, so the two panels still read across
function Line({ total, kind }: { total: Total | null; kind: "new" | "used" }) {
  if (!total)
    return (
      <p className={styles.vsLine} aria-hidden>
        &nbsp;
      </p>
    );
  return (
    <p className={styles.vsLine}>
      {!total.exact && <small>about </small>}
      <strong>{money(total)}</strong>{" "}
      {/* "used": dark on a yellow marker (as the Resold stamp), readable
          in both themes, where yellow lettering on light paper wasn't */}
      <span
        className={
          kind === "new"
            ? "text-award-new"
            : "rounded-[2px] bg-award-market px-1 text-stamp-ink"
        }
      >
        {kind}
      </span>
    </p>
  );
}

// a way to buy as a little comic panel: its name, new, used. The one that
// wins is inked in, with what it saves stamped on its corner
function Panel({
  name,
  under,
  onClick,
  newTotal,
  used,
  showUsed,
  saves,
}: {
  name: string;
  under?: string | null;
  onClick?: () => void;
  newTotal: Total | null;
  used: Total | null;
  // a used line on either panel: neither has one, no line at all
  showUsed: boolean;
  saves: string | null;
}) {
  return (
    <div className={saves ? styles.vsPanelWon : styles.vsPanel}>
      {onClick ? (
        <button type="button" className={styles.vsNameLink} onClick={onClick}>
          {name}
        </button>
      ) : (
        <p className={styles.vsName}>{name}</p>
      )}
      <p className={styles.vsUnder}>{under ?? "\u00A0"}</p>
      <Line total={newTotal} kind="new" />
      {showUsed && <Line total={used} kind="used" />}
      {saves && <span className={styles.saveStamp}>{saves}</span>}
    </div>
  );
}

// what the edition saves, on the totals as shown so the sum on the screen
// adds up: new when it clearly wins new, else used. Null when it doesn't
function savesText(
  cheaper: CheaperWords,
  singles: { new: Total | null; used: Total | null },
  edition: { new: Total | null; used: Total | null },
) {
  const by = (a: Total | null, b: Total | null) =>
    a && b ? shownCents(a) - shownCents(b) : 0;
  const onNew = cheaper.clearlyNew ? by(singles.new, edition.new) : 0;
  if (onNew > 0) return `Saves ${wholeMoney(onNew)}`;
  const onUsed = cheaper.clearlyUsed ? by(singles.used, edition.used) : 0;
  return onUsed > 0 ? `Saves ${wholeMoney(onUsed)} used` : null;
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
  // their volumes still to get: "19 to go" on a sticker after the title
  left?: number;
  also?: string | null;
  // what's left of theirs to get, new ("Finish your series"), in place of
  // the whole series' total
  newTotal?: Total | null;
  // an edition's books, clearly cheaper than singles in some condition
  cheaper?: CheaperWords | null;
  // opens that edition (the Editions tab)
  onCheaper?: () => void;
}) {
  const run = newTotal !== undefined ? newTotal : runTotal(cost);
  const usedRun: Total | null = used && {
    cents: used.estimateCents,
    exact: used.complete,
  };
  if (!run && !usedRun) return null;
  const editionNew: Total | null =
    cheaper?.newCents != null
      ? { cents: cheaper.newCents, exact: false }
      : null;
  const editionUsed: Total | null =
    cheaper?.usedCents != null
      ? { cents: cheaper.usedCents, exact: false }
      : null;
  return (
    <aside
      className={styles.costBox}
      aria-labelledby="series-cost-title"
      data-tour="series-cost"
    >
      {/* singles against an edition: centred in the box on a big screen */}
      <div
        className={
          cheaper
            ? `${styles.costText} ${styles.costTextCentred}`
            : styles.costText
        }
      >
        {/* the title, and right after it how many volumes are left, on a
            little sticker: one phrase, "Finish your series · 19 to go" */}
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
            <span className={styles.costLeft}>
              <span aria-hidden>{left} to go</span>
              <span className="sr-only">
                {left} {left === 1 ? "volume" : "volumes"} to go
              </span>
            </span>
          )}
        </div>
        {cheaper ? (
          // singles against the edition: two little panels, "vs" between
          <>
            <div className={styles.vs}>
              <Panel
                name="Singles"
                newTotal={run}
                used={usedRun}
                showUsed={Boolean(usedRun || editionUsed)}
                saves={null}
              />
              <span className={styles.vsWord} aria-hidden>
                vs
              </span>
              <Panel
                name={cheaper.books}
                under={cheaper.plus}
                onClick={onCheaper}
                newTotal={editionNew}
                used={editionUsed}
                showUsed={Boolean(usedRun || editionUsed)}
                saves={savesText(
                  cheaper,
                  { new: run, used: usedRun },
                  { new: editionNew, used: editionUsed },
                )}
              />
            </div>
          </>
        ) : (
          <>
            {run && <TotalLine total={run} kind="new" />}
            {usedRun && <TotalLine total={usedRun} kind="used" />}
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
