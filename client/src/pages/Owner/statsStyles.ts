// Classes for the owner's stats page (Stats). Built on the
// look the owner's pages share (ownerStyles.ts)
import { ownerStyles as owner } from "./ownerStyles";

export const statsStyles = {
  page: "flex flex-col gap-5",
  sub: owner.sub,
  numbers:
    "grid grid-cols-4 gap-px border-[1.5px] border-line bg-line upto-520:grid-cols-2",
  number: owner.number,
  pair: "grid grid-cols-2 gap-5 upto-520:grid-cols-1",
  panel: owner.panel,
  title: owner.title,
  note: "text-[0.82rem] text-muted",

  // days as bars: the hovered or tapped one is named above
  chartHead: "flex items-baseline justify-between gap-3",
  chartSaid: "font-mono text-[0.8rem] text-ink-soft tabular-nums",
  bars: "flex h-24 items-stretch border-b-[1.5px] border-line-soft",
  // the whole column answers, not only the bar
  barColumn: "flex min-w-0 flex-1 items-end px-px",
  bar: "w-full rounded-t-[3px] bg-accent",
  barOther: "opacity-40",
  ends: "flex justify-between font-mono text-[0.75rem] text-muted",

  rows: "flex flex-col gap-2.5 text-[0.9rem]",
  twoColumns:
    "grid grid-cols-2 gap-x-10 gap-y-2.5 text-[0.9rem] upto-520:grid-cols-1",
  aside: "ml-2 text-[0.78rem] text-muted",
  row: "flex items-baseline justify-between gap-3",
  rowValue: "text-right font-mono text-[0.86rem] tabular-nums",
  track: "mt-1 h-1.5 bg-paper-2",
  fill: "h-full bg-accent",

  tableScroll: "relative -mx-4 overflow-x-auto px-4",
  table:
    "w-full border-collapse text-[0.88rem] whitespace-nowrap [&_td]:border-t [&_td]:border-line-soft [&_td]:py-2 [&_td]:pr-4 [&_th]:py-2 [&_th]:pr-4 [&_th]:text-left [&_th]:text-[0.78rem] [&_th]:font-semibold [&_th]:text-ink-soft",
  figure: "text-right! font-mono tabular-nums",
  figureHead: "text-right!",
  sort: "tap cursor-pointer font-semibold hover:text-ink",
  sorted:
    "text-ink underline decoration-accent decoration-2 underline-offset-4",
  none: "text-muted",
  name: "max-w-[14rem] overflow-hidden font-medium text-ellipsis",
  you: `${owner.chip} ml-2`,
};
