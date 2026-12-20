// What a series costs, new and used, at the prices already stored: for
// someone deciding, collecting all of it ("Collect all 37"); for someone
// with it on their shelf, what's left ("Finish your series", with how many
// volumes to go on a sticker after it). "About $1,060 new",
// "About $830 used", each exact once every volume has a price. When an
// edition's books are clearly cheaper than singles (lib/finishWays.ts), the
// two side by side in one frame, a slanted "vs" between: each says new,
// then used, never mixed, so every number is compared with its like; what
// the edition saves is stamped on its side. Never asks for a price
// (lib/finishCost.ts)
import { NavLink } from "react-router";
import { signUpPath } from "../../lib/api";
import { formatCents, wholeMoney } from "../../lib/prices";
import { runTotal, toNearestTen, type SeriesCost } from "../../lib/finishCost";
import type { CheaperWords } from "../../lib/finishWays";
import { pricesStyles as styles } from "./styles";
import { useWhereToBuy } from "./useWhereToBuy";
import type { ToGet } from "./WhereToBuy";

type Total = { cents: number; exact: boolean };

// a total as it's said: to the cent when exact, else to the nearest $10
const shownCents = ({ cents, exact }: Total) =>
  exact ? cents : toNearestTen(cents);
const money = (total: Total) =>
  total.exact ? formatCents(total.cents) : wholeMoney(shownCents(total));

// one price: "about $460 new", "$1,059.43 used" once every volume is
// priced. The same line alone or in the split. Nothing at all when nothing's
// on sale in that condition
function Price({ total, kind }: { total: Total | null; kind: "new" | "used" }) {
  if (!total) return null;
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

// singles against the edition in one frame, split down the middle by a
// slanted "vs", side by side on a phone too: no blank lines. What the
// edition saves is stamped in the line its used price would take, or on
// its corner when it has one
function Versus({
  cheaper,
  onCheaper,
  singles,
  edition,
}: {
  cheaper: CheaperWords;
  onCheaper?: () => void;
  singles: { new: Total | null; used: Total | null };
  edition: { new: Total | null; used: Total | null };
}) {
  const saves = savesText(cheaper, singles, edition);
  return (
    <div className={styles.vs}>
      <div className={styles.vsHalf}>
        <p className={styles.vsName}>Singles</p>
        <Price total={singles.new} kind="new" />
        <Price total={singles.used} kind="used" />
      </div>
      <div className={styles.vsSlash} aria-hidden>
        <span className={styles.vsWord}>vs</span>
      </div>
      <div className={styles.vsHalfWon}>
        <button type="button" className={styles.vsNameLink} onClick={onCheaper}>
          {cheaper.books}
        </button>
        {cheaper.plus && <p className={styles.vsUnder}>{cheaper.plus}</p>}
        <Price total={edition.new} kind="new" />
        {edition.used ? (
          <Price total={edition.used} kind="used" />
        ) : (
          saves && (
            <p className={styles.vsStampLine}>
              <span className={styles.saveStamp}>{saves}</span>
            </p>
          )
        )}
        {edition.used && saves && (
          <span className={`${styles.saveStamp} ${styles.saveCorner}`}>
            {saves}
          </span>
        )}
      </div>
    </div>
  );
}

// what the edition saves, on the totals as shown so the sum on the screen
// adds up: new when it clearly wins new, else used, saying which ("Saves
// $366 new"). Null when it doesn't
function savesText(
  cheaper: CheaperWords,
  singles: { new: Total | null; used: Total | null },
  edition: { new: Total | null; used: Total | null },
) {
  const by = (a: Total | null, b: Total | null) =>
    a && b ? shownCents(a) - shownCents(b) : 0;
  const onNew = cheaper.clearlyNew ? by(singles.new, edition.new) : 0;
  if (onNew > 0) return `Saves ${wholeMoney(onNew)} new`;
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
  books,
  addPath,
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
  // the volumes (an edition's books) the total counts, to buy from here
  books: ToGet[];
  // the add form with this series in it
  addPath: string;
}) {
  const stores = useWhereToBuy(books);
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
          <Versus
            cheaper={cheaper}
            onCheaper={onCheaper}
            singles={{ new: run, used: usedRun }}
            edition={{ new: editionNew, used: editionUsed }}
          />
        ) : (
          <>
            <Price total={run} kind="new" />
            <Price total={usedRun} kind="used" />
          </>
        )}
        {also && <p className="mt-1 text-ink-soft">{also}</p>}
      </div>
      <div className={styles.costActions}>
        {stores.button}
        {/* signing up opens the add form with this series in it, its volumes
            ready to tick: not back here with nothing on their shelf */}
        {isSignedIn === false && (
          <NavLink
            to={signUpPath(addPath)}
            className="btn btn-secondary"
            rel="nofollow"
            viewTransition
          >
            Track what you own
          </NavLink>
        )}
      </div>
      {stores.list}
    </aside>
  );
}
