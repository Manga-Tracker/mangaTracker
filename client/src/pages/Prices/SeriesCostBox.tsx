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
import clsx from "clsx";
import type { ReactNode } from "react";
import { NavLink } from "react-router";
import { signUpPath } from "../../lib/api";
import type { CopyKind } from "../../lib/copies";
import { formatCents, wholeMoney } from "../../lib/prices";
import { runTotal, toNearestTen, type SeriesCost } from "../../lib/finishCost";
import type { CheaperWords } from "../../lib/finishWays";
import { pricesStyles as styles } from "./styles";
import { useWhereToBuy, type Way } from "./useWhereToBuy";
import type { ToGet } from "./WhereToBuy";

type Total = { cents: number; exact: boolean };
type WayKey = "singles" | "edition";

// a total as it's said: to the cent when exact, else to the nearest $10
const shownCents = ({ cents, exact }: Total) =>
  exact ? cents : toNearestTen(cents);
const money = (total: Total) =>
  total.exact ? formatCents(total.cents) : wholeMoney(shownCents(total));

// new or used, in the labels the store lists give their copies
const Kind = ({ kind }: { kind: "new" | "used" }) => (
  <span className={kind === "new" ? styles.labelNew : styles.labelMarket}>
    {kind}
  </span>
);

// the box's own totals, side by side and alike, each under its label. With
// both, they're the switch for the stores below: pressing one shows those
// copies
function Totals({
  run,
  used,
  shown,
  onShow,
}: {
  run: Total | null;
  used: Total | null;
  // the copies on show below; null while they're shut
  shown: CopyKind | null;
  onShow: ((kind: CopyKind) => void) | null;
}) {
  const amount = (total: Total) => (
    <span className={styles.costAmount}>
      {!total.exact && <small>about </small>}
      {money(total)}
    </span>
  );
  if (run && used && onShow)
    return (
      <div
        className={styles.costSwitch}
        role="group"
        aria-label="New or used copies"
      >
        <button
          type="button"
          aria-pressed={shown === "new"}
          onClick={() => onShow("new")}
        >
          <Kind kind="new" /> {amount(run)}
        </button>
        <button
          type="button"
          aria-pressed={shown === "used"}
          onClick={() => onShow("used")}
        >
          <Kind kind="used" /> {amount(used)}
        </button>
      </div>
    );
  return (
    <div className={styles.costTotals}>
      {run && (
        <p>
          <Kind kind="new" /> {amount(run)}
        </p>
      )}
      {used && (
        <p>
          <Kind kind="used" /> {amount(used)}
        </p>
      )}
    </div>
  );
}

// one price: "about $460 new", "$1,059.43 used" once every volume is
// priced. The same line alone or in the split. Nothing at all when nothing's
// on sale in that condition
function Price({ total, kind }: { total: Total | null; kind: "new" | "used" }) {
  if (!total) return null;
  return (
    <span className={styles.vsLine}>
      {!total.exact && <small>about </small>}
      <strong>{money(total)}</strong> <Kind kind={kind} />
    </span>
  );
}

