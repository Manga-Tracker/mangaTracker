// Each volume of a run with the store its price is at, a link straight there:
// what "Where to buy them" opens in a series' cost box (useWhereToBuy.tsx)
import { useState } from "react";
import { NavLink } from "react-router";
import AffiliateNote from "../../components/affiliateNote/AffiliateNote";
import type { Copy } from "../../lib/copies";
import { formatCents, volumePath } from "../../lib/prices";
import { withShipping } from "../../lib/shipping";
import { noteStoreClick } from "../../lib/support";
import { volumesStyles } from "../Home/volumesStyles";
import { linkRel } from "./offerLabels";
import { pricesStyles as styles } from "./styles";

// a volume, or an edition's book: "Vol. 3", "Book 1"
export type ToGet = { isbn13: string; label: string; title: string };

// a long run starts folded
const FIRST_SHOWN = 12;

export default function WhereToBuy({
  books,
  copies,
}: {
  books: ToGet[];
  copies: Record<string, Copy>;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? books : books.slice(0, FIRST_SHOWN);
  const linked = books.flatMap((b) => copies[b.isbn13] ?? []);
  return (
    <>
      <ul className={volumesStyles.finishList}>
        {shown.map((book) => (
          <li key={book.isbn13} className={volumesStyles.finishRow}>
            <span className={volumesStyles.finishVol}>{book.label}</span>
            <Where book={book} copy={copies[book.isbn13]} />
          </li>
        ))}
      </ul>
      {shown.length < books.length && (
        <button
          type="button"
          className={styles.textBtn}
          onClick={() => setAll(true)}
        >
          Show all {books.length}
        </button>
      )}
      <p className={styles.costNote}>
        {linked.some((c) => c.shippingCents === undefined) &&
          "Shipping may be extra. "}
        Prices can change at the store.
      </p>
      {linked.some((c) => c.url && c.affiliate) && (
        <AffiliateNote
          amazon={linked.some((c) => c.affiliate && /^amazon/i.test(c.store))}
          className="mt-2 max-w-[62ch] text-[0.78rem] leading-normal text-muted italic"
        />
      )}
    </>
  );
}

// its price and store, straight to that copy; its own page when nothing is
// priced, or there's no way to link that store
function Where({ book, copy }: { book: ToGet; copy: Copy | undefined }) {
  const words = copy && (
    <>
      <span className={volumesStyles.finishPrice}>
        {formatCents(copy.cents)}
      </span>{" "}
      at {copy.store}
      {withShipping(copy)}
      {!copy.inStock && ", out of stock"}
    </>
  );
  if (!copy?.url)
    return (
      <NavLink
        to={volumePath(book.isbn13, book.title)}
        className={volumesStyles.finishLink}
        aria-label={copy ? undefined : `Check the price of ${book.label}`}
        viewTransition
      >
        {words ?? "check price"}
      </NavLink>
    );
  return (
    <a
      href={copy.url}
      target="_blank"
      rel={linkRel(copy)}
      className={volumesStyles.finishLink}
      onClick={noteStoreClick}
      onAuxClick={noteStoreClick}
      aria-label={`${book.label}: ${formatCents(copy.cents)} at ${copy.store}${withShipping(copy)}${copy.inStock ? "" : ", out of stock"}. Opens the store in a new tab`}
    >
      {words}
    </a>
  );
}
