// Classes the owner's pages share (Owner.tsx is their frame)
const chip =
  "border-[1.5px] px-[0.4rem] pt-[0.22rem] pb-[0.16rem] font-mono text-[0.7rem] font-medium tracking-[0.06em] uppercase";

export const ownerStyles = {
  page: "flex max-w-[45rem] flex-col gap-4",
  sub: "max-w-[60ch] text-[0.9rem] text-ink-soft",
  list: "flex flex-col gap-[0.9rem]",
  item: "border-[1.5px] border-line bg-card px-4 py-[0.9rem]",
  meta: "flex flex-wrap items-center gap-x-[0.9rem] gap-y-1 text-[0.86rem] text-ink-soft [&_b]:font-semibold [&_b]:text-ink",
  chip: `${chip} border-line bg-paper text-ink`,
  chipHot: `${chip} border-accent bg-accent text-on-accent`,
  // someone on the team (owner, moderator, viewer): solid ink, never the
  // accent, which means trouble (suspended, deleting, overdue)
  chipTeam: `${chip} border-ink bg-ink text-paper`,
  // a link that looks like a label: a recent item, a search result
  chipLink:
    "tap inline-flex min-h-9 items-center border-[1.5px] border-line-soft bg-card px-3 text-[0.88rem] text-ink hover:border-line",
  // a key on the keyboard, in a shortcut guide
  key: "inline-block min-w-[1.4em] border-[1.5px] border-line bg-card px-1 text-center font-mono text-[0.75rem] leading-[1.3] text-ink",
  when: "font-mono text-[0.8rem] text-muted",
  text: "mt-[0.4rem] max-w-[62ch] whitespace-pre-line [overflow-wrap:anywhere]",
  // (on a phone the row's own buttons share the width; one inside a form's
  // wrapper keeps its height)
  actions: "mt-3 flex flex-wrap items-center gap-3 upto-520:[&>.btn]:flex-1",
  link: "tap text-[0.84rem] text-ink-soft underline decoration-line-soft underline-offset-3 hover:text-ink",
  problem: "mt-2 text-[0.88rem] font-medium text-accent-ink",

  // the site's numbers, above the list: three across, two on a phone. Each
  // is drawn as the Volumes tab's totals are (volumesStyles.total*)
  numbers:
    "grid grid-cols-3 gap-px border-[1.5px] border-line bg-line upto-520:grid-cols-2",
  number: "flex flex-col gap-1 bg-card px-4 py-3",

  // the frame: the area's tabs above whichever page is open
  frame: "prices-page flex max-w-[60rem] flex-col gap-6",
  // one group's tabs: a few, so they wrap to a second line on a phone
  // rather than hide off the side
  tabs: "flex flex-wrap gap-x-6 gap-y-1 border-b-[1.5px] border-line upto-520:gap-x-4",
  // the three groups of tabs (Work, Content, Site), lettered like the site's
  // titles; the open one is filled in ink
  groups: "flex flex-wrap items-center gap-2 pb-2",
  group:
    "tap flex min-h-10 items-center gap-1.5 border-[1.5px] border-line px-3 font-brand text-[1.05rem] tracking-[0.06em] uppercase text-ink-soft hover:text-ink",
  groupOn: "bg-ink text-paper! hover:text-paper",
  tab: "tap -mb-[1.5px] flex min-h-11 items-center gap-1.5 border-b-[3px] border-transparent font-medium whitespace-nowrap text-ink-soft hover:text-ink upto-520:text-[0.92rem]",
  tabOn: "border-accent! text-ink!",
  // how many are waiting
  badge:
    "bg-accent px-[0.35rem] pt-[0.12rem] pb-[0.08rem] font-mono text-[0.72rem] leading-none text-on-accent",

  // a bordered box with a lettered title
  panel:
    "flex min-w-0 flex-col gap-3 border-[1.5px] border-line bg-card px-4 py-[0.9rem]",
  title: "font-brand text-[1.35rem] leading-none tracking-[0.04em] uppercase",
  note: "text-[0.82rem] text-muted",
  pair: "grid grid-cols-2 items-start gap-5 upto-720:grid-cols-1",

  // a list of links, each row its own tap
  rows: "flex flex-col [&>li]:border-t [&>li]:border-line-soft [&>li:first-child]:border-t-0",
  rowLink:
    "tap flex min-h-11 items-center justify-between gap-3 py-1.5 hover:text-accent-ink",
  row: "flex min-h-11 items-center justify-between gap-3 py-1.5",
  rowName: "font-medium",
  rowWhat: "block text-[0.82rem] text-muted",

  // one choice of a few (a queue, a filter)
  choices: "flex flex-wrap gap-2",
  choice:
    "flex min-h-9 cursor-pointer items-center border-[1.5px] px-3 text-[0.86rem] font-medium pointer-coarse:min-h-11",
  choiceOff: "border-line-soft text-ink-soft hover:border-line",
  // chosen: ink, as the open group is (the accent means trouble)
  choiceOn: "border-line bg-ink text-paper",

  // a command on its own line, whole: smaller on a phone so it fits
  command:
    "relative block overflow-x-auto bg-paper px-2 py-1.5 font-mono text-[0.8rem] whitespace-nowrap upto-520:text-[0.7rem]",
  script:
    "flex flex-col gap-1.5 border-t border-line-soft py-3 first:border-t-0 first:pt-0 last:pb-0",
  copies: "flex flex-wrap gap-2",
};
