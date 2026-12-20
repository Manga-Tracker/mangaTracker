// "See stores", in a series' cost box: its button, and the list it
// opens, so a whole run can be bought from one page. The stores are asked for
// only once it's opened, new copies and used ones apart
import { useEffect, useId, useState } from "react";
import { getCopies, type Copy, type CopyKind } from "../../lib/copies";
import { isDemo } from "../../lib/demo";
import { useSeeStores } from "../../lib/seeStores";
import StoreSwitch from "./StoreSwitch";
import WhereToBuy, { type ToGet } from "./WhereToBuy";
import { pricesStyles as styles } from "./styles";

// one way to buy it: the singles, or an edition's books in their place
export type Way = {
  key: string;
  // on the switch, where there are two: "Singles", "VIZBIG"
  label: string;
  books: ToGet[];
  // an edition's books no catalog lists
  unlisted: string[];
  // which copies it has a total for, the one to start with first
  kinds: CopyKind[];
};

export function useWhereToBuy(
  ways: Way[],
  // the way to start on
  startOn: string,
  // the box's own totals can't be pressed (singles against an edition): the
  // list carries the switches
  ownSwitch: boolean,
) {
  const id = useId();
  const [open, setOpen] = useState(useSeeStores());
  const [pickedWay, setPickedWay] = useState<string | null>(null);
  const way = ways.find((w) => w.key === (pickedWay ?? startOn)) ?? ways[0]!;
  const { books, unlisted, kinds } = way;
  const [picked, setPicked] = useState<CopyKind>("new");
  const kind = kinds.includes(picked) ? picked : (kinds[0] ?? "new");
  // by what was asked, so another kind or another run is its own answer
  const [answers, setAnswers] = useState<
    Record<string, Record<string, Copy> | "failed">
  >({});
  const isbns = books.map((b) => b.isbn13).join(",");
  // the demo's made-up shelf has no stores to send anyone to
  const offered = books.length > 0 && !isDemo();
  const asked = `${kind}:${isbns}`;
  const answer = answers[asked];
  const wanted = open && offered && !answer;
  useEffect(() => {
    if (!wanted) return;
    const keep = (got: Record<string, Copy> | "failed") =>
      setAnswers((all) => ({ ...all, [asked]: got }));
    getCopies(isbns.split(","), kind)
      .then(keep)
      .catch(() => keep("failed"));
  }, [wanted, asked, isbns, kind]);
  if (!offered) return { button: null, list: null, shown: null, show: null };

  const show = (next: CopyKind) => {
    setPicked(next);
    setOpen(true);
  };
  const retry = () =>
    setAnswers((all) =>
      Object.fromEntries(Object.entries(all).filter(([key]) => key !== asked)),
    );
  return {
    // which copies are on show, null while the list is shut
    shown: open ? kind : null,
    show,
    button: (
      <button
        type="button"
        // once it's open the covers are the thing to press, not this
        className={
          open
            ? `${styles.textBtn} min-h-11 px-2 upto-520:w-full`
            : "btn btn-primary"
        }
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {open ? "Hide stores" : "See stores"}
      </button>
    ),
    list: (
      <div id={id} className={styles.whereToBuy} hidden={!open}>
        {ownSwitch && (ways.length > 1 || kinds.length > 1) && (
          <div className={styles.storeSwitches}>
            {ways.length > 1 && (
              <StoreSwitch
                label="Singles or edition"
                choices={ways.map((w) => [w.key, w.label])}
                chosen={way.key}
                onChoose={setPickedWay}
              />
            )}
            {kinds.length > 1 && (
              <StoreSwitch
                label="New or used copies"
                choices={kinds.map((k) => [k, k === "new" ? "New" : "Used"])}
                chosen={kind}
                onChoose={show}
              />
            )}
          </div>
        )}
        {answer === "failed" ? (
          <p role="alert">
            The stores didn't load.{" "}
            <button type="button" className={styles.textBtn} onClick={retry}>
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
