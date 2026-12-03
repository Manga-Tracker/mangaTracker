// The "Get the app" sheet: the shelf's confirm dialog (Home/styles.ts
// confirm) on laptops and tablets; on a phone it rises from the bottom like
// the shared shelf's series sheet, near Safari's own bar, where the Share
// button is. Its choices are laid out like a manga page: a big panel for
// this device's own store, two small ones beside it. The speed lines, burst
// and sound effects are in index.css (getapp-*)
export const installStyles = {
  dialog:
    "m-auto w-[min(38rem,calc(100vw-2rem))] rounded-ink text-left border-[2.5px] border-line bg-card p-0 text-ink shadow-ink-lg backdrop:bg-[rgba(20,14,8,0.55)] upto-720:mb-0 upto-720:w-screen upto-720:max-w-none upto-720:rounded-none upto-720:border-x-0 upto-720:border-b-0 upto-720:open:animate-sheet-up",
  box: "p-5 upto-720:pb-[calc(1.25rem+env(safe-area-inset-bottom))]",
  title:
    "font-brand text-[1.7rem] leading-[1.05] font-normal tracking-[0.02em] text-balance uppercase",
  lead: "mt-1 text-[0.95rem] leading-[1.5] text-ink-soft",

  // ---------- the page of panels ----------
  // the page: a gutter of paper between panels. Two columns on a laptop
  // (the big panel down the left); on a phone the big one across the top
  page: "mt-4 grid grid-cols-[1.25fr_1fr] gap-2 border-[2.5px] border-line bg-paper p-2 upto-720:grid-cols-2",
  // a panel is the whole link: name, what it's for, where it goes, from the
  // foot up. A shade lighter than the card, so the gutter reads
  panel:
    "group relative flex min-h-[8.25rem] flex-col justify-end gap-0.5 overflow-hidden border-[2.5px] border-line bg-[color-mix(in_srgb,var(--paper-2)_70%,var(--ink)_8%)] px-3.5 pt-10 pb-3 text-left text-ink no-underline transition-[translate,box-shadow] duration-150 hover:-translate-0.5 hover:shadow-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent focus-visible:outline-dashed motion-reduce:transition-none",
  big: "getapp-lines row-span-2 min-h-[15.5rem] upto-720:col-span-2 upto-720:row-span-1 upto-720:min-h-[12.5rem]",
  // a small panel next to only one other: the whole height, or on a phone
  // the whole width, so no gap sits beside it
  tall: "row-span-2 upto-720:col-span-2 upto-720:row-span-1",
  tone: "screentone",
  name: "relative font-brand text-[1.6rem] leading-none tracking-[0.02em] uppercase upto-720:text-[1.15rem]",
  bigName: "text-[2.2rem]! upto-720:text-[1.9rem]!",
  line: "relative text-[0.85rem] leading-[1.35] text-ink-soft",
  go: "relative mt-1.5 text-[0.9rem] font-semibold whitespace-nowrap underline decoration-accent decoration-2 underline-offset-3",
  stamp:
    "absolute top-2.5 left-3 -rotate-7 border-2 border-accent px-1.5 font-brand text-[0.95rem] leading-snug text-accent uppercase",

  // ---------- the iPhone's home screen steps ----------
  steps: "mt-4 flex flex-col gap-2",
  // a step: its number in an ink square, then what to tap
  step: "grid grid-cols-[2.1rem_1fr] items-center gap-3 border-2 border-line bg-paper px-3 py-2.5 text-[0.95rem] leading-[1.35] [&_strong]:font-semibold [&_strong]:text-ink",
  stepNumber:
    "grid size-[2.1rem] place-items-center bg-ink font-brand text-[1.25rem] leading-none text-paper",
  // Safari's own Share mark, in Safari's blue, so it's the one they look for
  share: "mx-0.5 inline-block size-[1.1em] -translate-y-px text-[#2f6fe4]",
  notes: "mt-3 flex flex-col gap-1 text-[0.85rem] leading-[1.45] text-ink-soft",

  actions: "mt-4 flex justify-end upto-720:[&>*]:w-full",
  stepActions: "mt-4 flex justify-between gap-3 upto-720:[&>*]:flex-1",
};
