// The "Sales right now" strip (DealsStrip.tsx): What's new's quiet look, a
// dashed outline with "Sale!" inked onto its top edge, so it reads as a note
// pinned to the page rather than one more panel among the prices. No shadow:
// the price list keeps the page's weight
import { inkStamp } from "../whatsNew/styles";

const closeButton =
  "tap grid size-9 place-items-center text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent focus-visible:outline-dashed";

export const dealsStyles = {
  strip: "relative border-2 border-dashed border-line bg-card pt-2.5 pb-2",
  // the sides: room on the right for the close button, where there is one
  pad: "pr-11 pl-4",
  padOpen: "px-4",
  // room above for the stamp, below for the page's next part (a page that
  // needs other room passes its own)
  space: "mt-4 mb-6",
  stamp: `${inkStamp} -top-[0.9rem] left-3 -rotate-3 text-[1.3rem] leading-none`,
  close: `${closeButton} absolute top-0.5 right-0.5`,
  list: "flex flex-col",
  deal: "flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-t border-dashed border-line-soft py-2 first:border-t-0",
  // on a phone the code and end date go under the sale, not beside it
  link: "tap min-w-0 flex-1 upto-520:basis-full text-[0.92rem] text-ink-soft underline decoration-line-soft underline-offset-3 hover:text-ink hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent focus-visible:outline-dashed",
  store: "font-semibold text-ink",
  // a coupon code, copied on a tap: set like a stamp label
  code: "tap border border-dashed border-line px-1.5 font-mono text-[0.8rem] tracking-[0.04em] uppercase hover:bg-accent-wash focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent focus-visible:outline-dashed",
  ends: "font-mono text-[0.75rem] text-muted",
  // All Deals' box: the rest of its sales, behind a quiet link
  more: "tap mt-0.5 mb-0.5 py-1 text-[0.82rem] font-medium text-ink underline decoration-accent decoration-2 underline-offset-3 hover:decoration-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent focus-visible:outline-dashed",

  // in the margin column, each sale on its own lines: level with the page's
  // top, with room under it for What's new's own stamp
  stripMargin: "mb-2",
  dealMargin: "flex-col items-start",
  linkMargin: "basis-auto text-[0.86rem]",

  // a phone's note above the bottom bar (toastBox): never on a laptop
  note: "from-721:hidden pr-1",
  noteStamp: `${inkStamp} -top-[0.85rem] left-3 -rotate-3 text-[1.15rem] leading-none`,
  noteText: "flex min-w-0 flex-col gap-0.5",
  noteLink:
    "tap min-w-0 text-[0.9rem] text-ink-soft underline decoration-line-soft underline-offset-3 hover:text-ink",
  noteClose: `${closeButton} shrink-0`,
} as const;
