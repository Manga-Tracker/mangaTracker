// "Where to buy them", in a series' cost box: its button, and the list it
// opens, so a whole run can be bought from one page. The stores are asked for
// only once it's opened
import { useId, useState } from "react";
import { getCopies, type Copy } from "../../lib/copies";
import WhereToBuy, { type ToGet } from "./WhereToBuy";
import { pricesStyles as styles } from "./styles";

export function useWhereToBuy(books: ToGet[]) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [copies, setCopies] = useState<Record<string, Copy> | null>(null);
  const [failed, setFailed] = useState(false);
  if (!books.length) return { button: null, list: null };

  const toggle = () => {
    setOpen(!open);
    if (open || copies) return;
    setFailed(false);
    getCopies(books.map((b) => b.isbn13))
      .then(setCopies)
      .catch(() => setFailed(true));
  };
  return {
    button: (
      <button
        type="button"
        className="btn btn-primary"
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
            The stores didn't load. Each volume's own page has them too.
          </p>
        ) : copies ? (
          <WhereToBuy books={books} copies={copies} />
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