// singles against the edition in one frame, split down the middle by a
// slanted "vs", side by side on a phone too: no blank lines. What the
// edition saves is stamped in the line its used price would take, or on
// its corner when it has one
function Versus({
  cheaper,
  guessed,
  singles,
  edition,
  shown,
  onShow,
}: {
  cheaper: CheaperWords;
  // the singles' new total is mostly estimates: no saving is claimed on it
  guessed: boolean;
  singles: { new: Total | null; used: Total | null };
  edition: { new: Total | null; used: Total | null };
  // whose stores are open under the box; null while they're shut
  shown: string | null;
  // null when there's nothing to open: the halves are only read
  onShow: ((way: WayKey) => void) | null;
}) {
  const saves = savesText(cheaper, singles, edition, guessed);
  const half = (way: WayKey, className: string, body: ReactNode) =>
    onShow ? (
      <button
        type="button"
        className={className}
        aria-pressed={shown === way}
        onClick={() => onShow(way)}
      >
        {body}
      </button>
    ) : (
      <div className={className}>{body}</div>
    );
  return (
    <div className={styles.vs} role="group" aria-label="Singles or edition">
      {half(
        "singles",
        styles.vsHalf,
        <>
          <span className={styles.vsName}>Singles</span>
          <Price total={singles.new} kind="new" />
          <Price total={singles.used} kind="used" />
        </>,
      )}
      <div
        className={clsx(
          styles.vsSlash,
          shown === "singles" && styles.vsSinglesOn,
          shown === "edition" && styles.vsEditionOn,
        )}
        aria-hidden
      >
        <span className={styles.vsWord}>vs</span>
      </div>
      {half(
        "edition",
        styles.vsHalfWon,
        <>
          <span className={styles.vsName}>
            {/* "1–12" stays on one line (a word joiner each side) */}
            {cheaper.books.replace(/–/g, "\u2060–\u2060")}
          </span>
          {cheaper.plus && (
            <span className={styles.vsUnder}>{cheaper.plus}</span>
          )}
          <Price total={edition.new} kind="new" />
          {edition.used ? (
            <Price total={edition.used} kind="used" />
          ) : (
            saves && (
              <span className={styles.vsStampLine}>
                <span className={styles.saveStamp}>{saves}</span>
              </span>
            )
          )}
          {edition.used && saves && (
            <span className={`${styles.saveStamp} ${styles.saveCorner}`}>
              {saves}
            </span>
          )}
        </>,
      )}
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
  guessed: boolean,
) {
  const by = (a: Total | null, b: Total | null) =>
    a && b ? shownCents(a) - shownCents(b) : 0;
  const onNew =
    cheaper.clearlyNew && !guessed ? by(singles.new, edition.new) : 0;
  if (onNew > 0) return `Saves ${wholeMoney(onNew)} new`;
  // new for less than the singles used: no one condition to name
  const onEither = cheaper.newUnderUsed ? by(singles.used, edition.new) : 0;
  if (onEither > 0) return `Saves ${wholeMoney(onEither)}`;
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
  books,
  unlisted = [],
  edition,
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
  // the volumes (an edition's books) the total counts, to buy from here
  books: ToGet[];
  // and an edition's books no catalog lists, which can't be bought from here
  unlisted?: string[];
  // the cheaper edition's books to buy (and the singles it still takes).
  // `first`: the stores open on them, when too few singles have a price
  edition?: {
    books: ToGet[];
    unlisted: string[];
    first: boolean;
  };
  // the add form with this series in it
  addPath: string;
}) {
  const run = newTotal !== undefined ? newTotal : runTotal(cost);
  const usedRun: Total | null = used && {
    cents: used.estimateCents,
    exact: used.complete,
  };
  // used only when it saves something, on the totals as shown: a few sellers
  // asking a lot can put a run's used total far over its new one, and two
  // estimates can round to the same "about $90"
  const usedSaves =
    usedRun && run && shownCents(usedRun) >= shownCents(run) ? null : usedRun;
  const kinds: CopyKind[] = [];
  if (run) kinds.push("new");
  if (usedSaves) kinds.push("used");
  const ways: Way[] = [{ key: "singles", books, unlisted, kinds }];
  // the edition beside them, its books to buy just as the singles are
  if (cheaper && edition?.books.length) {
    const { newCents, usedCents } = cheaper;
    const its: CopyKind[] = [];
    if (newCents != null) its.push("new");
    if (usedCents != null && (newCents == null || usedCents < newCents))
      its.push("used");
    ways.push({ key: "edition", ...edition, kinds: its });
  }
  const stores = useWhereToBuy(
    ways,
    edition?.first ? "edition" : "singles",
    Boolean(cheaper),
  );
  if (!run && !usedRun) return null;
  const editionNew: Total | null =
    cheaper?.newCents != null
      ? { cents: cheaper.newCents, exact: cheaper.newExact }
      : null;
  const editionUsed: Total | null =
    cheaper?.usedCents != null
      ? { cents: cheaper.usedCents, exact: cheaper.usedExact }
      : null;
  return (
    <aside
      className={styles.costBox}
      aria-labelledby="series-cost-title"
      data-tour="series-cost"
    >
      {/* singles against an edition take more room than plain totals */}
      <div
        className={
          cheaper ? `${styles.costText} ${styles.costTextVs}` : styles.costText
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
            guessed={Boolean(edition?.first)}
            shown={stores.way}
            onShow={ways.length > 1 ? stores.showWay : null}
            singles={{ new: run, used: usedRun }}
            edition={{ new: editionNew, used: editionUsed }}
          />
        ) : (
          <Totals
            run={run}
            used={usedSaves}
            shown={stores.shown}
            onShow={stores.show}
          />
        )}
        {also && <p className="mt-1 text-ink-soft">{also}</p>}
      </div>
      <div className={stores.way ? styles.costActionsOpen : styles.costActions}>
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
