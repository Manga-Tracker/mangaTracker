// Canadian prices on a volume page, for anyone who picked Canada. From the
// server's Canadian check (prices/canada), in Canadian dollars, with the
// stores' own searches always there as well, and on their own when there's
// nothing live to show. The server sends those links, affiliate tags
// included. The page loads the answer (useCanadaPrices), since its headline
// and price history read it too
import AffiliateNote from "../../../components/affiliateNote/AffiliateNote";
import { readLocal } from "../../../lib/prefs";
import BoxSetNote from "../BoxSetNote";
import { formatCents, timeAgo } from "../../../lib/prices";
import { noteStoreClick } from "../../../lib/support";
import { pricesStyles as styles } from "../styles";
import CountrySwitch from "./CountrySwitch";
import OfferList from "../OfferList";
import type { CanadaAnswer } from "./useCanadaPrices";

type Answer = CanadaAnswer;

const WHY_NONE: Record<Answer["status"], string> = {
  ok: "No Canadian store listed this volume when we checked. Try the stores below.",
  budget:
    "We've checked as many Canadian prices as we can this month. The stores below have it.",
  unknown:
    "We don't have Canadian prices for this volume yet. Try the stores below.",
  off: "Canadian prices aren't available right now. Try the stores below.",
  error: "Canadian prices aren't available right now. Try the stores below.",
};

// a volume not out yet: a button for each of these (the affiliate stores),
// the first the main one, as the US page has; the others are links under them
const PREORDER_STORES = ["Amazon.ca", "eBay.ca"];

export default function CanadaPrices({
  isbn,
  data,
  volume,
  preorder,
  seriesLink,
}: {
  // the series' price page, where its box sets are
  seriesLink: string;
  isbn: string;
  // the Canadian answer, null while it's on its way
  data: Answer | null;
  volume: number | null;
  // the day it comes out ("Mar 30, 2027"), when it isn't out yet
  preorder: string | null;
}) {
  // only physical copies, if that's what they've asked for, like the US list
  const hideEbooks = readLocal("hideEbooks") === "yes";
  const allOffers = data?.offers ?? [];
  const hiddenEbooks = hideEbooks
    ? allOffers.filter((o) => o.format === "ebook").length
    : 0;
  // a box set is another buy: off this list (BoxSetNote points to them)
  const offers = allOffers.filter(
    (o) => !(hideEbooks && o.format === "ebook") && o.format !== "set",
  );
  const allLinks = data?.links ?? [];
  // not out yet: no prices to compare, just where to order it
  const preorderAt = preorder
    ? PREORDER_STORES.flatMap(
        (name) => allLinks.find((s) => s.store === name) ?? [],
      )
    : [];
  const links = allLinks.filter((s) => !preorderAt.includes(s));

  return (
    // the tour's price step, when they've switched to Canada on it
    <section
      className="mb-8"
      aria-labelledby="ca-prices-title"
      data-tour="prices"
    >
      <div className={styles.sectionHeadRow}>
        <h2 id="ca-prices-title" className={styles.sectionTitle}>
          Prices in Canada
        </h2>
        <span className={styles.checkedRow}>
          {data?.checkedAt && (
            <span className={styles.checked}>
              checked {timeAgo(data.checkedAt)}
            </span>
          )}
          <CountrySwitch />
        </span>
      </div>

      {preorder ? (
        <div className="flex flex-col gap-4">
          <div id="preorder" className={styles.preorder}>
            <p className="m-0">
              <b>Preorder</b>: out <b>{preorder}</b>. Order it now and it ships
              on release day.
            </p>
            {preorderAt.length > 0 && (
              <div className={styles.preorderButtons}>
                {preorderAt.map((s, i) => (
                  <a
                    key={s.store}
                    href={s.url}
                    target="_blank"
                    rel={s.affiliate ? "sponsored noreferrer" : "noreferrer"}
                    onClick={noteStoreClick}
                    onAuxClick={noteStoreClick}
                    className={`btn ${i === 0 ? "btn-primary" : "btn-secondary"}`}
                    aria-label={`Preorder on ${s.store}. Opens the store in a new tab`}
                  >
                    {i === 0 ? `Preorder on ${s.store}` : s.store}
                  </a>
                ))}
              </div>
            )}
          </div>
          {/* eBay.ca's live prices for it, each said to be a preorder */}
          {offers.length > 0 && (
            <OfferList
              key={isbn}
              offers={offers}
              formatPrice={formatCents}
              volume={volume}
              preorder
            />
          )}
        </div>
      ) : !data ? (
        <p className={styles.note} role="status">
          Checking Canadian stores…
        </p>
      ) : offers.length > 0 ? (
        <OfferList
          key={isbn}
          offers={offers}
          formatPrice={formatCents}
          volume={volume}
        />
      ) : (
        <p className={styles.note}>{WHY_NONE[data.status]}</p>
      )}
      <BoxSetNote offers={allOffers} to={seriesLink} />
      {hiddenEbooks > 0 && (
        <p className={styles.checked}>
          {hiddenEbooks} ebook {hiddenEbooks === 1 ? "price" : "prices"} hidden.
        </p>
      )}

      {links.length > 0 && (
        <div className={`${styles.otherStores} mt-4`}>
          <h3 className={styles.otherStoresTitle}>
            {preorder
              ? "Or preorder at:"
              : offers.length > 0
                ? "More places to look:"
                : "Check price at:"}
          </h3>
          <ul className={styles.storeLinks}>
            {links.map((s) => (
              <li key={s.store}>
                <a
                  href={s.url}
                  target="_blank"
                  rel={s.affiliate ? "sponsored noreferrer" : "noreferrer"}
                  onClick={noteStoreClick}
                  onAuxClick={noteStoreClick}
                  aria-label={`${s.store}. Opens the store in a new tab`}
                >
                  {s.store}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {links.some((s) => s.affiliate) && (
        <AffiliateNote
          amazon={links.some((s) => /amazon/i.test(s.store) && s.affiliate)}
        />
      )}
    </section>
  );
}
