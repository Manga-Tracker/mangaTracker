// A run to buy, store by store: what "See stores" opens in a series'
// cost box (useWhereToBuy.tsx). Each store with how many of the volumes are
// cheapest there and what they come to, so it's plain how many orders it
// takes; under it their covers, each a link straight to that copy. The store
// with the most comes first
import clsx from "clsx";
import { useState, type CSSProperties, type ReactNode } from "react";
import { NavLink } from "react-router";
import AffiliateNote from "../../components/affiliateNote/AffiliateNote";
import Cover from "../../components/cover/Cover";
import type { Copy, CopyKind } from "../../lib/copies";
import { formatCents, volumePath } from "../../lib/prices";
import { isEbayStore } from "../../lib/shipping";
import { noteStoreClick } from "../../lib/support";
import { volumesStyles } from "../Home/volumesStyles";
import { linkRel } from "./offerLabels";
import { pricesStyles as styles } from "./styles";
import { CoverFallback } from "./VolumeCard";

// a book to get: a volume, or an edition's book
export type ToGet = {
  isbn13: string;
  // "Vol. 3", "Book 1"; one holding two volumes, "Vols. 1 & 2"
  label: string;
  // on its cover's corner: "3", "1 & 2"
  corner: string;
  title: string;
  coverUrl: string | null;
};

// a store with a long run starts with this many covers
const FIRST_SHOWN = 12;

type Priced = { book: ToGet; copy?: Copy };
const sumOf = (group: Priced[]) =>
  group.reduce((cents, { copy }) => cents + (copy?.cents ?? 0), 0);

export default function WhereToBuy({
  books,
  unlisted,
  copies,
  kind,
}: {
  books: ToGet[];
  // an edition's books no catalog lists: said, so none goes missing unseen
  unlisted: string[];
  copies: Record<string, Copy>;
  kind: CopyKind;
}) {
  const stores = new Map<string, Priced[]>();
  const unpriced: Priced[] = [];
  for (const book of books) {
    const copy = copies[book.isbn13];
    if (!copy) unpriced.push({ book });
    else
      stores.set(copy.store, [
        ...(stores.get(copy.store) ?? []),
        { book, copy },
      ]);
  }
  const groups = [...stores].sort(
    ([, a], [, b]) => b.length - a.length || sumOf(b) - sumOf(a),
  );
  const paid = Object.values(copies).filter((c) => c.url && c.affiliate);
  return (
    <>
      {groups.length > 0 && (
        <p className={styles.whereHint}>
          Each cover opens its store.
          {/* one "eBay" can be a seller a volume, each posting their own */}
          {kind === "used" && " Used copies can come from different sellers."}
        </p>
      )}
      <div className={styles.stores}>
        {groups.map(([store, group]) => (
          <Store
            key={store}
            name={store}
            group={group}
            sum={
              <>
                <b>{formatCents(sumOf(group))}</b>{" "}
                {/* eBay's is in its prices (lib/shipping.ts) */}
                <span className="whitespace-nowrap">
                  {isEbayStore(store) ? "shipping included" : "+ shipping"}
                </span>
              </>
            }
          />
        ))}
        {unpriced.length > 0 && (
          <Store
            name={kind === "used" ? "No used copy" : "No price yet"}
            group={unpriced}
          />
        )}
      </div>
      {unlisted.length > 0 && (
        <p className={styles.whereHint}>
          {unlisted.join(", ")} {unlisted.length === 1 ? "isn't" : "aren't"}{" "}
          listed anywhere we check.
        </p>
      )}
      {paid.length > 0 && (
        <AffiliateNote
          amazon={paid.some((c) => /^amazon/i.test(c.store))}
          className="text-[0.78rem] leading-normal text-muted italic"
        />
      )}
    </>
  );
}

function Store({
  name,
  sum,
  group,
}: {
  name: string;
  sum?: ReactNode;
  group: Priced[];
}) {
  const [all, setAll] = useState(false);
  const shown = all ? group : group.slice(0, FIRST_SHOWN);
  const one = group.length === 1;
  const longPrice = group.some(
    ({ copy }) => copy && formatCents(copy.cents).length > 6,
  );
  return (
    <section
      aria-label={name}
      className={clsx(styles.store, !one && "upto-520:col-span-2")}
      style={
        {
          "--n": Math.min(8, Math.max(2, group.length)),
          "--w": longPrice ? "4.25rem" : "3.5rem",
        } as CSSProperties
      }
    >
      <div className={styles.storeHead}>
        <h3 className={styles.storeName}>{name}</h3>
        {sum && <p className={styles.storeSum}>{sum}</p>}
      </div>
      <ul className={clsx(styles.storeBooks, one && styles.storeBooksOne)}>
        {shown.map(({ book, copy }) => (
          <li key={book.isbn13}>
            <Book book={book} copy={copy} />
          </li>
        ))}
      </ul>
      {group.length > FIRST_SHOWN && (
        <button
          type="button"
          className={`${styles.textBtn} mt-3`}
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? "Show fewer" : `Show all ${group.length}`}
          <span className="sr-only"> at {name}</span>
        </button>
      )}
    </section>
  );
}

// its cover and price, straight to that copy; its own page when nothing is
// priced, or there's no way to link that store
function Book({ book, copy }: { book: ToGet; copy?: Copy }) {
  const inner = (
    <>
      <span className={styles.storeCover}>
        <CoverFallback
          number={Number.parseInt(book.corner, 10)}
          seriesCoverUrl={null}
          numbered
          small
        />
        <Cover url={book.coverUrl} sizes="104px" />
        <span className={volumesStyles.vol} aria-hidden>
          {book.corner}
        </span>
      </span>
      <span className={styles.storePrice}>
        {copy ? formatCents(copy.cents) : "Check"}
      </span>
      {copy && !copy.inStock && (
        <span className={styles.storeOut}>out of stock</span>
      )}
    </>
  );
  if (!copy?.url)
    return (
      <NavLink
        to={volumePath(book.isbn13, book.title)}
        className={styles.storeBook}
        aria-label={
          copy
            ? `${book.label}: ${formatCents(copy.cents)} at ${copy.store}`
            : `Check the price of ${book.label}`
        }
        viewTransition
      >
        {inner}
      </NavLink>
    );
  return (
    <a
      href={copy.url}
      target="_blank"
      rel={linkRel(copy)}
      className={styles.storeBook}
      onClick={noteStoreClick}
      onAuxClick={noteStoreClick}
      aria-label={`${book.label}: ${formatCents(copy.cents)} at ${copy.store}${copy.inStock ? "" : ", out of stock"}. Opens the store in a new tab`}
    >
      {inner}
    </a>
  );
}
