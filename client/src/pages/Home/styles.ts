// Tailwind classes for the shelf page (Home): the signed-in shelf, its
// empty states, and the guest landing (a manga page of three panels).

// one side of the New tab's volumes / chapters switch
const releaseKind =
  "min-h-11 px-4 font-brand text-[1.15rem] tracking-[1px] whitespace-nowrap transition-colors duration-150 ease-[ease] not-first:border-l-2 not-first:border-line upto-520:flex-1 upto-520:px-2 upto-520:text-[1.05rem]";

// one manga panel of the guest landing
const panel =
  "relative flex flex-col border-3 border-line bg-paper animate-panel-open motion-reduce:animate-none";

export const homeStyles = {
  // ---------- shelf ----------
  // on phones the title and the add button share one row, so manga comes sooner
  // with the bottom bar saying where you are, there's no title to show on small
  // screens, and adding moves to a button within reach of a thumb
  pageHead:
    "mb-7 flex flex-wrap items-center justify-between gap-4 upto-720:mb-0",
  pageActions:
    "flex flex-wrap items-center justify-end gap-x-5 gap-y-2 upto-720:hidden",
  importLink:
    "tap text-[0.9rem] font-medium text-ink-soft underline decoration-line-soft underline-offset-3 hover:text-ink hover:decoration-current",
  pageTitle:
    "font-brand text-[clamp(2.4rem,5.5vw,3.4rem)] leading-none font-normal tracking-[0.02em] uppercase upto-720:sr-only",
  // room for the add button, so it can't sit on the last row's Hide
  library: "upto-720:pb-23",
  // a flat red disc fixed above the bottom bar, with a paper edge so it keeps its
  // shape over dark covers. Gone while typing, and while a note is in its place
  addButton:
    "fixed right-4 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-15 hidden size-12 place-items-center rounded-full border-2 border-paper bg-accent text-on-accent transition-[background-color,translate,opacity] duration-200 ease-ink hover:bg-accent-hover motion-reduce:transition-none upto-720:grid [body:has(input:focus,textarea:focus,select:focus,[data-over-add-button])_&]:hidden! [&_svg]:size-6",
  // scrolling down the shelf: off past the right edge, out of the way
  addButtonAway: "pointer-events-none translate-x-24 opacity-0",
  hiddenHeading:
    "font-brand text-[1.3rem] leading-none font-normal tracking-[0.02em] uppercase",
  // the New tab: the shelf's grid on big screens, rows on small ones so more of
  // the news fits on a screen
  newGrid:
    "grid grid-cols-[repeat(auto-fill,minmax(136px,1fr))] gap-x-5 gap-y-8 upto-720:grid-cols-[minmax(0,1fr)] upto-720:gap-0 upto-720:border-t-[1.5px] upto-720:border-line",
  classContainer:
    "grid grid-cols-[repeat(auto-fill,minmax(136px,1fr))] gap-x-5 gap-y-8 upto-520:grid-cols-2 upto-520:gap-x-4 upto-520:gap-y-7",
  pagerBottom: "mt-10",
  // a pile's page on phones: more of it, rather than the next page
  showMore:
    "tap flex w-full flex-col items-center gap-0.5 border-2 border-line bg-card py-3 text-[0.95rem] font-semibold shadow-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent focus-visible:outline-dashed",
  showMoreCount: "font-mono text-[0.72rem] font-normal text-muted",
  // "Hide" sits under the card rather than in it: the card is one big link
  // (a label in Select, sized the same)
  cardWithSeen:
    "flex min-w-0 flex-col items-start [&>:is(a,label)]:w-full [&>:is(a,label)]:flex-1",
  // anyone who chose rows in settings: one manga per row at every size
  // on paper: the page's background art shows around the list, never behind
  // the words of a row
  rowsGrid:
    "grid grid-cols-[minmax(0,1fr)] border-t-[1.5px] border-line bg-paper",
  cardRowAlways:
    "flex min-w-0 flex-row items-stretch border-b-[1.5px] border-line-soft [&>:is(a,label)]:min-w-0 [&>:is(a,label)]:flex-1",
  seenBtnRow:
    "tap inline-flex min-w-16 shrink-0 items-center justify-center gap-1 px-2 text-[0.85rem] font-medium text-ink-soft underline decoration-line-soft underline-offset-3 transition-colors duration-120 ease-[ease] hover:text-accent hover:decoration-accent [&_svg]:size-3.5",
  // the same card as a row, on the New tab on small screens
  cardAsRow:
    "flex min-w-0 flex-col items-start [&>:is(a,label)]:w-full [&>:is(a,label)]:flex-1 upto-720:flex-row upto-720:items-stretch upto-720:border-b-[1.5px] upto-720:border-line-soft upto-720:[&>:is(a,label)]:w-auto upto-720:[&>:is(a,label)]:min-w-0",
  seenBtn:
    "tap mt-2 inline-flex shrink-0 items-center gap-1 py-1 upto-720:mt-0 upto-720:min-w-16 upto-720:justify-center upto-720:px-2 text-[0.85rem] font-medium text-ink-soft underline decoration-line-soft underline-offset-3 transition-colors duration-120 ease-[ease] hover:text-accent hover:decoration-accent [&_svg]:size-3.5",
  // above the phones' bottom bar
  seenNote:
    "app-above-bar app-snackbar fixed inset-x-0 bottom-6 z-15 mx-auto flex w-fit max-w-[min(30rem,calc(100vw-2rem))] animate-drop items-center gap-4 rounded-ink border-[2.5px] border-line bg-card px-4 py-3 text-[0.95rem] text-ink shadow-ink motion-reduce:animate-none upto-720:bottom-[calc(4.5rem+env(safe-area-inset-bottom))]",
  seenName: "min-w-0 truncate",
  // Select: a slim row over the cards, and the bar that acts on what's ticked
  gridTools:
    "mb-5 flex min-w-0 items-center gap-4 empty:hidden [&>nav]:my-0 [&>nav]:flex-1",
  // the select bar, with the "Moved… · Undo" note stacked above it
  selectDock:
    "app-above-bar fixed inset-x-0 bottom-6 z-15 mx-auto flex w-fit max-w-[calc(100vw-1.5rem)] flex-col items-center gap-2.5 upto-720:bottom-[calc(4.5rem+env(safe-area-inset-bottom))]",
  selectBar:
    "flex w-full animate-drop flex-wrap items-center gap-x-4 gap-y-2 upto-520:gap-x-3 upto-520:px-3 [@media(max-width:360px)]:gap-x-2.5 rounded-ink border-[2.5px] border-line bg-card px-4 py-3 text-[0.95rem] text-ink shadow-ink motion-reduce:animate-none",
  // the note in the dock: the seen note's look, without its own spot
  dockNote:
    "flex w-fit max-w-full animate-drop items-center gap-4 rounded-ink border-[2.5px] border-line bg-card px-4 py-3 text-[0.95rem] text-ink shadow-ink motion-reduce:animate-none",
  // over the "Deleted · Undo" note, which takes its place at the bottom
  selectBarRaised:
    "bottom-24! upto-720:bottom-[calc(9.5rem+env(safe-area-inset-bottom))]!",
  // count and ticking on one side, what to do on the other: two lines on phones
  selectGroup:
    "flex items-center gap-x-4 upto-520:gap-x-3 [@media(max-width:360px)]:gap-x-2.5 upto-520:w-full upto-520:justify-between",
  // Move to and Delete together, Done at the far end on phones
  selectActions:
    "flex items-center gap-x-4 upto-520:w-full upto-520:gap-x-2.5 upto-520:[&>button:last-child]:ml-auto",
  selectMove:
    "btn btn-secondary btn-sm inline-flex items-center gap-1 aria-expanded:bg-paper-2",
  // opens upward: the bar is at the bottom of the screen
  moveMenu:
    "absolute bottom-full left-0 mb-2 flex min-w-36 flex-col rounded-ink border-[2.5px] border-line bg-card py-1 shadow-ink",
  moveItem:
    "tap px-4 py-2 text-left text-[0.95rem] font-medium text-ink hover:bg-paper-2 focus-visible:bg-paper-2 disabled:text-muted disabled:hover:bg-transparent",
  selectCount: "font-medium tabular-nums",
  selectLink:
    "tap min-h-9 font-medium text-ink-soft underline decoration-line-soft underline-offset-3 hover:text-ink hover:decoration-current",
  selectDelete: "btn btn-danger btn-sm",
  selectDone:
    "tap grid min-h-9 min-w-9 place-items-center font-medium text-ink-soft underline decoration-line-soft underline-offset-3 hover:text-ink hover:decoration-current",
  // "Delete 12 series?"
  confirm:
    "m-auto w-[min(26rem,calc(100vw-2rem))] rounded-ink border-[2.5px] border-line bg-card p-0 text-ink shadow-ink-lg backdrop:bg-[rgba(20,14,8,0.55)]",
  confirmBox: "p-5",
  confirmTitle:
    "font-brand text-[1.6rem] leading-[1.1] font-normal tracking-[0.02em] uppercase",
  confirmNames:
    "mt-3 border-y-[1.5px] border-dashed border-line-soft py-2 text-[0.95rem]",
  confirmName: "truncate py-0.5 font-medium",
  confirmMore: "py-0.5 text-ink-soft",
  confirmBody: "mt-3 text-[0.92rem] leading-[1.5] text-ink-soft",
  confirmError: "mt-3 text-[0.9rem] font-medium text-accent",
  confirmActions: "mt-5 flex flex-wrap items-center justify-end gap-3",
  seenUndo:
    "tap shrink-0 font-medium text-ink underline decoration-accent decoration-2 underline-offset-3",
  // the New tab's own switch: new volumes or new chapters, one at a time
  releaseTools:
    "mb-7 flex flex-wrap items-center justify-between gap-x-6 gap-y-2",
  releaseKinds:
    "flex overflow-hidden rounded-ink border-2 border-line upto-520:w-full",
  releaseKind: `${releaseKind} bg-card text-ink-soft hover:text-ink`,
  // nothing new of this kind: still there to pick, but it reads as empty
  releaseKindEmpty: `${releaseKind} bg-card text-muted opacity-70 hover:text-ink hover:opacity-100`,
  releaseKindActive: `${releaseKind} bg-accent text-on-accent`,
  releaseKindCount: "ml-1 font-mono text-[0.78rem] tracking-normal",
  // side info: it should read as a footnote to the switch, not compete with it
  // quiet, an aside rather than a heading
  releaseNote: "text-[0.78rem] text-muted",
  releaseAside: "flex flex-1 flex-wrap items-center gap-x-5 gap-y-1",
  // together at the far right of the row
  // wraps rather than running off a small phone
  // How this works and Hidden at the left, Hide all at the right
  releaseLinksRow:
    "-mt-3 mb-5 flex flex-wrap items-center justify-between gap-x-5 gap-y-1",
  releaseLinks: "flex flex-wrap items-center gap-x-5 gap-y-1",
  // "How New works": a tilted "?" stamp and a quiet label
  helpLink:
    "tap group/help inline-flex items-center gap-2 text-[0.84rem] font-medium text-ink-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent focus-visible:outline-dashed",
  helpMark:
    "grid size-6 -rotate-6 place-items-center rounded-full border-[1.5px] border-line bg-accent font-brand text-[0.95rem] leading-none text-on-accent shadow-[1.5px_1.5px_0_var(--hard-shadow)] transition-transform duration-150 ease-ink group-hover/help:rotate-0",
  // a bulk action, so it doesn't look like the links beside it
  hideAll:
    "tap inline-flex items-center border-[1.5px] border-line bg-card px-2.5 py-1 text-[0.82rem] font-semibold text-ink shadow-[2px_2px_0_var(--hard-shadow)] transition-[translate,box-shadow] duration-150 ease-ink hover:-translate-px hover:shadow-[3px_3px_0_var(--hard-shadow)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent focus-visible:outline-dashed",
  hiddenToggle:
    "tap text-[0.85rem] font-medium text-ink underline decoration-accent decoration-2 underline-offset-3",
  // the list of volumes to get. A sheet at the bottom on phones
  modal:
    "m-auto max-h-[80dvh] w-[min(30rem,calc(100vw-2rem))] flex-col rounded-ink border-[2.5px] border-line bg-card text-ink shadow-ink-lg open:flex backdrop:bg-[rgba(20,14,8,0.55)] upto-720:mt-auto upto-720:mb-0 upto-720:max-h-[85dvh] upto-720:w-screen upto-720:max-w-none upto-720:rounded-b-none upto-720:border-x-0 upto-720:border-b-0",
  modalHead:
    "flex items-start justify-between gap-4 border-b-[1.5px] border-line px-5 pt-4 pb-3",
  modalTitle:
    "font-brand text-[1.5rem] leading-[1.1] font-normal tracking-[0.02em] text-balance uppercase",
  // Close is at the bottom on phones, where a thumb can reach it
  modalClose:
    "tap shrink-0 py-1 text-[0.9rem] font-medium text-ink-soft underline decoration-line-soft underline-offset-3 hover:text-ink upto-720:hidden",
  modalFoot: "hidden border-t-[1.5px] border-line p-3 upto-720:block",
  // where they are, in line with the rows: over them on a laptop, under
  // them on a phone (what they have, then what's next, going up)
  // where they are, as a bookmark in the stack: a red edge, a small red
  // word, their place in bold
  modalYours:
    "my-3 flex shrink-0 overflow-hidden rounded-[4px] bg-accent-wash before:w-[5px] before:shrink-0 before:bg-accent",
  modalMark: "flex flex-col gap-0.5 px-3 py-2.5",
  modalMarkWord:
    "font-brand text-[0.8rem] leading-none tracking-[0.04em] text-accent uppercase",
  modalMarkText: "font-semibold text-ink",
  // the chapters out that no volume holds yet: the bookmark's shape, but
  // dashed and quiet
  modalOut:
    "my-3 flex shrink-0 flex-col gap-0.5 rounded-[4px] border-[1.5px] border-dashed border-line-soft px-3 py-2.5",
  // a row's stamps, big enough to read at a glance: the one to read next
  // in red with a sticker's shadow, theirs in solid ink
  modalStamps: "flex shrink-0 items-center gap-1.5",
  modalStamp:
    "rounded-[3px] border-2 border-line bg-ink px-1.5 font-brand text-[0.85rem] leading-[1.35] tracking-[0.5px] text-paper uppercase",
  modalStampNext:
    "rounded-[3px] border-2 border-line bg-accent px-1.5 font-brand text-[0.85rem] leading-[1.35] tracking-[0.5px] text-on-accent uppercase shadow-[2px_2px_0_var(--line)]",
  // a book's chapters, first in a Chapters row ("Ch. 61–63 · Vol. 11"),
  // then the book in a softer ink
  modalChapters: "font-semibold text-ink tabular-nums",
  modalBook: "font-medium text-ink-soft",
  // On phones the rows stack up from the bottom, the first one lowest, so
  // the next volume is under a thumb and the rest go up from it in order
  modalRows:
    "min-h-0 flex-1 overflow-y-auto px-5 pb-3 upto-720:flex upto-720:flex-col-reverse upto-720:pb-0",
  // (stacked from the bottom, the dashed line between two rows is the top
  // of the lower one)
  modalRow:
    "flex min-h-12 shrink-0 items-center justify-between gap-4 border-b border-dashed border-line-soft last:border-b-0 upto-720:border-t upto-720:border-b-0 upto-720:last:border-t-0",
  modalName: "font-medium",
  // a row that is one link, edge to edge: the volume, and where it leads
  modalRowLink:
    "tap group/row flex min-h-12 flex-1 items-center justify-between gap-4 font-medium",
  modalRowGo:
    "text-[0.85rem] font-normal text-ink-soft underline decoration-line-soft underline-offset-3 group-hover/row:text-accent group-hover/row:decoration-accent",
  // an In Japan row: its volume, its stores under it when open (the
  // dashed lines as a modalRow's)
  modalJapanRow:
    "flex shrink-0 flex-col border-b border-dashed border-line-soft last:border-b-0 upto-720:border-t upto-720:border-b-0 upto-720:last:border-t-0",
  // an In Japan row's stores, under its volume: tucked in behind a quiet
  // rule, so they read as that volume's (JapanStoreRows)
  modalStores: "mb-2 ml-1 border-l-2 border-line-soft pl-3",
  modalStore:
    "flex min-h-11 items-center border-b border-dotted border-line-soft last:border-b-0",
  modalStoresWait:
    "mb-2 ml-1 border-l-2 border-line-soft py-2.5 pl-3 text-ink-soft",
  // the check's progress, a thin ink line with a small label
  checkBar: "h-[3px] w-full overflow-hidden rounded-full bg-line-soft",
  checkBarFill:
    "h-full bg-ink transition-[width] duration-300 ease-ink motion-reduce:transition-none",
  checkText: "text-[0.85rem] text-ink-soft",
  checkAside: "mt-1 block text-pretty",
  checkInline: "mb-5 flex flex-col gap-1.5",
  // the New tab's quiet "Checked 2 h ago", under everything
  checkedFoot: "mt-10 text-center font-mono text-[0.75rem] text-muted",
  // under the bar: how far the check is, and Hide all on the right
  checkCentre:
    "mx-auto flex min-h-[34dvh] max-w-[300px] flex-col items-center justify-center gap-2.5 text-center",
  checkTitle: "font-display text-[1.25rem] text-ink-soft",
  // nothing new: a little inked panel, tilted like it was stuck on the page
  nothingNew:
    "mx-auto my-12 max-w-[440px] -rotate-1 rounded-ink border-[2.5px] border-line bg-card px-8 pt-8 pb-3 text-center shadow-ink-lg motion-reduce:rotate-0 upto-520:mx-0 upto-520:rotate-0",
  nothingNewTitle:
    "font-brand text-[1.9rem] leading-[1.1] tracking-[1px] text-balance",
  skeletonTitle: "mb-10 h-[46px] w-60",
  // the shelf's bar (its filter, search, sort and Select) and its pages,
  // while it loads (LibrarySkeleton)
  skeletonBar:
    "mb-5 flex items-center justify-between border-b-[1.5px] border-line pb-4",
  skeletonPager: "mb-6 flex gap-2",

  // ---------- empty states ----------
  // the empty shelf (ShelfStates EmptyShelf): a new collector's first look.
  // A page of the paper with an ink border, the ways to fill it best first
  emptyShelf:
    "mx-auto my-10 flex max-w-[480px] flex-col items-center border-3 border-line bg-paper px-8 py-9 text-center shadow-ink upto-720:mx-1 upto-720:my-6 upto-720:px-5 upto-720:py-7",
  emptyShelfTitle:
    "mt-3 font-brand text-[clamp(2.1rem,6vw,2.8rem)] leading-none tracking-[0.02em] uppercase",
  emptyWays: "mt-7 flex w-full max-w-[340px] flex-col gap-5",
  emptyWay: "flex flex-col items-stretch gap-1.5",
  emptyHint: "font-mono text-[0.78rem] leading-snug text-muted",
  emptyTour:
    "mt-8 flex w-full max-w-[340px] flex-col items-center gap-2 border-t border-dashed border-line-soft pt-6",
  emptyTourAsk: "font-display text-[1.05rem] font-semibold",
  emptyState:
    "mx-auto my-12 max-w-[440px] rounded-ink border-[1.5px] border-dashed border-line-soft px-8 py-9 text-center",
  emptyTitle: "font-display text-[1.6rem] font-semibold",
  emptyBody: "mt-2 mb-6 text-ink-soft",
  // a far-behind reader's series, one a line, where each stands
  farBehindList:
    "mt-2 flex flex-col gap-1 text-ink-soft [&_b]:font-semibold [&_b]:text-ink",

  // ---------- guest landing ----------
  guestContainer:
    "grid grid-cols-[1fr_1.05fr] items-center gap-[clamp(2.5rem,6vw,4.5rem)] py-[clamp(0rem,4vw,2.5rem)] upto-860:grid-cols-[minmax(0,1fr)]",
  guestCopy: "min-w-0",
  guestSub: "mt-5 max-w-[32ch] text-[1.15rem] leading-[1.45] text-ink-soft",
  guestTitle:
    "font-brand text-[clamp(3rem,7.4vw,5.6rem)] leading-[0.92] font-normal tracking-[0.01em] text-balance uppercase",
  // the hit word gets an ink stamp, like a panel's punchline
  titleHit: "inline-block -rotate-[2.5deg] bg-ink px-[0.12em] text-paper",
  guestActions: "mt-8 flex flex-wrap items-center gap-4",
  // the collector's tour, quieter than the demo button above it
  // "Already have a shelf? Sign in", under the two buttons
  guestSignIn: "mt-4",
  // a manga page: white gutters, inked panel borders, slightly askew
  page: "grid rotate-1 grid-cols-[1fr_1fr] gap-3 border-[1.5px] border-line-soft bg-card p-3 upto-860:mx-auto upto-860:w-full upto-860:max-w-[520px] upto-520:rotate-0 upto-520:gap-[9px] upto-520:p-[9px] [&>li:nth-child(2)]:[animation-delay:0.12s] [&>li:nth-child(3)]:[animation-delay:0.24s] [&>li:nth-child(4)]:[animation-delay:0.36s]",
  panel: `${panel} min-h-[150px]`,
  panelWide: `${panel} col-span-full min-h-[170px]`,
  art: "grid flex-1 place-items-center overflow-hidden",
  // focus lines radiating from the middle of the panel
  speed:
    "bg-[radial-gradient(circle_at_50%_50%,var(--paper)_0_26%,transparent_62%),repeating-conic-gradient(from_0deg_at_50%_50%,var(--line)_0deg_0.7deg,transparent_0.7deg_6deg)]",
  // screentone
  tone: "bg-[radial-gradient(var(--dots-strong)_1.3px,transparent_1.6px)] bg-size-[7px_7px]",
  bigCh:
    "relative bg-paper px-[0.25em] py-[0.05em] font-brand text-[clamp(3.6rem,8vw,5rem)] leading-none tracking-[0.02em] text-ink [&_small]:mr-[0.1em] [&_small]:text-[0.45em] [&_small]:text-muted",
  panelStars:
    "flex gap-0.5 bg-paper px-2 py-[0.35rem] text-star [&_svg]:size-[26px]",
  // three blank volumes, as if the covers were still loading in
  covers:
    "flex items-end [&>span]:grid [&>span]:aspect-2/3 [&>span]:w-[46px] [&>span]:[place-items:end_center] [&>span]:border-2 [&>span]:border-line [&>span]:bg-card [&>span]:pb-1.5 [&>span]:font-mono [&>span]:text-[0.6rem] [&>span]:text-muted [&>span+span]:-ml-2.5 [&>span:nth-child(1)]:-rotate-8 [&>span:nth-child(2)]:relative [&>span:nth-child(2)]:z-1 [&>span:nth-child(2)]:w-[54px] [&>span:nth-child(2)]:-translate-y-1 [&>span:nth-child(3)]:rotate-7",
  // sound effects break out of the panel border, as they do on the page
  sfx: "pointer-events-none absolute z-1 font-brand leading-none tracking-[0.03em] text-card uppercase [-webkit-text-stroke:1.5px_var(--line)] [paint-order:stroke_fill] [text-shadow:2px_2px_0_var(--line)]",
  sfxA: "-top-4 right-3.5 -rotate-8 text-[2.2rem] upto-520:text-[1.8rem]",
  sfxB: "-top-3.5 left-2 -rotate-12 text-[1.9rem] upto-520:text-[1.5rem]",
  sfxC: "-top-3.5 right-1.5 rotate-9 text-[1.9rem] upto-520:text-[1.5rem]",
  sfxD: "-top-4 left-3 -rotate-6 text-[2.2rem] upto-520:text-[1.8rem]",
  // narration box along the panel's bottom edge
  caption:
    "border-t-3 border-line bg-card px-[0.7rem] py-[0.45rem] font-letter text-[0.85rem] leading-[1.25] font-bold tracking-[0.02em] uppercase",
} as const;
