// "See stores", in a series' cost box: its button, and the list it
// opens, so a whole run can be bought from one page. The stores are asked for
// only once it's opened, new copies and used ones apart
import { useId } from "react";
import { useSeeStores } from "../../lib/seeStores";
import StoreSwitch from "./StoreSwitch";
import type { Way, WayKey } from "./costBoxRules";
import type { Checked } from "./seriesPageRules";
import { useStores } from "./useStores";
import WhereToBuy from "./WhereToBuy";
import { pricesStyles as styles } from "./styles";

export function useWhereToBuy(
  ways: Way[],
  // the way to start on
  startOn: WayKey,
  // new or used isn't picked by the box's own totals (they pick singles or
  // the edition): the list carries that switch
  ownSwitch: boolean,
  onChecked?: (found: Checked) => void,
) {
  const id = useId();
  const stores = useStores(ways, startOn, useSeeStores(), onChecked);
  const { open, way, kind, asked, answer } = stores;
  const { books, unlisted, kinds } = way;
  if (!stores.offered)
    return {
      button: null,
      list: null,
      shown: null,
      show: null,
      way: null,
      showWay: null,
    };

  return {
    // which copies are on show, null while the list is shut
    shown: open ? kind : null,
    show: stores.showKind,
    // and whose: the singles' or the edition's
    way: open ? way.key : null,
    showWay: stores.showWay,
    button: (
      <button
        type="button"
        // once it's open the covers are the thing to press, not this
        className={open ? `${styles.textBtn} min-h-11 px-2` : "btn btn-primary"}
        aria-expanded={open}
        aria-controls={id}
        onClick={stores.toggle}
      >
        {open ? "Hide stores" : "See stores"}
      </button>
    ),
    list: (
      <div id={id} className={styles.whereToBuy} hidden={!open}>
        {ownSwitch && kinds.length > 1 && (
          <StoreSwitch
            label="New or used copies"
            choices={kinds.map((k) => [k, k === "new" ? "New" : "Used"])}
            chosen={kind}
            onChoose={stores.showKind}
          />
        )}
        {answer === "failed" ? (
          <p role="alert">
            The stores didn't load.{" "}
            <button
              type="button"
              className={styles.textBtn}
              onClick={stores.retry}
            >
              Try again
            </button>
          </p>
        ) : answer ? (
          <WhereToBuy
            key={asked}
            books={books}
            unlisted={unlisted}
            copies={answer}
            kind={kind}
            checking={stores.checking}
            onTap={stores.onTap}
          />
        ) : (
          <div
            className="skeleton h-64"
            aria-busy="true"
            aria-label="Loading"
          />
        )}
      </div>
    ),
  };
}
