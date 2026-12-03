// The last page of a manga volume: a sign-off, a parting line (one quote a
// day), and the colophon. Inked black with screentone dots.
import { useEffect, useRef, type RefObject } from "react";
import { NavLink } from "react-router";
import { QUOTES, type Quote } from "../../lib/content/quotes";

// one quote per calendar day, the same for everyone, turning over at local
// midnight. Counting whole days keeps it walking through the list in order
const quoteOfTheDay = (date = new Date()): Quote => {
  const day = Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000,
  );
  return QUOTES[day % QUOTES.length]!;
};

const footerLink =
  "tap underline decoration-[rgba(127,127,127,0.6)] underline-offset-3 hover:decoration-current";

// A "·" left at the end of a line, the next link wrapped onto the line under
// it (a phone with its text set larger), separates nothing. It becomes the
// line's break instead: unseen and the row's whole width, so the line ends
// flush with the one under it and nothing is pulled back up. Checked again
// whenever the footer's size changes
const BREAK = "basis-full h-0 overflow-hidden invisible";

function useLineEndDots(box: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const footer = box.current;
    if (!footer) return;
    const check = () => {
      const dots = [...footer.querySelectorAll<HTMLElement>("[data-dot]")];
      for (const dot of dots) dot.classList.remove(...BREAK.split(" "));
      for (const dot of dots) {
        const after = dot.nextElementSibling;
        if (!after) continue;
        const wrapped =
          after.getBoundingClientRect().top >=
          dot.getBoundingClientRect().bottom - 2;
        if (wrapped) dot.classList.add(...BREAK.split(" "));
      }
    };
    const watch = new ResizeObserver(check);
    watch.observe(footer);
    // the fonts change the words' widths once they're in
    void document.fonts.ready.then(check);
    return () => watch.disconnect();
  }, [box]);
}

export default function Footer() {
  const quote = quoteOfTheDay();
  const footer = useRef<HTMLElement>(null);
  useLineEndDots(footer);

  return (
    <footer
      ref={footer}
      // room for the phones' bottom bar. Ink and paper swap in dark mode,
      // so there it's inked near-black on purpose rather than a cream slab
      className="screentone mt-auto bg-ink text-paper upto-720:pb-[calc(3.75rem+env(safe-area-inset-bottom))] dark:border-t-[1.5px] dark:border-line dark:bg-[#0b0a07] dark:text-ink"
    >
      {/* one slim strip on laptops, with equal side columns so the quote stays
          on the page's true center. Narrower, the quote gets a row of its own,
          with the heading and links above it. On phones only the two links fit
          beside the heading, so the rest signs off under the quote. The
          heading keeps its own width there, and the links wrap whole when
          the phone's text is set larger, rather than running under it */}
      <div className="px-gutter mx-auto grid max-w-page grid-cols-[minmax(16.5rem,1fr)_minmax(0,auto)_minmax(16.5rem,1fr)] items-center gap-x-8 gap-y-4 py-[1.1rem] upto-980:grid-cols-[minmax(0,1fr)_auto] upto-760:grid-cols-[auto_minmax(0,1fr)] upto-760:gap-x-3 upto-760:gap-y-[0.6rem] upto-760:py-3">
        <p className="-rotate-3 justify-self-start font-brand text-[1.7rem] leading-none tracking-[1.5px] whitespace-nowrap upto-760:text-[1.3rem]">
          Quote of the day
        </p>

        {/* a narration caption box, lettered like a translated manga */}
        <figure className="caption-box max-w-136 justify-self-center bg-paper px-[0.85rem] pt-[0.45rem] pb-2 text-ink upto-980:col-span-full upto-980:row-start-2 upto-980:max-w-none upto-980:justify-self-stretch">
          <div className="animate-quote-in">
            <blockquote className="font-letter text-[0.82rem] leading-[1.3] font-bold tracking-[0.02em] uppercase">
              {quote.text}
            </blockquote>
            <figcaption className="mt-[0.15rem] text-right font-mono text-[0.8rem] text-ink-soft">
              {quote.who},{" "}
              <cite className="text-accent not-italic">{quote.series}</cite>
            </figcaption>
          </div>
        </figure>

        {/* two short lines, so this column stays narrow enough to leave the
            quote room */}
        <div className="flex flex-col items-end gap-y-[0.3rem] justify-self-end font-mono text-[0.75rem] whitespace-nowrap upto-760:contents">
          <p className="flex gap-[0.6rem] opacity-80 upto-760:col-start-2 upto-760:row-start-1 upto-760:flex-wrap upto-760:justify-end upto-760:gap-x-[0.45rem] upto-760:gap-y-0 upto-760:justify-self-end">
            <NavLink to="/updates" className={footerLink}>
              What's new
            </NavLink>
            <span aria-hidden data-dot>
              ·
            </span>
            <NavLink to="/faq" className={footerLink}>
              FAQ
            </NavLink>
            <span aria-hidden data-dot>
              ·
            </span>
            <NavLink to="/about" className={footerLink}>
              About
            </NavLink>
            {/* phones have it on the line under the quote: this one sits
                beside the heading, with no room for it */}
            <span aria-hidden data-dot className="upto-760:hidden">
              ·
            </span>
            <NavLink to="/privacy" className={`${footerLink} upto-760:hidden`}>
              Privacy
            </NavLink>
          </p>
          <p className="flex gap-[0.6rem] opacity-80 upto-760:col-span-full upto-760:row-start-3 upto-760:flex-wrap upto-760:justify-end upto-760:gap-x-[0.45rem] upto-760:gap-y-0 upto-760:justify-self-end">
            <span>Vol. 2, {new Date().getFullYear()}</span>
            <span aria-hidden data-dot>
              ·
            </span>
            <span>© {new Date().getFullYear()} Manga Tracker</span>
            <span aria-hidden data-dot className="hidden upto-760:inline">
              ·
            </span>
            <NavLink
              to="/privacy"
              className={`${footerLink} hidden upto-760:inline`}
            >
              Privacy
            </NavLink>
          </p>
        </div>
      </div>
    </footer>
  );
}
