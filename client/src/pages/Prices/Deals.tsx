// /deals: volumes whose cheapest new copy now is well under their usual new
// price, biggest discount first. Stored prices only (server: getDealsPage),
// so it never sets off a check; each card opens the store with that price,
// with a link under it to the volume's page, where every store's price is.
// Sorted, and narrowed by genre, by manga or light novel, and (signed in) to
// series on the reader's shelf; the choices live in the address, as on All
// series. 24 to a page (useUrlPages). The stores'
// sales are in a box under the filters, at every width (SalesBox.tsx)
import AffiliateNote from "../../components/affiliateNote/AffiliateNote";
import NoDealsPanel from "./NoDealsPanel";
import { useEffect, useMemo, useState } from "react";
import { NavLink, useSearchParams } from "react-router";
import Mascot from "../../components/mascot/Mascot";
import SalesBox from "../../components/deals/SalesBox";
import { loadDeals } from "../../components/deals/loadDeals";
import RangePager from "../../components/rangePager/RangePager";
import { useUrlPages } from "../../components/rangePager/useUrlPages";
import SlowLoadQuote from "../../components/slowLoadQuote/SlowLoadQuote";
import {
  getDeals,
  getDealsOnShelf,
  novelParts,
  percentOff,
} from "../../lib/prices";
import { inCanada } from "../../lib/country";
import { usePageMeta } from "../../lib/seo";
import { DEALS_DESCRIPTION, dealsTitle } from "../../lib/content/deals";
import { storeLinkOf, type DealCard } from "../../lib/types";
import { notOwned, splitByShelf } from "../../lib/dealsShown";
import { topDeals } from "../../lib/topDeals";
import { probablySignedIn, useAuth } from "../../store/auth";
import { SortMenu } from "../Home/ShelfBar";
import VolumeCard from "./VolumeCard";
import { pricesStyles as styles } from "./styles";

// the ways to order the deals; the first is the one with no ?sort= in the URL
const SORTS = [
  ["discount", "Biggest discount"],
  ["price", "Lowest price"],
  ["az", "A to Z"],
] as const;
type Sort = (typeof SORTS)[number][0];
const share = (d: DealCard) => d.priceCents / (d.avgCents || d.priceCents);
const sortName = (name: string) => name.replace(/^the\s+/i, "").toLowerCase();
const ORDER: Record<Sort, (a: DealCard, b: DealCard) => number> = {
  discount: (a, b) => share(a) - share(b),
  price: (a, b) => a.priceCents - b.priceCents || share(a) - share(b),
  az: (a, b) =>
    sortName(a.series).localeCompare(sortName(b.series)) ||
    (a.volume ?? 0) - (b.volume ?? 0),
};
// whose series, signed in. Deals on volumes they own are always left out:
// a deal is a book to buy (lib/dealsShown.ts)
const SHELF = [
  { value: "", label: "All Deals" },
  { value: "mine", label: "For my shelf" },
];
const KINDS = [
  { value: "", label: "All books" },
  { value: "manga", label: "Manga" },
  { value: "novel", label: "Light novels" },
];

