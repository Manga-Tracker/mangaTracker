// The empty margin right of a page, on screens with one (1500px and wider):
// as wide as it allows, half the space beside the page's content less the
// gap either side. Placed against a parent that's `relative`. What's new
// (WhatsNew.tsx) and the stores' sales (DealsStrip.tsx) sit in it
export const marginColumn =
  "absolute top-0 left-full ml-4 flex w-[min(250px,calc((100vw_-_var(--container-page)_+_2_*_var(--gutter))_/_2_-_28px))] flex-col gap-4 max-[1499px]:hidden";

// a word inked onto a box's top edge, as a stamp: What's new's "New!", the
// sales' "Sale!". The caller places and tilts it
export const inkStamp =
  "pointer-events-none absolute font-brand tracking-[0.03em] text-accent uppercase [-webkit-text-stroke:1.2px_var(--line)] [paint-order:stroke_fill]";
