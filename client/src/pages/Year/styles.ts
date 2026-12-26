// Tailwind classes for Your year in manga: a page of manga panels that
// scrolls. The cards' colours are the stamp inks, light in both themes, so
// their lettering is always the stamp ink (dark), never the theme's ink.
// One column on every screen.
const panel =
  "printed relative flex flex-col gap-3 overflow-hidden border-[3px] border-[var(--stamp-ink)] p-6 text-[var(--stamp-ink)] shadow-[7px_7px_0_var(--hard-shadow)] data-[tilt=left]:-rotate-[0.6deg] data-[tilt=right]:rotate-[0.6deg] motion-reduce:rotate-0 upto-760:p-5";
const ink = "text-[var(--stamp-ink)]";
const paper = "bg-[#fbf8f0]";

export const yearStyles = {
  // a shared year: whose it is, back to their shelf
  sharedLead:
    "mx-auto max-w-[640px] text-[0.95rem] font-semibold text-ink-soft",
  page: "px-gutter mx-auto max-w-[1040px] py-10 upto-760:py-6",
  // one column on every screen, as a phone scrolls it: cards of different
  // heights side by side left holes on a laptop
  grid: "mx-auto mt-8 flex max-w-[640px] flex-col gap-8 upto-760:mt-5 upto-760:gap-6",
  card: panel,
  cardWide: `${panel} col-span-full`,
  big: "font-brand text-[clamp(4rem,11vw,6.5rem)] leading-[0.9] tracking-[0.02em]",
  small: "text-[0.98rem] leading-[1.45] opacity-85",
  // a heading in the lettering ("What kind of reader are you?")
  cardHeading:
    "font-brand text-[clamp(1.7rem,4vw,2.1rem)] leading-[1.05] tracking-[0.02em] uppercase",
  stamp: `inline-block self-start border-[2px] border-[var(--stamp-ink)] ${paper} px-1.5 font-brand text-[0.95rem] leading-[1.35] tracking-[0.04em] uppercase ${ink}`,
  stampBig: `inline-block self-start border-[2px] border-[var(--stamp-ink)] ${paper} px-2 py-0.5 font-brand text-[1.25rem] leading-[1.25] tracking-[0.04em] uppercase ${ink}`,
  sticker: `inline-block self-start rounded-[4px] border-[2px] border-[var(--stamp-ink)] bg-[var(--stamp-ink)] px-2.5 py-1 text-[0.95rem] font-semibold text-[#fbf8f0]`,
  narration: `self-start border-[1.5px] border-[var(--stamp-ink)] ${paper} px-2.5 py-1.5 font-display text-[1.02rem] leading-[1.4] italic ${ink}`,
  narrationSmall: `self-start border-[1.5px] border-[var(--stamp-ink)] ${paper} px-2 py-0.5 font-display text-[0.9rem] leading-[1.35] italic ${ink}`,
  statValue:
    "font-brand text-[clamp(2.4rem,6vw,3rem)] leading-none tracking-[0.02em]",
  statLabel: "mt-1 text-[0.85rem] font-semibold tracking-[0.04em] uppercase",
  stats: "flex flex-wrap items-end gap-x-7 gap-y-3",
  volTab:
    "absolute top-0 left-0 flex items-baseline gap-[0.15rem] bg-[var(--stamp-ink)] pt-[0.15rem] pr-[0.6rem] pb-[0.05rem] pl-1.5 font-brand text-[0.95rem] leading-none text-[#fbf8f0] [clip-path:polygon(0_0,100%_0,calc(100%-6px)_100%,0_100%)] [&_small]:text-[0.6rem] [&_small]:tracking-[0.08em] [&_small]:uppercase",
  bookCover:
    "relative block aspect-[2/3] shrink-0 overflow-hidden border-[2px] border-[var(--stamp-ink)] bg-card shadow-[2px_2px_0_var(--stamp-ink)] [&_img]:size-full [&_img]:object-cover",
  // covers drifting by: the strip runs to the card's edges
  strip: "relative -mx-6 overflow-hidden py-1 upto-760:-mx-5",
  // as wide as its covers (not the card): one lap of the drift is this
  // drifting: a resting mouse pauses it, and it can be dragged either way
  // (an up or down swipe still scrolls the page)
  stripMoving:
    "cursor-grab touch-pan-y select-none active:cursor-grabbing [&:hover>.year-drift]:[animation-play-state:paused] [&_img]:pointer-events-none",
  stripRow: "flex w-max gap-2.5 px-6 pr-3.5 upto-760:px-5",
  // the pile of spines and its words
  // (room above for Kenji, sat on top of a full pile)
  pileRow: "flex items-end gap-5 pt-5",
  pile: "relative flex flex-col gap-[2px]",
  spine:
    "block h-[0.8rem] rounded-[2px] border-[1.5px] border-[var(--stamp-ink)]",
  pileKenji: "absolute -top-10 right-0 w-11 rotate-[8deg]",
  addedLine: "pt-4 text-[1rem] leading-[1.6] font-semibold",
  addedNumber: "mr-1 font-brand text-[2.75rem] leading-none tracking-[0.02em]",
  // full sets
  fullRun: "flex flex-col gap-1.5",
  fullRunShelf: "relative flex items-end gap-3",
  fullRunSpines: "flex flex-1 items-end gap-[1.5px]",
  fullRunSpine: "block flex-1 rounded-[1px] border border-[var(--stamp-ink)]",
  fullRunStamp:
    "absolute top-1 right-1.5 -rotate-[8deg] rounded-[4px] border-[3px] border-accent bg-[#fbf8f0]/85 px-2 font-brand text-[1.25rem] leading-[1.6] tracking-[0.04em] text-accent uppercase",
  // the display case
  showcase:
    "relative flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]",
  // its own layer, so the spotlight can sit behind everything in it
  showcaseBook:
    "relative isolate flex w-full shrink-0 snap-center flex-col items-center pt-3",
  // behind the books and the caption, never over them
  spotlight:
    "absolute -z-10 top-0 left-1/2 size-[14rem] -translate-x-1/2 rounded-full bg-white/45",
  showcaseStack: "relative flex -rotate-2 items-end",
  showcaseBehind:
    "absolute block aspect-[2/3] w-[9.5rem] overflow-hidden border-[2px] border-[var(--stamp-ink)] opacity-90 [&_img]:size-full [&_img]:object-cover",
  showcaseSpine:
    "block h-[14.25rem] rounded-l-[3px] border-[2px] border-[var(--stamp-ink)] bg-[var(--stamp-ink)]",
  showcaseFront:
    "relative block aspect-[2/3] w-[9.5rem] overflow-hidden border-[2px] border-[var(--stamp-ink)] shadow-[4px_4px_0_var(--stamp-ink)] [&_img]:size-full [&_img]:object-cover",
  // a box set drawn as a box: the front cover, its inked top and side (an
  // SVG over it), the whole box casting the card's hard shadow
  box: "relative block [filter:drop-shadow(4px_4px_0_var(--stamp-ink))]",
  boxFront:
    "absolute block overflow-hidden bg-[#fbf8f0] [&_img]:size-full [&_img]:object-cover",
  boxLines: "pointer-events-none absolute inset-0 size-full overflow-visible",
  // a box set's own photo (a picture of the box on white), framed as a print
  boxPhoto:
    "relative block overflow-hidden border-[2px] border-[var(--stamp-ink)] bg-white p-1.5 shadow-[4px_4px_0_var(--stamp-ink)]",
  boxPhotoImage: "mx-auto block h-auto w-full object-contain",
  showcaseStamp: "absolute -top-3 -right-4",
  ledge: "block h-2.5 w-[min(100%,22rem)] rounded-[2px] bg-[var(--stamp-ink)]",
  showcaseCaption:
    "mt-2 flex flex-col items-center text-center [&_strong]:text-[1.05rem] [&_span]:text-[0.92rem]",
  // laptop only (a pointer that hovers): round arrows either side of the book
  showcaseArrow:
    "absolute top-[38%] hidden size-11 -translate-y-1/2 items-center justify-center rounded-full border-[2px] border-[var(--stamp-ink)] bg-[#fbf8f0] text-[var(--stamp-ink)] shadow-[3px_3px_0_var(--stamp-ink)] transition-transform hover:-translate-y-[55%] [@media(hover:hover)]:flex [&_svg]:size-5",
  showcaseDots: "mt-2 flex justify-center gap-1.5",
  showcaseDot:
    "size-2.5 rounded-full bg-[var(--stamp-ink)] opacity-25 data-[on]:opacity-100",
  // the collector card: a trading card with their title on it
  tradingCard: `${paper} -rotate-[1.5deg] overflow-hidden rounded-[10px] border-[3px] border-[var(--stamp-ink)] motion-reduce:rotate-0`,
  tradingName:
    "flex items-center justify-between gap-3 bg-[var(--stamp-ink)] px-3 py-1.5 text-[#fbf8f0]",
  tradingTitle:
    "min-w-0 truncate font-brand text-[clamp(1.4rem,4vw,1.9rem)] leading-[1.15] tracking-[0.02em] uppercase",
  tradingYear: "font-brand text-[0.95rem]",
  // speed lines bursting from behind the covers, as on the share picture
  // (and the deals page's empty panel): drawn under the covers, not over
  tradingArt:
    "relative isolate flex h-[11rem] items-center justify-center overflow-hidden border-b-[3px] border-[var(--stamp-ink)] bg-[#e9e1cf] before:absolute before:inset-0 before:-z-10 before:bg-[repeating-conic-gradient(from_0deg_at_50%_50%,#b9ab90_0deg_2deg,transparent_2deg_10deg)] before:opacity-60 upto-560:h-[9.5rem]",
  tradingCover:
    "relative -mx-2 block aspect-[2/3] h-[88%] overflow-hidden border-[2px] border-[var(--stamp-ink)] bg-card [&_img]:size-full [&_img]:object-cover nth-1:-rotate-[7deg] nth-2:z-10 nth-2:-translate-y-1 nth-3:rotate-[7deg]",
  tradingLine: "px-3 py-2.5 font-display text-[1.02rem] leading-[1.45] italic",
  // how the year started
  started: "flex items-center justify-center gap-3",
  firstBook: `flex min-w-0 items-center gap-3 rounded-[6px] border-[2px] border-[var(--stamp-ink)] bg-[var(--stamp-ink)] py-2 pr-2 pl-3 text-[#fbf8f0] rotate-[1.5deg]`,
  firstTitle:
    "font-brand text-[1.15rem] leading-[1.15] tracking-[0.02em] uppercase",
  streak:
    "shrink-0 -rotate-2 rounded-[6px] border-[2px] border-[var(--stamp-ink)] bg-[var(--stamp-ink)] px-3 py-2 text-[#fbf8f0]",
  streakDays: "block font-brand text-[1.6rem] leading-[1.1]",
  // the share card
  shareRow: "flex items-start gap-5 upto-560:gap-3.5",
  shareThumb:
    "block w-[6.5rem] shrink-0 upto-560:w-[5rem] -rotate-[4deg] border-[2px] border-[var(--stamp-ink)] bg-white shadow-[3px_3px_0_var(--stamp-ink)]",
  shareTitle:
    "font-brand text-[1.7rem] leading-[1.1] tracking-[0.02em] uppercase",
  // one row, Preview then Share, on every screen
  shareButtons:
    "mt-1 flex gap-2 [&_.btn]:px-3.5 [&_.btn]:whitespace-nowrap upto-560:[&_.btn]:min-h-0 upto-560:[&_.btn]:px-3 upto-560:[&_.btn]:py-2 upto-560:[&_.btn]:text-[0.9rem]",
  outlineButton:
    "btn border-[1.5px] border-[var(--stamp-ink)] bg-transparent text-[var(--stamp-ink)]",
  // Preview: the whole cover on a dark backdrop, Close and Share the same size
  // the whole screen, never scrolling: the cover fits above its buttons
  previewDialog:
    "fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-transparent p-0 backdrop:bg-black/90 open:flex open:flex-col open:items-center open:justify-center open:gap-5",
  previewImage:
    "block h-auto max-h-[calc(100dvh-8rem)] w-auto max-w-[min(26rem,calc(100vw-3rem))] rounded-[4px]",
  previewButtons: "flex w-[min(26rem,calc(100vw-3rem))] gap-3",
  previewClose:
    "btn flex-1 border-[1.5px] border-white bg-transparent text-white",
  // the two ways to share: a sheet from the foot of a phone, a box on a laptop
  sheetDialog:
    "m-auto w-[min(30rem,100vw)] rounded-[14px] border-[3px] border-line bg-paper p-5 text-ink backdrop:bg-black/60 upto-560:mb-0 upto-560:rounded-b-none",
  sheetTitle:
    "mb-3 font-brand text-[1.7rem] leading-[1.1] tracking-[0.02em] uppercase",
  sharePanel:
    "relative flex flex-1 cursor-pointer flex-col items-center gap-2 rounded-[8px] border-[2px] border-[var(--stamp-ink)] px-3 pt-5 pb-3 text-center text-[var(--stamp-ink)] transition-transform hover:-translate-y-0.5",
  sharePanelTitle:
    "pt-1 font-brand text-[1.2rem] leading-[1.15] tracking-[0.02em] uppercase",
  sharePanelLine: "font-display text-[0.85rem] leading-[1.3] italic",
  miniCard:
    "flex h-[1.9rem] flex-col justify-center gap-1 rounded-[4px] border-[1.5px] border-[var(--stamp-ink)] px-1.5",
} as const;