export default function Deals() {
  // deals are worked out from US prices only, for now: someone shopping in
  // Canada is told so rather than shown US prices
  const canada = inCanada();
  const [params, setParams] = useSearchParams();
  const sort: Sort =
    SORTS.find(([value]) => value === params.get("sort"))?.[0] ?? "discount";
  const genre = params.get("genre") ?? "";
  const kind = params.get("kind") ?? "";
  const isSignedIn = useAuth((s) => s.isSignedIn);
  const mine = Boolean(isSignedIn) && params.get("shelf") === "mine";
  const [state, setState] = useState<{
    deals: DealCard[] | null;
    error: boolean;
  }>({ deals: null, error: false });
  // the deals of series on their shelf, by ISBN, and which of those volumes
  // are theirs already ("Yours" on the card): asked for once they're signed in
  const [shelf, setShelf] = useState<{
    isbns: Set<string>;
    owned: Set<string>;
    // the volumes they need next first
    first?: DealCard[];
    // the shelf couldn't be read: "On my shelf" says so, not "no deals"
    failed?: boolean;
  } | null>(null);
  const onShelf = shelf?.isbns ?? null;

  // the stores' sales (SalesBox): with some on, a day without price drops
  // is one quiet line under them, not the big "Zero deals" panel, which
  // would say the opposite of the box above it. Null until they're known
  const [storeSales, setStoreSales] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    loadDeals().then((sales) => {
      if (live) setStoreSales(sales.length > 0);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (canada) return;
    const controller = new AbortController();
    getDeals(controller.signal)
      .then((r) => setState({ deals: r.deals, error: false }))
      .catch((e: Error) => {
        if (e.name !== "AbortError") setState({ deals: null, error: true });
      });
    return () => controller.abort();
  }, [canada]);

  // signing out (or out and in as someone else) forgets whose shelf the
  // marks were: asked again for whoever is signed in now
  const [shelfFor, setShelfFor] = useState(isSignedIn);
  if (shelfFor !== isSignedIn) {
    setShelfFor(isSignedIn);
    setShelf(null);
  }
  useEffect(() => {
    if (!isSignedIn || shelf) return;
    const controller = new AbortController();
    getDealsOnShelf(controller.signal)
      .then(setShelf)
      .catch((e: Error) => {
        if (e.name !== "AbortError")
          setShelf({ isbns: new Set(), owned: new Set(), failed: true });
      });
    return () => controller.abort();
  }, [isSignedIn, shelf]);

  const all = state.deals;
  // the genre in the address is offered even when no deal has it now, so
  // the picker never says "All genres" while one is picked
  const genres = useMemo(
    () =>
      [
        ...new Set([
          ...(all ?? []).flatMap((d) => d.genres),
          ...(genre ? [genre] : []),
        ]),
      ].sort(),
    [all, genre],
  );
  const hasNovels = useMemo(
    () => (all ?? []).some((d) => novelParts(d.title).lightNovel),
    [all],
  );
  // signed in (or probably, while that's being checked): the ones they own
  // aren't known yet, so none shows until they are (none then vanishes).
  // Unread, nothing is left out
  const owned = shelf && !shelf.failed ? shelf.owned : null;
  const waitingForShelf =
    (isSignedIn && !shelf) || (isSignedIn === null && probablySignedIn());
  // the deals their choices pick, owned or not
  const matching = useMemo(() => {
    if (!all || waitingForShelf) return null;
    if (mine && !onShelf) return null;
    return all
      .filter((d) => !genre || d.genres.includes(genre))
      .filter((d) => {
        if (!kind) return true;
        return novelParts(d.title).lightNovel === (kind === "novel");
      })
      .filter((d) => !mine || onShelf?.has(d.isbn13))
      .sort(ORDER[sort]);
  }, [all, waitingForShelf, genre, kind, mine, onShelf, sort]);
  // less the ones they own (lib/dealsShown.ts)
  const shown = useMemo(
    () => matching && notOwned(matching, owned),
    [matching, owned],
  );
  const filtered = Boolean(genre || kind || mine);
  // every deal their choices pick is on a volume they own: said so
  const allOwned = Boolean(matching?.length) && shown?.length === 0;

  // a new choice starts again from the first page
  const setChoice = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    setParams(next, { replace: true });
  };
  const clearFilters = () => {
    const next = new URLSearchParams(params);
    for (const key of ["genre", "kind", "shelf", "page"]) next.delete(key);
    setParams(next, { replace: true });
  };

  // Signed in, the deals on their own series come first, all of them, then
  // everyone's, at most so many (lib/dealsShown.ts). "For my shelf" is the
  // first part alone. In the order picked; by discount, the volumes they
  // need next lead theirs
  const { theirs, others } = useMemo(() => {
    const split = splitByShelf(
      shown ?? [],
      onShelf,
      sort === "discount" ? shelf?.first : [],
    );
    return { ...split, others: topDeals(split.others).sort(ORDER[sort]) };
  }, [shown, onShelf, shelf, sort]);
  const { pageItems, pager } = useUrlPages(
    mine ? theirs : others,
    "deals-list",
  );
  // above the rest, on the first page
  const forShelf = mine || pager.page > 0 ? [] : theirs;

  usePageMeta({
    // as the site server's (lib/content/deals.ts)
    title: dealsTitle(),
    screen: "Deals",
    description: DEALS_DESCRIPTION,
    path: "/deals",
  });

  return (
    <div className={`${styles.page} fade-in`}>
      <nav className={styles.crumbs} aria-label="Breadcrumb">
        <NavLink to="/" className="tap" viewTransition>
          Price check
        </NavLink>
        <span aria-hidden>/</span>
        <span aria-current="page">Deals</span>
      </nav>
      <header className={styles.sectionHead}>
        <h1 className={styles.title}>Manga deals</h1>
        {!canada && all && all.length > 0 && (
          <div className={styles.indexControls}>
            <div className={styles.segmented} role="group" aria-label="Sort">
              {SORTS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={sort === value}
                  onClick={() =>
                    setChoice("sort", value === "discount" ? "" : value)
                  }
                >
                  {label}
                </button>
              ))}
            </div>
            {genres.length > 0 && (
              <div className={styles.genrePick}>
                <label htmlFor="deals-genre">Genre</label>
                <SortMenu
                  box
                  id="deals-genre"
                  menuLabel="Genre"
                  options={[
                    { value: "", label: "All genres" },
                    ...genres.map((g) => ({ value: g, label: g })),
                  ]}
                  sortBy={genre}
                  onSort={(value) => setChoice("genre", value)}
                />
              </div>
            )}
            {hasNovels && (
              <div className={styles.shortPick}>
                <label htmlFor="deals-kind">Books</label>
                <SortMenu
                  box
                  id="deals-kind"
                  menuLabel="Books"
                  options={KINDS}
                  sortBy={kind}
                  onSort={(value) => setChoice("kind", value)}
                />
              </div>
            )}
            {isSignedIn && (
              <div className={styles.shortPick}>
                <label htmlFor="deals-shelf">Series</label>
                <SortMenu
                  box
                  id="deals-shelf"
                  menuLabel="Series"
                  options={SHELF}
                  sortBy={mine ? "mine" : ""}
                  onSort={(value) => setChoice("shelf", value)}
                />
              </div>
            )}
          </div>
        )}
      </header>
      <SalesBox />

      {canada && (
        <div className={styles.empty}>
          <span className="printed mascot-spot" aria-hidden>
            <Mascot mood="confused" />
          </span>
          <p className={styles.emptyTitle}>Deals are US-only for now.</p>
          <p>
            Open any volume to see its prices in Canada.{" "}
            <NavLink to="/series" viewTransition>
              Browse every series
            </NavLink>
          </p>
        </div>
      )}

      {!canada && shown === null && !state.error && (
        <div aria-busy="true" aria-label="Loading">
          <SlowLoadQuote />
          <div className={styles.grid}>
            {Array.from({ length: 12 }, (_, i) => (
              <div key={i} className={`skeleton ${styles.cardSkeleton}`} />
            ))}
          </div>
        </div>
      )}

      {state.error && (
        <div className={styles.empty} role="alert">
          <span className="printed mascot-spot" aria-hidden>
            <Mascot mood="panic" />
          </span>
          <p className={styles.emptyTitle}>Deals couldn't load.</p>
          <p>Try again in a moment.</p>
        </div>
      )}

      {/* nothing on sale: a manga panel and a joke, not a paragraph */}
      {state.deals?.length === 0 && storeSales === false && <NoDealsPanel />}
      {state.deals?.length === 0 && storeSales && (
        <p className={styles.sub}>No volumes under their usual price today.</p>
      )}

      {all && all.length > 0 && shown?.length === 0 && (
        <div className={styles.empty}>
          <span className="printed mascot-spot" aria-hidden>
            <Mascot mood="confused" />
          </span>
          <p className={styles.emptyTitle}>
            {mine && shelf?.failed
              ? "Your shelf couldn't load. Try again in a moment."
              : allOwned
                ? mine
                  ? "You already own every deal on your shelf."
                  : "You already own every matching deal."
                : mine && !genre && !kind
                  ? "No deals on your series right now."
                  : "No deals match those choices."}
          </p>
          <p>Deals update through the day as prices are checked.</p>
          {filtered && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={clearFilters}
            >
              Show every deal
            </button>
          )}
        </div>
      )}

      {forShelf.length > 0 && (
        <section aria-labelledby="deals-yours">
          <h2 id="deals-yours" className={styles.sectionTitle}>
            For your shelf
          </h2>
          <DealGrid deals={forShelf} />
        </section>
      )}
      {shown && shown.length > 0 && (
        <>
          <div id="deals-list" className="scroll-mt-4" />
          {pageItems.length > 0 && (
            <section
              aria-labelledby={forShelf.length ? "deals-more" : undefined}
            >
              {forShelf.length > 0 && (
                <h2 id="deals-more" className={styles.sectionTitle}>
                  More deals
                </h2>
              )}
              <DealGrid deals={pageItems} />
            </section>
          )}
          <RangePager {...pager} label="Deal pages" />
          <DealsNote deals={[...forShelf, ...pageItems]} />
        </>
      )}
      {/* a short list isn't a broken one: deals come from prices as they're
          checked, so it grows and changes through the day */}
      {!filtered &&
        shown &&
        shown.length > 0 &&
        theirs.length + others.length < 8 && (
          <p className={styles.sub}>
            That's all for now. More turn up as prices are checked through the
            day.
          </p>
        )}
    </div>
  );
}

function DealGrid({ deals }: { deals: DealCard[] }) {
  return (
    <ul className={`${styles.grid} ${styles.levelDeals}`}>
      {deals.map((d) => (
        <li key={d.isbn13}>
          <VolumeCard
            {...d}
            priceCents={d.priceCents}
            wasCents={d.avgCents}
            // how much off, as a sticker on the cover, not a line of text
            offPercent={percentOff(d)}
            // straight to the store with that price
            storeLink={storeLinkOf(d)}
            compareStores
          />
        </li>
      ))}
    </ul>
  );
}

// said when a link shown pays us
function DealsNote({ deals }: { deals: DealCard[] }) {
  const paying = deals.filter((d) => storeLinkOf(d)?.affiliate);
  if (!paying.length) return null;
  return <AffiliateNote amazon={paying.some((d) => d.store === "Amazon")} />;
}
