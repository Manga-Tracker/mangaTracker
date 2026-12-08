// "Sales right now": store-wide sales the site's owner keeps on
// /sales/manage (server collector/storeSales.ts), on the price pages. Each
// sale names its pages and its spot; a page places a strip at each spot:
//   spot="top"     the top of the page. It also carries the margin's sales
//                  on screens without a margin, and the note's on screens
//                  without a bottom bar, and draws the margin column and
//                  the phone note themselves
//   spot="under"   under the prices
//   spot="bottom"  the end of the page
//   spot="margin"  only where a page has its own margin column (the price
//                  home's, beside What's new); pass `margin={false}` to its
//                  top strip
// Nothing at all when there's no sale on. Closing one hides the sales in it,
// for good; a new sale shows.
import clsx from "clsx";
import { useEffect, useId, useState } from "react";
import { inCanada } from "../../lib/country";
import { CloseIcon } from "../icons/Icons";
import { marginColumn } from "../whatsNew/styles";
import {
  dayName,
  getDeals,
  type Deal,
  type SalePage,
  type SaleSpot,
} from "../../lib/collector";
import { readLocal, writeLocal } from "../../lib/prefs";
import { noteStoreClick } from "../../lib/support";
import { toastBox } from "../toast/toastStyles";
import { dealsStyles as styles } from "./styles";

// the sales closed, one per line (before 2026-12-07, the set showing when
// it was closed: the same lines)
const HIDDEN_KEY = "dealsHidden";
const idOf = (d: Deal) => `${d.store}|${d.text}|${d.ends}`;
const readHidden = () => new Set((readLocal(HIDDEN_KEY) ?? "").split("\n"));

// asked once per visit and shared by every strip on every price page
let asked: Promise<Deal[]> | null = null;
const loadDeals = () =>
  (asked ??= getDeals().catch(() => {
    asked = null;
    return [];
  }));

// a server older than the spots: every page, at the top
const pagesOf = (d: Deal) => d.pages ?? ["home", "series", "volume"];
const spotOf = (d: Deal): SaleSpot => d.spot ?? "top";

// the margin's sales leave the top strip where there's a margin, the note's
// where there's no bottom bar to sit over
const FALLBACK_HIDDEN: Partial<Record<SaleSpot, string>> = {
  margin: "min-[1500px]:hidden",
  note: "upto-720:hidden",
};

type Props = {
  page: SalePage;
  spot: Exclude<SaleSpot, "note">;
  // the top strip: draw the margin column too (not where the page has one)
  margin?: boolean;
  // room the page needs around an under or bottom strip
  className?: string;
};

export default function DealsStrip({
  page,
  spot,
  margin = true,
  className,
}: Props) {
  const [deals, setDeals] = useState<Deal[]>([]);
  const [hidden, setHidden] = useState(readHidden);

  useEffect(() => {
    let live = true;
    loadDeals().then((d) => {
      if (live) setDeals(d);
    });
    return () => {
      live = false;
    };
  }, []);

  // US stores' sales: never shown to someone shopping in Canada
  if (inCanada()) return null;

  const here = deals.filter(
    (d) => !hidden.has(idOf(d)) && pagesOf(d).includes(page),
  );
  const at = (where: SaleSpot) => here.filter((d) => spotOf(d) === where);

  const close = (closing: Deal[]) => {
    const next = new Set(readHidden());
    for (const d of closing) next.add(idOf(d));
    next.delete("");
    writeLocal(HIDDEN_KEY, [...next].sort().join("\n"));
    setHidden(next);
  };

  if (spot === "margin")
    return <Strip deals={at("margin")} onClose={close} inMargin />;
  if (spot !== "top")
    return <Strip deals={at(spot)} onClose={close} className={className} />;

  // the top: its own sales, then the margin's and the note's where those
  // spots aren't on screen
  const own = at("top");
  const fallbacks = [...at("margin"), ...at("note")];
  // the strip itself hides where everything in it does
  const stripHidden = own.length
    ? undefined
    : clsx(
        !at("note").length && "min-[1500px]:hidden",
        !at("margin").length && "upto-720:hidden",
      );
  const strip = (
    <Strip
      deals={[...own, ...fallbacks]}
      onClose={close}
      className={stripHidden}
    />
  );
  const inMargin = margin ? at("margin") : [];
  return (
    <>
      {inMargin.length ? (
        // one box for the strip and the margin column beside it, so the
        // page's gap between its parts comes once
        <div className="relative">
          {strip}
          <div className={marginColumn}>
            <Strip deals={inMargin} onClose={close} inMargin />
          </div>
        </div>
      ) : (
        strip
      )}
      <Note deals={at("note")} onClose={close} />
    </>
  );
}

