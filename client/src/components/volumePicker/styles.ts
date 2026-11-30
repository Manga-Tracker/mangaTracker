// The bookcase on the add and edit forms (VolumePicker.tsx). Each volume is a
// slot holding a spine; slots sit edge to edge and each draws its piece of
// the shelf underneath, so every wrapped row gets its own shelf line. Theirs
// stand tall and inked; the rest lean, pale and dashed, like the form's
// unpicked tickets (styles/form.ts segmentLabel)
export const volumePickerStyles = {
  field: "flex min-w-0 flex-col gap-[0.35rem]",
  head: "flex flex-wrap items-center justify-between gap-x-4 gap-y-1",
  upTo: "flex items-center gap-2 text-[0.88rem] text-ink-soft",
  upToInput:
    "h-11 w-[5.75rem] upto-480:w-20 upto-480:text-[0.9rem] rounded-[2px] border-[1.5px] border-line bg-paper px-2 text-center font-mono text-ink transition-[box-shadow,background-color] duration-120 placeholder:text-muted focus:bg-card focus:shadow-[3px_3px_0_var(--accent)] focus:outline-none",

  // a sideways drag paints spines; an up-and-down swipe scrolls the page
  shelf:
    "flex touch-pan-y flex-wrap items-end gap-y-2 px-0.5 select-none [-webkit-touch-callout:none]",
  slot: "tap group flex h-[80px] w-7 upto-760:h-[64px] upto-760:w-[26px] shrink-0 cursor-pointer items-end justify-center border-b-[3px] border-double border-line pb-0.5 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent focus-visible:outline-dashed",
  spineUp:
    "flex h-[74px] w-[22px] flex-col items-center justify-end border-[1.5px] border-line bg-ink upto-760:h-[58px] upto-760:w-[20px] pb-1 text-paper transition-[height] duration-150 ease-ink motion-reduce:transition-none",
  // a volume of an opened box set (over spineUp/spineDown): a softer ink,
  // and the box's lid lined across its top, as the series strip draws the
  // box (not the accent: that's an ordered volume's)
  boxedUp:
    "border-ink-soft! bg-ink-soft! bg-[linear-gradient(to_bottom,transparent_5px,var(--paper)_5px_6.5px,transparent_6.5px)]!",
  boxedDown:
    "border-ink-soft! bg-[linear-gradient(to_bottom,transparent_5px,var(--ink-soft)_5px_6.5px,transparent_6.5px)]!",
  spineDown:
    "flex h-[58px] w-[22px] upto-760:h-[44px] upto-760:w-[20px] origin-bottom-left rotate-[4deg] flex-col items-center justify-end border-[1.5px] border-dashed border-ink-soft/45 bg-paper pb-1 text-muted transition-[rotate,height] duration-150 ease-ink group-hover:rotate-0 group-hover:text-ink motion-reduce:transition-none",
  // An edition's books (VIZBIG, Deluxe): thicker than a volume. Theirs stand
  // inked; one they own part of is inked part of the way down; the rest
  // lean pale like any spine. A single volume among them keeps a volume's
  // width (bookSingle)
  bookSlot:
    "tap group flex h-[80px] w-[38px] upto-760:h-[64px] upto-760:w-[30px] shrink-0 cursor-pointer items-end justify-center border-b-[3px] border-double border-line pb-0.5 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent focus-visible:outline-dashed",
  bookUp:
    "flex h-[74px] w-[32px] flex-col items-center justify-end border-[1.5px] border-line bg-ink upto-760:h-[58px] upto-760:w-[25px] pb-1 text-paper transition-[height] duration-150 ease-ink motion-reduce:transition-none",
  bookDown:
    "flex h-[58px] w-[32px] upto-760:h-[44px] upto-760:w-[25px] origin-bottom-left rotate-[4deg] flex-col items-center justify-end border-[1.5px] border-dashed border-ink-soft/45 bg-paper pb-1 text-muted transition-[rotate,height] duration-150 ease-ink group-hover:rotate-0 group-hover:text-ink motion-reduce:transition-none",
  bookPart:
    "flex h-[66px] w-[32px] upto-760:h-[51px] upto-760:w-[25px] flex-col items-center justify-end border-[1.5px] border-line bg-[linear-gradient(to_bottom,var(--ink)_var(--part),var(--paper)_var(--part))] pb-1 text-ink",
  bookSingle: "w-[22px]! upto-760:w-[20px]!",
  // "VIZBIG 5: you have vol. 14 of 13–15. Own the whole book?" and its answers
  ask: "flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[0.84rem] text-ink-soft",
  number: "font-brand text-[0.9rem] leading-none tabular-nums",
  // three digits on a 22px spine
  numberSmall:
    "font-brand text-[0.72rem] leading-none tracking-[-0.02em] tabular-nums",
  // a run of full shelves, folded: a box set across its own row, on the
  // same shelf line
  box: "tap group flex h-[80px] basis-full items-end upto-760:h-[64px] border-b-[3px] border-double border-line px-0.5 pb-0.5 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent focus-visible:outline-dashed",
  boxSet:
    "flex h-[74px] w-full upto-760:h-[58px] items-center justify-between gap-3 border-[1.5px] border-line bg-ink px-4 text-paper shadow-ink transition-transform duration-150 ease-ink group-hover:-translate-y-0.5 motion-reduce:transition-none",
  // a box set of theirs (over boxSet): the softer ink and lid every box
  // set wears (an opened one's volumes, the series strip's box)
  boxSetIsBox:
    "border-ink-soft bg-ink-soft bg-[linear-gradient(to_bottom,transparent_5px,var(--paper)_5px_6.5px,transparent_6.5px)]",
  boxTitle:
    "font-brand text-[1.35rem] leading-none tracking-[0.03em] uppercase",
  boxNote: "text-[0.8rem] text-paper/75",

  foot: "flex flex-wrap items-baseline justify-between gap-x-4",
  footActions: "flex gap-4",
  said: "font-mono text-[0.84rem] text-ink-soft",
  clear:
    "tap text-[0.84rem] font-medium text-ink-soft underline decoration-line-soft underline-offset-3 hover:text-ink hover:decoration-current",
  note: "text-[0.84rem] text-ink-soft",
} as const;
