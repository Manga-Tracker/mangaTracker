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
// Nothing at all when there's no sale on. Closing one hides the sales showing
// in it, for good, on every strip at once; a new sale shows. The phone note
// takes its turn with Kenji's notes (lib/notes.ts): when another has had
// this visit, its sale shows in the top strip instead.
import clsx from "clsx";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { PHONE_LAYOUT } from "../../lib/bottomBar";
import { claimNote, noteFree } from "../../lib/notes";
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

// a sale's own id from the server; one from before ids, by what it says
const idOf = (d: Deal) =>
  d.id ? `sale:${d.id}` : `${d.store}|${d.text}|${d.ends}`;

// the sales closed, one per line, shared by every strip on the page so
// closing one updates them all
const HIDDEN_KEY = "dealsHidden";
const readHidden = () => new Set((readLocal(HIDDEN_KEY) ?? "").split("\n"));
let hiddenNow = readHidden();
const listeners = new Set<() => void>();
const hiddenStore = {
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  get: () => hiddenNow,
};
const hide = (closing: Deal[]) => {
  const next = new Set(readHidden());
  for (const d of closing) next.add(idOf(d));
  next.delete("");
  writeLocal(HIDDEN_KEY, [...next].sort().join("\n"));
  hiddenNow = next;
  for (const listener of listeners) listener();
};

// the screen as it is now: a margin beside the page, a bottom bar
const WIDE = "(min-width: 1500px)";
const matches = (query: string) =>
  typeof window !== "undefined" && window.matchMedia(query).matches;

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
  const hidden = useSyncExternalStore(hiddenStore.subscribe, hiddenStore.get);
  // another note had this visit: the note's sale goes in the top strip
  const [noteTaken] = useState(() => !noteFree("sale"));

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
  const spotHere = (d: Deal): SaleSpot =>
    spotOf(d) === "note" && noteTaken ? "top" : spotOf(d);
  const at = (where: SaleSpot) => here.filter((d) => spotHere(d) === where);

  // only what the reader can see now: in the top strip, the margin's and
  // the note's sales are there only where their own spot isn't on screen
  const close = (closing: Deal[]) =>
    hide(
      closing.filter(
        (d) =>
          !(spotHere(d) === "margin" && matches(WIDE)) &&
          !(spotHere(d) === "note" && matches(PHONE_LAYOUT)),
      ),
    );

  if (spot === "margin")
    return <Strip deals={at("margin")} onClose={hide} inMargin />;
  if (spot !== "top")
    return <Strip deals={at(spot)} onClose={hide} className={className} />;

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
      spotOf={spotHere}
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
            <Strip deals={inMargin} onClose={hide} inMargin />
          </div>
        </div>
      ) : (
        strip
      )}
      <Note deals={at("note")} onClose={hide} />
    </>
  );
}

type StripProps = {
  deals: Deal[];
  onClose: (deals: Deal[]) => void;
  className?: string;
  inMargin?: boolean;
  // where each sale stands here (the top strip's own reading)
  spotOf?: (d: Deal) => SaleSpot;
};

function Strip({
  deals,
  onClose,
  className,
  inMargin,
  spotOf: spotHere = spotOf,
}: StripProps) {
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
              !inMargin && FALLBACK_HIDDEN[spotHere(d)],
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
// "Deleted · Undo" note looks, on <body> like the other notes so a page's
// fade can't carry it. It takes this visit's turn. Closed, it's gone for good
function Note({
  deals,
  onClose,
}: {
  deals: Deal[];
  onClose: (deals: Deal[]) => void;
}) {
  const d = deals[0];
  const shown = Boolean(d);
  useEffect(() => {
    if (shown && matches(PHONE_LAYOUT)) claimNote("sale");
  }, [shown]);
  if (!d) return null;
  return createPortal(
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
    </aside>,
    document.body,
  );
}