type StripProps = {
  deals: Deal[];
  onClose: (deals: Deal[]) => void;
  className?: string;
  inMargin?: boolean;
};

function Strip({ deals, onClose, className, inMargin }: StripProps) {
  const titleId = useId();
  const [copied, setCopied] = useState<string | null>(null);
  if (!deals.length) return null;

  const copy = (code: string) => {
    navigator.clipboard
      ?.writeText(code)
      .then(() => {
        setCopied(code);
        setTimeout(() => setCopied((c) => (c === code ? null : c)), 2000);
      })
      .catch(() => {
        // no clipboard: the code is there to read
      });
  };

  return (
    <aside
      className={clsx(
        styles.strip,
        inMargin ? styles.stripMargin : (className ?? styles.space),
      )}
      aria-labelledby={titleId}
    >
      {/* the stamp says it at a glance; the heading is for screen readers */}
      <span className={styles.stamp} aria-hidden>
        Sale!
      </span>
      <h2 id={titleId} className="sr-only">
        Sales right now
      </h2>
      <button
        type="button"
        className={styles.close}
        aria-label="Hide these sales"
        onClick={() => onClose(deals)}
      >
        <CloseIcon className="size-4" />
      </button>
      <ul className={styles.list}>
        {deals.map((d) => (
          <li
            key={idOf(d)}
            className={clsx(
              styles.deal,
              inMargin && styles.dealMargin,
              // in the top strip only where its own spot isn't on screen
              !inMargin && FALLBACK_HIDDEN[spotOf(d)],
            )}
          >
            <a
              href={d.url}
              target="_blank"
              rel={d.affiliate ? "sponsored noreferrer" : "noreferrer"}
              className={clsx(styles.link, inMargin && styles.linkMargin)}
              onClick={noteStoreClick}
              onAuxClick={noteStoreClick}
            >
              <span className={styles.store}>{d.store}</span> {d.text}
            </a>
            {d.code && (
              <button
                type="button"
                className={styles.code}
                onClick={() => copy(d.code!)}
                aria-label={`Copy code ${d.code}`}
              >
                {copied === d.code ? "Copied" : d.code}
              </button>
            )}
            {d.ends && (
              <span className={styles.ends}>until {dayName(d.ends)}</span>
            )}
          </li>
        ))}
      </ul>
    </aside>
  );
}

// a phone's note above the bottom bar: the first sale, the way the shelf's
// "Deleted · Undo" note looks. Closed, it's gone for good
function Note({
  deals,
  onClose,
}: {
  deals: Deal[];
  onClose: (deals: Deal[]) => void;
}) {
  const d = deals[0];
  if (!d) return null;
  return (
    <aside
      className={clsx(toastBox, styles.note)}
      aria-label={`Sale: ${d.store} ${d.text}`}
    >
      <span className={styles.noteStamp} aria-hidden>
        Sale!
      </span>
      <div className={styles.noteText}>
        <a
          href={d.url}
          target="_blank"
          rel={d.affiliate ? "sponsored noreferrer" : "noreferrer"}
          className={styles.noteLink}
          onClick={noteStoreClick}
          onAuxClick={noteStoreClick}
        >
          <span className={styles.store}>{d.store}</span> {d.text}
        </a>
        {d.ends && <span className={styles.ends}>until {dayName(d.ends)}</span>}
      </div>
      <button
        type="button"
        aria-label="Hide this sale"
        className={styles.noteClose}
        onClick={() => onClose([d])}
      >
        <CloseIcon className="size-4" />
      </button>
    </aside>
  );
}
