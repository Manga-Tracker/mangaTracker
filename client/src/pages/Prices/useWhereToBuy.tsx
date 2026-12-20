// "Where to buy them", in a series' cost box: its button, and the list it
// opens, so a whole run can be bought from one page. The stores are asked for
// only once it's opened
import { useId, useState } from "react";
import { getCopies, type Copy } from "../../lib/copies";
import { isDemo } from "../../lib/demo";
import WhereToBuy, { type ToGet } from "./WhereToBuy";
import { pricesStyles as styles } from "./styles";

export function useWhereToBuy(books: ToGet[], unlisted: string[]) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [copies, setCopies] = useState<Record<string, Copy> | null>(null);
  const [failed, setFailed] = useState(false);
  // the demo's made-up shelf has no stores to send anyone to
  if (!books.length || isDemo()) return { button: null, list: null };

  const ask = () => {
    setFailed(false);
    getCopies(books.map((b) => b.isbn13))
      .then(setCopies)
      .catch(() => setFailed(true));
  };
  const toggle = () => {
    setOpen(!open);
    if (!open && !copies) ask();
  };
  return {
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
        onClick={toggle}
      >
        {open
          ? "Hide stores"
          : `Where to buy ${books.length > 1 ? "them" : "it"}`}
      </button>
    ),
    list: (
      <div id={id} className={styles.whereToBuy} hidden={!open}>
        {failed ? (
          <p role="alert">
            The stores didn't load.{" "}
            <button type="button" className={styles.textBtn} onClick={ask}>
              Try again
            </button>
          </p>
        ) : copies ? (
          <WhereToBuy books={books} unlisted={unlisted} copies={copies} />
        ) : (
          <div
            className="skeleton h-40"
            aria-busy="true"
            aria-label="Loading"
          />
        )}
      </div>
    ),
  };
}
