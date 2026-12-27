// "Sales right now": store-wide sales the site's owner keeps on
// /owner/sales (server collector/storeSales.ts), on the price pages. Each
// sale names its pages and its spot; a page places a strip at each spot:
//   spot="top"     the top of the page. It also carries the margin's sales
//                  on screens without a margin, and the note's on screens
//                  without a bottom bar, and draws the phone note
//   spot="under"   under the prices
//   spot="bottom"  the end of the page
//   spot="margin"  in the page's margin column (marginColumn), which the
//                  page places in a box with the top strip so the two line
//                  up: the price home's and a series' frontBand, a volume's
//                  plain box (block flow)
// A closed strip folds away (lib/foldAway.ts) so the page doesn't jump.
// Nothing at all when there's no sale on. Closing one hides the sales showing
// in it, for good, on every strip at once; a new sale shows. The phone note
// takes its turn with Kenji's notes (lib/notes.ts): when another has had
// this visit, its sale shows in the top strip instead. All Deals lists every
// sale, closed or not, in its own box (SalesBox.tsx).
import clsx from "clsx";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { PHONE_LAYOUT } from "../../lib/bottomBar";
import { claimNote, noteFree } from "../../lib/notes";
import { inCanada } from "../../lib/country";
import { CloseIcon } from "../icons/Icons";
import { dealsInPage, loadDeals } from "./loadDeals";
import {
  dayName,
  type Deal,
  type SalePage,
  type SaleSpot,
} from "../../lib/collector";
import { focusAfter, foldAway } from "../../lib/foldAway";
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
  // room the page needs around an under or bottom strip
  className?: string;
};

export default function DealsStrip({ page, spot, className }: Props) {
  const [deals, setDeals] = useState<Deal[]>(dealsInPage);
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
  const seenNow = (closing: Deal[]) =>
    closing.filter(
      (d) =>
        !(spotHere(d) === "margin" && matches(WIDE)) &&
        !(spotHere(d) === "note" && matches(PHONE_LAYOUT)),
    );
  const close = (closing: Deal[]) => hide(seenNow(closing));

  if (spot === "margin")
    return <Strip deals={at("margin")} onClose={hide} inMargin />;
  if (spot !== "top")
    return <Strip deals={at(spot)} onClose={hide} className={className} />;

  // the top: its own sales, then the margin's and the note's where those
  // spots aren't on screen
  const own = at("top");
  const fallbacks = [...at("margin"), ...at("note")];
  // on screens with a margin: its own sales, or the note's (no bottom bar
  // there); the margin's are beside it
  const showsWhenWide = own.length > 0 || at("note").length > 0;
  // the strip itself hides where everything in it does
  const stripHidden = own.length
    ? undefined
    : clsx(
        !showsWhenWide && "min-[1500px]:hidden",
        !at("margin").length && "upto-720:hidden",
      );
  // the page places the margin column (spot="margin") beside the strip
  return (
    <>
      <Strip
        deals={[...own, ...fallbacks]}
        spotOf={spotHere}
        onClose={close}
        // the same room whatever it carries, so a margin column beside it
        // lines up (marginColumn)
        className={clsx(styles.space, stripHidden)}
        showsWhenWide={showsWhenWide}
      />
      <Note deals={at("note")} onClose={hide} />
    </>
  );
}

type StripProps = {
  deals: Deal[];
  // none: no close button (All Deals' box, where closed sales come back)
  onClose?: (deals: Deal[]) => void;
  className?: string;
  inMargin?: boolean;
  // where each sale stands here (the top strip's own reading)
  spotOf?: (d: Deal) => SaleSpot;
  // under the list (the box's See more)
  children?: ReactNode;
  // a top strip that shows on screens with a margin: the margin column
  // beside it starts level with its edge (marginColumn)
  showsWhenWide?: boolean;
};

export function Strip({
  deals,
  onClose,
  className,
  inMargin,
  spotOf: spotHere = spotOf,
  children,
  showsWhenWide,
}: StripProps) {
  const titleId = useId();
  const [copied, setCopied] = useState<string | null>(null);
  const box = useRef<HTMLElement>(null);
  // folding: a second press (a key, a double click) does nothing
  const closing = useRef(false);
  if (!deals.length) return null;

  // folded away rather than gone at once, so the page doesn't jump up (the
  // margin column beside it moves up with it, marginColumn). Focus goes on
  // to the next thing on the page, not lost with the button, unless the
  // reader has moved it somewhere else meanwhile
  const close = () => {
    const strip = box.current;
    if (closing.current || !onClose || !strip) return;
    closing.current = true;
    // a keyboard's press only (a tap focuses the button too on Android)
    const next = strip.querySelector(":focus-visible")
      ? focusAfter(strip)
      : null;
    foldAway(strip, () => {
      closing.current = false;
      const stillHere =
        strip.contains(document.activeElement) ||
        document.activeElement === document.body;
      onClose(deals);
      if (next && stillHere) next.focus({ preventScroll: true });
    });
  };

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
      ref={box}
      className={clsx(
        styles.strip,
        inMargin ? styles.stripMargin : (className ?? styles.space),
        onClose ? styles.pad : styles.padOpen,
      )}
      aria-labelledby={titleId}
      data-wide-strip={showsWhenWide || undefined}
    >
      {/* the stamp says it at a glance; the heading is for screen readers */}
      <span className={styles.stamp} aria-hidden>
        Sale!
      </span>
      <h2 id={titleId} className="sr-only">
        Sales right now
      </h2>
      {onClose && (
        <button
          type="button"
          className={styles.close}
          aria-label="Hide these sales"
          onClick={close}
        >
          <CloseIcon className="size-4" />
        </button>
      )}
      <ul className={styles.list}>
        {deals.map((d) => (
          <li
            key={idOf(d)}
            className={clsx(
              styles.deal,
              inMargin && styles.dealMargin,
              // in the top strip only where its own spot isn't on screen.
              // Not in All Deals' box (no close button): it shows every sale
              !inMargin && onClose && FALLBACK_HIDDEN[spotHere(d)],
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
      {children}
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
