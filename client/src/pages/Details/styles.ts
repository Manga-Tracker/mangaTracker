// Tailwind classes for one manga's page (Details) and its buy box (BuyStrip).
// Every manga gets the same two columns whatever it has to show: cover and Buy it
// on the left, everything else on the right. Phones (upto-720) unpack both columns
// into one list: a small cover beside the title, the red bar, your copy, then
// Buy it. The DOM follows the laptop's reading order, and `order` does the rest.

// a small ink tag under the title (status, genre)
// the ink cross that closes something from its top-right corner: small to
// see, with a thumb-sized landing area around it. The rating ticket's and
// the red release bar's, each with its own colour
const cornerCross =
  "absolute top-0.5 right-0.5 grid size-7 place-items-center transition-[color,transform] duration-150 ease-ink before:absolute before:-inset-2 before:content-[''] active:scale-90 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-dashed";

// a word with no spaces (a 100-letter genre) breaks rather than widening the page
const tag =
  "max-w-full wrap-anywhere rounded-[2px] border-[1.5px] px-[0.55rem] py-[0.12rem] text-[0.8rem] font-medium";

// the shape shared by the buy tickets and the "caught up" note
const ticket =
  "flex min-h-10 items-baseline gap-[0.45rem] rounded-ink border-[1.5px] px-3 py-[0.45rem] text-[0.92rem]";

