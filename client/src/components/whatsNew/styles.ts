// The empty margin right of a page, on screens with one (1500px and wider):
// as wide as it allows, half the space beside the page's content less the
// gap either side. Placed against a parent that's `relative`. What's new
// (WhatsNew.tsx) and the stores' sales (DealsStrip.tsx, SalesBox.tsx) sit
// in it. Hidden below 1500px (max-[1500px] excludes the edge), the same
// edge as the min-[1500px] copies shown in its place. Beside a top sales
// strip in a flex box (a parent `group/band` holding one marked
// data-wide-strip) it starts 16px down, level with the strip's edge under
// its mt-4; a strip folding away (data-folding, lib/foldAway.ts) takes it
// back up as it goes. In block flow (a volume's plain box) the strip's
// margin passes through, so top-0 is already level
export const marginColumn =
  "absolute top-0 left-full ml-4 flex w-[min(250px,calc((100vw_-_var(--container-page)_+_2_*_var(--gutter))_/_2_-_28px))] flex-col gap-4 transition-none duration-300 ease-ink group-has-[[data-wide-strip]:not([data-folding])]/band:top-4 group-has-[[data-folding]]/band:transition-[top] max-[1500px]:hidden";

// a word inked onto a box's top edge, as a stamp: What's new's "New!", the
// sales' "Sale!". The caller places and tilts it
export const inkStamp =
  "pointer-events-none absolute font-brand tracking-[0.03em] text-accent uppercase [-webkit-text-stroke:1.2px_var(--line)] [paint-order:stroke_fill]";