export const detailsStyles = {
  // the way back and, just after adding a series, the next one opposite it.
  // The button is taller than the words: it grows into the space around them,
  // so the page below sits where it always does. (No margin of the row's own:
  // in the app the way back is hidden, and the row takes no space)
  topRow: "flow-root",
  addAnother: "btn btn-secondary float-right mt-[-9px] mb-[19px]",
  backLink:
    "tap mb-8 inline-block text-[0.9rem] text-muted underline-offset-3 hover:text-ink hover:underline",

  layout:
    "grid grid-cols-[240px_minmax(0,1fr)] items-start gap-x-[clamp(2rem,4vw,3rem)] upto-980:grid-cols-[200px_minmax(0,1fr)] upto-720:grid-cols-[90px_minmax(0,1fr)] upto-720:gap-x-3.5 upto-720:gap-y-4",
  main: "col-start-2 row-start-1 flex min-w-0 flex-col gap-4 upto-720:contents",
  side: "col-start-1 row-start-1 flex min-w-0 flex-col gap-[1.4rem] upto-720:contents",
  cover:
    "relative aspect-2/3 w-full upto-720:order-first [&_img]:size-full [&_img]:border-[1.5px] [&_img]:border-line [&_img]:bg-paper-2 [&_img]:object-cover [&_img]:shadow-[6px_6px_0_var(--hard-shadow)] upto-720:[&_img]:shadow-ink-lg",
  // the cover drawn from the name, framed like the image would be
  drawnCover:
    "border-[1.5px] border-line shadow-[6px_6px_0_var(--hard-shadow)] upto-720:shadow-ink-lg",
  // the real cover leans a little; its loading skeleton doesn't
  coverTilt: "-rotate-[1.2deg] upto-720:rotate-0",
  // hanko-style "Done" stamp
  stamp:
    "absolute top-3.5 -right-3 rotate-12 rounded-[4px] border-[2.5px] border-accent bg-paper px-[0.6rem] py-[0.15rem] font-brand text-[1.35rem] tracking-[2px] text-accent upto-720:top-1.5 upto-720:-right-2 upto-720:border-2 upto-720:px-[0.3rem] upto-720:py-0 upto-720:text-[0.85rem]",

  // the title, and their volumes on a shelf beside it. Under it below 1100px,
  // where beside it would squeeze the title; on phones, its own row under the cover and title
  // the title beside the shelf's spines. A title too long to sit there in a
  // couple of lines (detailsWords.ts isLongTitle) takes the whole row; right
  // under it the tags and the edition are on the left and the spines on the
  // right, where they always are, level with the tags. The row wraps: the
  // head gives its children to it (the title a whole line, what's under it
  // one item, never narrower than its own words), and the shelf keeps the
  // width its spines ask for, as beside a short title, so nothing its caption
  // says can squeeze the tags; a shelf too wide for that line has the next,
  // still on the right. Desktop only: never where upto-720 lays the page
  // out (a phone or a tablet)
  titleRow:
    "flex items-end justify-between gap-x-8 gap-y-5 max-[1099px]:flex-col max-[1099px]:items-stretch upto-720:contents",
  titleRowLong:
    "from-721:min-[1100px]:flex-wrap from-721:min-[1100px]:items-start from-721:min-[1100px]:gap-y-[0.7rem] from-721:min-[1100px]:[&>:last-child]:ml-auto",
  headLong: "from-721:min-[1100px]:contents",
  titleLong: "from-721:min-[1100px]:shrink-0 from-721:min-[1100px]:basis-full",
  // the tags and the edition under the title: the head's own children
  // everywhere else
  headUnder: "contents",
  headUnderLong:
    "from-721:min-[1100px]:flex from-721:min-[1100px]:min-w-max from-721:min-[1100px]:flex-[1_1_0] from-721:min-[1100px]:flex-col from-721:min-[1100px]:gap-[0.7rem]",
  // "…show once you're back online", where the shelf goes: a few lines, not
  // one as wide as its words
  shelfOffline: "max-w-[22rem]",
  // under the shelf: "9 of 113", halves and specials, and how it works
  // until they've tried it
  // "· reading vol. 12" in the caption, in the shelf marker's red
  // where they are, before the count: on a phone the red spine and the
  // counter below already say it, so it's only read out there
  shelfPlace: "text-accent upto-720:sr-only",
  shelfCaption:
    "mt-1.5 flex flex-wrap justify-center gap-x-4 text-center font-mono text-[0.8rem] text-muted",
  // "VIZBIG 5: you have vol. 13 of 13–15. Own the whole book?" and its two
  // answers, on a line of their own under the count
  shelfAsk:
    "flex basis-full flex-wrap items-baseline justify-center gap-x-3 gap-y-1 text-ink-soft",
  // "Tap a book to mark it yours.", until they have
  shelfHint: "basis-full text-muted",
  shelf:
    "min-w-0 flex-[0_1_auto] w-[min(100%,var(--shelf-w))] max-[1099px]:w-full upto-720:order-1 upto-720:w-full upto-720:col-span-full",
  // room for a word of the title before the spine strip beside it takes any
  // ("Berser / k" when it could shrink to nothing). A word wider than that
  // breaks inside itself (title: wrap-anywhere) rather than push the strip
  // to a sliver
  head: "flex min-w-[min(18rem,100%)] flex-[1_1_18rem] flex-col gap-[0.7rem] upto-720:gap-2 upto-720:self-center",
  title:
    "text-[clamp(2.2rem,4.6vw,3.4rem)] leading-[1.02] font-medium tracking-[-0.025em] text-balance wrap-anywhere upto-720:text-[clamp(1.6rem,7vw,2.2rem)]",
  meta: "flex flex-wrap gap-[0.4rem]",
  metaGenre: `${tag} border-line-soft text-ink-soft`,
  // the edition they collect, a menu among the tags
  // (the menu's own button is sized for a line of text; here it's a tag)
  // "Edition VIZBIG ▾": its own line under the status and genre, the
  // edition in the spot colour (the app's details screen). Only the
  // picker's own button: the open list's options keep theirs
  editionLine:
    "mt-2 [&>div>button]:min-h-0 [&>div>button]:text-[0.95rem] [&>div>button_span_span]:font-semibold [&>div>button_span_span]:text-accent [&>div>button_span_span]:no-underline",
  metaReading: `${tag} border-accent text-accent`,
  metaDone: `${tag} border-ok text-ok`,
  // the "Buy it" heading
  deskTitle:
    "mb-[0.6rem] font-brand text-[1.4rem] leading-none font-normal tracking-[1px] uppercase",
  // where they are in their reading ("You've read up to Definitive 4", or
  // "Keep my place by"). On a big screen a little apart from the shelf
  // above, so it reads as its own step (reading, not owning)
  progress:
    "font-display text-[1.4rem] leading-[1.3] text-ink-soft from-721:mt-4 upto-720:order-3 upto-720:col-span-full upto-720:text-[1.1rem]",
  // "chapter 140", underlined with a wash of spot colour
  chapter:
    "bg-[linear-gradient(to_top,var(--accent-wash)_0_40%,transparent_40%)] text-ink italic",
  // the chapter they've read up to, stepped right here. Inked like a panel, and big
  // enough for a thumb
  stepperWrap:
    "relative inline-flex flex-wrap items-center gap-x-3 gap-y-1 align-middle upto-720:flex-nowrap upto-720:gap-x-2",
  stepper:
    "inline-flex items-stretch rounded-ink border-[2.5px] border-line bg-card not-italic",
  stepperBtn:
    "grid size-11 place-items-center upto-720:w-10 text-ink transition-colors duration-120 ease-[ease] hover:enabled:bg-accent-wash hover:enabled:text-accent disabled:cursor-default disabled:opacity-40 [&_svg]:size-4 [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-[2.5] [&_svg]:[stroke-linecap:round]",
  stepperInput:
    "min-w-14 upto-720:min-w-12 border-x-[2.5px] border-line bg-transparent text-center font-brand text-[1.5rem] leading-none tracking-[0.02em] text-ink tabular-nums [appearance:textfield] focus:bg-accent-wash focus:outline-none focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-accent focus-visible:outline-dashed [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
  // "Saved", beside the counter (under its right end on a phone). Out of
  // the flow: taking up room, it pushed the counter onto a new line the
  // moment it appeared, out from under the thumb that pressed it
  saveDone:
    "absolute top-1/2 left-full ml-3 -translate-y-1/2 font-mono text-[0.8rem] leading-none whitespace-nowrap text-ink-soft not-italic empty:hidden upto-720:top-full upto-720:right-0 upto-720:left-auto upto-720:mt-[2px] upto-720:ml-0 upto-720:translate-y-0 upto-720:text-[0.7rem] data-[inside]:font-display data-[inside]:text-[0.95rem] data-[inside]:italic upto-720:data-[inside]:static upto-720:data-[inside]:mt-0 upto-720:data-[inside]:text-[0.8rem]",
  saveFailed: "text-[0.9rem] font-medium text-accent not-italic empty:hidden",
  // a line under the control it's about: a failed save, or an undo
  actionNote: "w-full text-[0.9rem] text-ink-soft empty:hidden",
  undo: "tap ml-1 inline-block py-1 font-medium text-ink underline decoration-accent decoration-2 underline-offset-3",
  // a To read manga: "Not started yet" with its button beside it
  startRow: "inline-flex flex-wrap items-center gap-3",
  // "Your books": the physical books behind the owned volumes, folded away
  books: "relative border-t border-line-soft pt-3 not-italic",
  booksSummary:
    "tap cursor-pointer pr-20 font-sans text-[0.95rem] font-medium text-ink marker:text-ink-soft",
  booksCount: "ml-1 font-mono text-[0.8rem] text-ink-soft",
  // "$143.88 paid": what the series has cost them, beside the count
  booksSpent: "ml-3 font-mono text-[0.8rem] font-normal text-accent",
  booksList: "mt-2 flex flex-col",
  // a book: its name (and who has it), then what was paid and the day; its
  // ⋮ menu (BookActions.tsx) at the end, or a tick box while selecting
  bookRow:
    "flex items-start gap-3 border-b border-dashed border-line-soft py-2.5 text-[0.92rem] data-picked:-mx-2 data-picked:bg-accent-wash data-picked:px-2",
  bookMain: "min-w-0 flex-1",
  bookName: "min-w-0 font-medium text-ink",
  bookIsbn: "ml-2 font-mono text-[0.74rem] font-normal text-ink-soft",
  // paid and the day side by side, the day narrowing to fit a phone with
  // larger text rather than dropping under it
  bookFields: "mt-2 flex items-center gap-2.5",
  bookPaid:
    "inline-flex h-9 shrink-0 items-center gap-1 rounded-[2px] border-[1.5px] border-line-soft bg-paper px-2 font-mono text-[0.85rem] upto-720:h-11 text-ink-soft focus-within:border-line has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent has-[:focus-visible]:outline-dashed",
  bookPaidInput:
    "h-full w-[4.2rem] cursor-text bg-transparent text-ink tabular-nums placeholder:text-muted focus:outline-none",
  bookDate:
    "h-9 w-full min-w-0 rounded-[2px] border-[1.5px] border-line-soft bg-paper px-2 font-mono text-[0.8rem] text-ink upto-720:h-11 focus:border-line focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent focus-visible:outline-dashed",
  // the day bought, unset: "Bought on" in the box until a day is picked, so it
  // never reads as a blank field. The box's own date text is hidden behind it
  // (and comes back while typing one on a keyboard)
  // no narrower than its "Bought on"
  bookDateWrap: "relative inline-flex min-w-[6.25rem]",
  bookDateBlank:
    "peer text-transparent focus:text-ink [&:not(:focus)::-webkit-datetime-edit]:opacity-0",
  bookDateEmpty:
    "pointer-events-none absolute inset-y-0 right-2 left-2 flex items-center overflow-hidden font-mono text-[0.8rem] whitespace-nowrap text-muted peer-focus:hidden",
  // "● Lent to Sam · since Nov 3", under the name; a tap offers it back
  lentChip:
    "tap mt-1.5 inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-[color-mix(in_srgb,var(--accent)_45%,transparent)] px-2.5 py-0.5 text-[0.78rem] font-semibold text-accent-ink hover:border-accent",
  // while selecting: the row's tick box, where its ⋮ was
  bookCheck: "mt-0.5 size-5 shrink-0 cursor-pointer accent-(--accent)",
  // under the row: what's typed in "paid" isn't an amount
  bookPaidWrong: "mt-1 text-[0.82rem] font-medium text-accent-ink",
  // "Who has Omnibus 12?": the name, and the names lent to before
  lendInput:
    "mt-3 h-11 w-full rounded-[2px] border-[1.5px] border-line bg-paper px-3 text-ink placeholder:text-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
  lendNames: "mt-3 flex flex-wrap gap-2",
  lendName:
    "tap min-h-9 rounded-[6px] border-[1.5px] border-line-soft px-3 text-[0.9rem] font-semibold text-ink hover:border-line",
  // above the list: Select; while selecting, the bar that acts on them
  // Select, at the right end of the heading's line while the fold is open:
  // beside the heading, not in it, so a tap never also folds it shut
  booksTools: "absolute top-3 right-0 flex",
  booksSelect:
    "tap min-h-9 px-1 text-[0.85rem] font-semibold text-ink-soft underline decoration-line-soft underline-offset-3 hover:text-ink",
  booksBar:
    "sticky top-0 z-10 mt-2 flex min-h-12 items-center gap-2 border-b-[1.5px] border-line-soft bg-card pr-1 pl-2",
  booksBarClose: "tap grid size-11 place-items-center text-ink",
  booksBarCount: "flex-1 font-semibold text-ink",
  booksBarAction:
    "tap min-h-11 px-2.5 font-semibold text-ink disabled:text-muted",
  booksBarDanger:
    "tap min-h-11 px-2.5 font-semibold text-accent-ink disabled:text-muted",
  // "Paid the same for the 12 without a price? $[ ] Set them"
  // "Add a book you own: [Deluxe 7 (vols. 19–21)] [Add]"
  booksAdd:
    "mt-3 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-t border-dashed border-line-soft pt-3 text-[0.9rem] upto-720:grid-cols-[minmax(0,1fr)_auto]",
  // its own line on phones; the picker and Add share the line under it
  booksAddLabel: "font-medium text-ink-soft upto-720:col-span-full",
  booksAddPick: "min-w-0",
  // Add, as tall as the picker beside it: 36px, 44px on a phone
  booksAddButton:
    "btn btn-secondary tap h-9 px-3.5 text-[0.875rem] upto-720:h-11",
  booksSame:
    "mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-[0.88rem] text-ink-soft",
  // the next five rows of a long list, or all of them, and how many are shown
  booksMore:
    "mt-1 flex w-full items-baseline justify-between gap-3 py-2 text-[0.85rem] font-medium text-ink",
  booksMoreLinks: "flex flex-wrap items-baseline gap-x-5 gap-y-1",
  // Your reviews' "Show 5 more": the whole row is the button
  reviewsMore:
    "tap mt-1 flex w-full items-baseline justify-between gap-3 py-2 text-left text-[0.85rem] font-medium text-ink",
  booksMoreLink:
    "tap underline decoration-line-soft underline-offset-3 hover:decoration-line",
  booksMoreLeft: "font-mono text-[0.78rem] font-normal text-ink-soft",
  booksNote: "mt-2 text-[0.82rem] text-muted",
  // under the counter: the quiet ways to change what it counts. When they
  // wrap onto two lines (a very narrow phone) the lines are far enough
  // apart that one link's thumb-sized landing area doesn't cover the other
  trackRow:
    "mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-6 not-italic empty:hidden upto-720:mt-5",
  // one counter to a line, when the chapter and the volume are both kept
  // "You've read up to ch." and its counter, with room between them, side by
  // side or (on a narrow screen) one above the other
  placeLine:
    "flex flex-wrap items-center gap-x-3 gap-y-2 [&+&]:mt-2 upto-720:gap-x-2 upto-720:text-[1.05rem]",
  // "Keep my place by [Chapter] [Volume]": under what they own, for a
  // series with no place saved. Small plain words, then the two buttons
  pickPlace:
    "mt-2 flex min-h-12 flex-wrap items-center gap-x-2.5 gap-y-2 font-sans text-[0.92rem] text-ink-soft not-italic first:mt-0",
  pickButtons: "inline-flex gap-2.5",
  // "Track chapters too": a quiet way to the counter
  chaptersToo:
    "tap font-sans text-[0.9rem] font-medium text-ink-soft underline decoration-line-soft underline-offset-3 hover:text-ink hover:decoration-current",
  // "Track volumes instead" / "Track chapters instead": in the accent, on the
  // site and in the app alike
  trackSwitch:
    "tap font-sans text-[0.9rem] font-medium text-accent-ink underline decoration-line-soft underline-offset-3 hover:text-accent-hover hover:decoration-current",

  // rating, notes and the buttons
  body: "flex min-w-0 flex-col gap-4 upto-720:order-4 upto-720:col-span-full",

  // the new release, for someone caught up: a slim red bar with the news,
  // the white button to buy or preorder it, and an × that hides it
  // above the tour's dimming and ring (z-4), so on Kenji's step about it
  // the "Psst!" stamp sticking up over the bar is never blurred or cut
  release:
    "relative z-5 min-w-0 animate-card-in motion-reduce:animate-none upto-720:order-1 upto-720:col-span-full",
  releaseBar:
    "relative flex min-h-11.5 flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-ink border-2 border-line bg-accent pl-3 pr-9 py-2 text-on-accent shadow-ink-lg",
  // the hanko-style stamp knocked onto the bar's top edge, kin to "Done"
  releaseStamp:
    "pointer-events-none absolute -top-5 right-9 z-1 upto-720:-top-4 rotate-6 rounded-[4px] border-2 border-accent bg-paper px-[0.35rem] font-brand text-[0.92rem] tracking-[1.5px] text-accent",
  releaseHeadline:
    "m-0 min-w-0 flex-1 font-brand text-[1.32rem] leading-tight tracking-[1px]",
  // white in both themes: the one light spot on the red. Its words are the
  // light theme's deep red in both too (--accent-ink there): dark mode's
  // lighter red on white was too faint to read (3.1:1; this is 7:1)
  releaseBuy:
    "tap ml-auto inline-flex min-h-8 items-center rounded-[3px] border-[1.5px] border-line bg-white px-2.5 text-[0.86rem] font-semibold whitespace-nowrap text-[#963d31] transition-colors duration-120 ease-[ease] hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-accent",
  // the rating ticket's cross, in white on the red, right of the stamp
  releaseClose: `${cornerCross} text-on-accent hover:opacity-80 focus-visible:outline-on-accent`,
  label: "mb-[0.3rem] block font-mono text-[0.75rem] text-muted",
  // the series' rating and, beside it, the latest volume's: two of a
  // kind, a label over five stars. Stacked on a phone. The line above
  // parts it from where they're up to, on a phone too
  ratings:
    "grid grid-cols-[auto_minmax(0,1fr)] gap-x-[clamp(1.5rem,5vw,3.5rem)] gap-y-3 border-t-[1.5px] border-line pt-4 upto-720:grid-cols-1",
  rating: "min-w-0",
  // The volume's rating beside the series': a ticket like the ones in "Buy
  // it" (dashed, on card paper), its number on an inked stub like a cover's
  // number tab, and smaller stars than the series'. One is a rating of the
  // series; this is a slip about one book
  rateTicket:
    "relative flex w-fit max-w-full items-stretch self-end border-[1.5px] border-dashed border-line bg-card upto-720:w-full",
  // its cross, in the top corner, with a thumb-sized landing area
  rateTicketClose: `${cornerCross} text-ink-soft hover:text-accent focus-visible:outline-accent`,
  rateStub:
    "flex min-w-[3.4rem] flex-none flex-col items-center justify-center bg-ink px-2.5 pt-1 pb-0.5 font-brand text-[1.5rem] leading-none tracking-[0.02em] text-paper [&_small]:text-[0.7rem] [&_small]:tracking-[0.08em] [&_small]:uppercase",
  // two short rows: a line of words, then the stars. The same height
  // rated or not, so nothing below moves
  rateTicketBody:
    "flex min-w-0 flex-1 flex-col items-start py-1 pr-3.5 pl-1.5 [&>p]:pl-3",
  rateTicketTop:
    "flex min-h-7 w-full flex-wrap items-center gap-x-3.5 pl-3 text-[0.84rem]",
  rateTicketLabel: "font-mono text-[0.75rem] text-muted",
  // The ways on, in that line. Each is as tall as the line (28px) and no
  // taller: a thumb-sized landing area here would reach down over the
  // stars under it
  rateTicketLinks:
    "flex flex-wrap gap-x-3.5 [&>*]:tap [&>*]:min-h-7 [&>*]:text-ink-soft [&>*]:underline [&>*]:decoration-line-soft [&>*]:underline-offset-3 [&>*]:hover:text-ink [&>*]:hover:decoration-current",
  // "How was vol. 9?", after they finish a volume: a box like the notes box
  // under it (same border and paper), so it sits in the page instead of on
  // top of it. One row on a laptop: the words, then the stars. Two short
  // rows on a phone, the same height rated or not so nothing moves
  rateCard:
    "relative flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-[1.5px] border-line-soft bg-card py-[0.45rem] pr-11 pl-4 upto-720:gap-y-3 upto-720:py-[0.6rem]",
  // the banner's way in: it opens downward over a third of a second, so
  // the page below slides instead of jumping
  rateCardIn:
    "grid grid-rows-[1fr] transition-[grid-template-rows] duration-300 ease-ink motion-reduce:transition-none starting:grid-rows-[0fr]",
  rateCardClip: "min-h-0 overflow-hidden",
  // The small volume rating gives way to the banner the same way, closing
  // as the banner opens, so on a phone (where one sits under the other)
  // the page below stays where it is. Closed, it takes no room: not even
  // the gap the phone's stacked ratings keep between them
  // (its clip keeps a little room around the stars, for their focus ring)
  rateSmallClip: "-m-1 min-h-0 overflow-hidden p-1",
  rateSmall:
    "grid min-w-0 grid-rows-[1fr] transition-[grid-template-rows,margin] duration-300 ease-ink motion-reduce:transition-none",
  rateSmallClosed:
    "grid min-w-0 grid-rows-[0fr] transition-[grid-template-rows,margin] duration-300 ease-ink motion-reduce:transition-none upto-720:-mt-3",
  // the question, then why (or, once rated, the way to add words) beside
  // it on the same line where there's room
  rateWords: "flex min-h-6 min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5",
  // the cross: bare brush strokes tucked into the panel's top-right corner,
  // no box or ring around them. The ::before makes it a thumb wide without
  // drawing it bigger; the panel keeps room on the right so the stars never
  // sit under it
  rateClose:
    "absolute top-1 right-1 grid size-7 place-items-center text-ink transition-[color,transform] duration-150 ease-ink before:absolute before:-inset-2 before:content-[''] hover:text-accent active:scale-90 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent focus-visible:outline-dashed",
  rateTitle: "font-display text-[1.05rem] leading-[1.25] font-semibold",
  // why to rate: said on a laptop, where there's a line for it
  rateNote: "text-[0.84rem] text-muted upto-720:hidden",
  // under a volume's stars once it's rated: the quiet ways on
  rateLinks:
    "flex flex-wrap gap-x-4 text-[0.84rem] [&>*]:tap [&>*]:text-ink-soft [&>*]:underline [&>*]:decoration-line-soft [&>*]:underline-offset-3 [&>*]:hover:text-ink [&>*]:hover:decoration-current",
  // "Your reviews": a row for each volume they've rated, in the same list
  // as "Your books"
  reviewRow:
    "grid grid-cols-[4.25rem_auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 border-b border-dashed border-line-soft py-[0.6rem] text-[0.92rem]",
  reviewVolume: "font-medium text-ink",
  reviewEdit:
    "tap justify-self-end text-[0.85rem] font-medium text-ink underline decoration-line-soft underline-offset-3 hover:decoration-line",
  reviewWords:
    "col-span-full line-clamp-3 max-w-[62ch] text-ink-soft [overflow-wrap:anywhere]",
  reviewNoWords: "col-span-full text-[0.84rem] text-muted",
  // the box a review is written in, over the page
  reviewDialog:
    "m-auto w-[min(32rem,calc(100vw-2rem))] rounded-ink border-[2.5px] border-line bg-card p-0 text-ink shadow-ink-lg backdrop:bg-[rgba(20,14,8,0.55)]",
  reviewDialogBox: "p-5 upto-520:p-4",
  reviewDialogTitle:
    "font-brand text-[1.6rem] leading-[1.1] font-normal tracking-[0.02em] uppercase",
  reviewDialogNote: "mt-1 mb-4 text-[0.88rem] text-ink-soft",
  reviewDialogDelete:
    "mt-1 border-t border-dashed border-line-soft pt-3 text-[0.85rem] text-muted [&_button]:tap [&_button]:text-ink-soft [&_button]:underline [&_button]:decoration-line-soft [&_button]:underline-offset-3 [&_button]:hover:text-accent-ink",
  // notes written on a ruled slip; the rule is drawn on the paragraph so
  // every line of text sits on one
  notes:
    "border-[1.5px] border-line-soft bg-card px-4 pt-[0.7rem] pb-[0.6rem] transition-[border-color] duration-120 ease-[ease] focus-within:border-line",
  notesHead: "flex items-baseline justify-between gap-3",
  notesInput:
    "block w-full resize-none bg-transparent bg-[repeating-linear-gradient(to_bottom,transparent_0_calc(1.6em-1px),var(--line-soft)_calc(1.6em-1px)_1.6em)] text-[1rem] leading-[1.6em] [background-attachment:local] [field-sizing:content] outline-none placeholder:text-ink-soft min-h-[3.2em]",
  notesSaved: "font-mono text-[0.75rem] text-muted",
  notesFailed: "text-[0.8rem] font-medium text-accent",

  // where to buy: an inked box under the cover, plain on phones
  buy: "min-w-0 border-2 border-line bg-card p-3 shadow-ink-lg upto-720:order-5 upto-720:col-span-full upto-720:border-0 upto-720:border-t-[1.5px] upto-720:border-dashed upto-720:border-line-soft upto-720:bg-transparent upto-720:px-0 upto-720:pt-4 upto-720:pb-0 upto-720:shadow-none",
  buyList: "flex flex-col gap-2",
  // "I own Deluxe 7", quiet under the ticket it records
  // a Next ticket with pills: a row kept for them at its foot
  buyNextRoom: "pb-10",
  // "On my shelf", "Ordered": small pills in the ticket's bottom right corner,
  // lettered like its "Next for you"
  ticketPills: "absolute right-2.5 bottom-2 flex gap-1.5",
  // the website's one "Got it", in the ticket's bottom right corner: the
  // ticket's 12px padding and 2px border
  gotItSpot: "absolute right-[14px] bottom-1 flex",
  // an edition's ticket on the website: Got it shares the "vols. 7–9" line,
  // so no row is kept for it, only room at that line's end
  buyNextBeside: "pb-2.5",
  buyInsideBeside: "self-center pr-[5.5rem]",
  ticketPill:
    "tap inline-flex min-h-8 items-center rounded-full border-[1.5px] border-accent bg-card px-2.5 font-mono text-[0.68rem] font-medium tracking-[0.06em] text-accent-ink uppercase transition-colors duration-120 hover:bg-accent hover:text-on-accent disabled:opacity-50",
  buyOwnFailed: "ml-3 text-[0.8rem] text-accent",
  buyLink: `${ticket} grid min-h-11 grid-cols-[minmax(0,1fr)_auto] border-dashed border-line bg-paper font-semibold transition-[background-color,border-color] duration-120 ease-[ease] hover:border-accent hover:bg-accent-wash focus-visible:border-accent focus-visible:bg-accent-wash upto-720:grid-cols-[minmax(0,1fr)_auto_auto] upto-720:border-solid upto-720:bg-card`,
  // the one they need next stands out: inked solid in red on a red wash,
  // with a hard shadow, where the rest are dashed paper
  buyNext: `${ticket} grid min-h-11 grid-cols-[minmax(0,1fr)_auto] border-[2px] border-solid border-accent bg-accent-wash font-semibold shadow-[3px_3px_0_var(--hard-shadow)] transition-[translate,box-shadow] duration-120 ease-[ease] hover:-translate-y-px hover:shadow-[4px_4px_0_var(--hard-shadow)] focus-visible:-translate-y-px`,
  // its label in red too
  buyNextKind:
    "col-span-full font-mono text-[0.72rem] font-medium tracking-[0.06em] whitespace-nowrap text-accent-ink uppercase",
  // "Missing: Vol. 6, Vol. 7": the gaps before the furthest they own, each a
  // link, on a quiet dashed ticket under Next
  buyGaps: `${ticket} flex-col border-dashed border-line-soft`,
  // each link is as tall as its row (a thumb's height on a phone), so on
  // two rows one never lands on the other
  buyGapList: "flex flex-wrap gap-x-3",
  buyGap:
    "inline-flex min-h-8 items-center font-semibold underline decoration-line-soft underline-offset-3 hover:text-accent hover:decoration-accent upto-720:min-h-11",
  // the same series twice on the shelf: said above the page, with the fix
  twiceNote:
    "mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-ink border-2 border-line bg-accent-wash px-3 py-2 shadow-ink text-[0.92rem] text-ink",
  twiceButton:
    "tap font-semibold text-accent underline decoration-2 underline-offset-3 disabled:opacity-60",
  twiceWhy: "basis-full text-[0.82rem] text-ink-soft",
  // "Buy it" with "as Deluxe" across from it: which edition the box counts in
  // phones: Buy it folded under one line, high on the page. The line says
  // the book and its price, so it's worth reading closed
  buyFold:
    "mb-4 border-y-[1.5px] border-dashed border-line-soft pt-3 pb-1 [&[open]>summary>svg]:rotate-180",
  buyFoldSummary:
    "tap flex min-h-11 cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden",
  buyFoldTitle:
    "font-brand text-[1.35rem] leading-none tracking-[0.03em] uppercase",
  buyFoldTicket:
    "min-w-0 flex-1 truncate font-mono text-[0.85rem] font-medium text-accent tabular-nums [details[open]_&]:invisible",
  buyFoldChevron:
    "size-5 shrink-0 text-ink-soft transition-transform duration-200 motion-reduce:transition-none",
  // opened: the box without its own frame, the line above is its heading
  buyOpened: "min-w-0 pt-2 [&>div:first-child>h2]:sr-only",
  buyHead:
    "mb-[0.6rem] flex flex-wrap items-center justify-between gap-x-2 [&_h2]:mb-0",
  // "vols. 7–9, you have 1 of 3": under the next book's row, the ticket's width
  buyInside: "col-span-full text-[0.85rem] font-normal text-ink-soft italic",
  // books past the last one listed: said quietly, nothing to click
  // the series link, a plain link with room around it for a thumb
  // the same, up in the heading's row (folded on a phone): a line saved
  buySeriesTop:
    "tap ml-auto py-1 text-[0.85rem] font-medium text-ink-soft underline decoration-line-soft underline-offset-3 hover:text-accent hover:decoration-accent",
  buySeries:
    "tap mt-2.5 block py-1 text-right text-[0.85rem] font-medium text-ink-soft underline decoration-line-soft underline-offset-3 transition-colors duration-120 ease-[ease] hover:text-accent hover:decoration-accent",
  // (on the narrowest phones a long label takes two lines rather than
  // running into what's beside it)
  // "Ordered: Vols. 7–12": one quiet line under the tickets, not a box
  buyOrdered:
    "flex flex-wrap items-baseline gap-x-2 px-1 text-[0.88rem] text-ink-soft",
  buyOrderedLabel:
    "font-mono text-[0.72rem] tracking-[0.06em] whitespace-nowrap text-muted uppercase",
  buyKind:
    "col-span-full font-mono text-[0.72rem] font-normal tracking-[0.06em] whitespace-nowrap text-muted uppercase upto-720:col-span-1 max-[359px]:whitespace-normal",
  buyPrice: "text-right font-mono font-medium text-accent-ink",
  // "ch. 35–43" under "Vol. 5" in Next for you, for a chapter reader
  buyChapters: "block font-mono text-[0.78rem] font-normal text-ink-soft",
  // "caught up": the same ticket shape, but nothing to click
  buyNote: `${ticket} flex-col border-dashed border-line-soft text-ink-soft`,
  buySkeleton: "h-[110px] upto-720:order-5 upto-720:col-span-full",

  actions:
    "flex flex-wrap items-center gap-[0.85rem] upto-720:[&>.btn-primary]:flex-1 upto-720:[&>.btn-secondary]:flex-1",
  // apart from the everyday actions, so a thumb can't catch it by accident
  // on a phone: last, on a line of its own under a quiet dashed rule
  deleteBtn:
    "ml-auto hover:enabled:text-accent upto-720:order-last upto-720:ml-0 upto-720:basis-full upto-720:justify-start upto-720:rounded-none upto-720:border-x-0 upto-720:border-b-0 upto-720:border-t upto-720:border-dashed upto-720:border-line-soft upto-720:px-0 upto-720:pt-3",

  errorState:
    "mx-auto my-12 max-w-[440px] text-center [&_h1]:mb-2 [&_h1]:text-[2rem] [&_h1]:font-medium [&_p]:text-ink-soft",
  errorActions: "mt-7 flex items-center justify-center gap-4",
} as const;
