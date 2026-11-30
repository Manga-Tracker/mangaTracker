// Tailwind classes for a row's ⋮ menu (RowMenu.tsx): a small inked card
// under the ⋮ on the website, a bottom sheet in the app (.app-sheet)
export const rowMenuStyles = {
  more: "tap -mt-1.5 -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-accent-wash hover:text-ink",
  menu: "absolute top-full right-0 z-30 mt-1 w-64 rounded-ink border-[2.5px] border-line bg-card p-1.5 shadow-[0_14px_30px_-14px_rgba(20,14,8,0.45)] animate-drop motion-reduce:animate-none",
  head: "px-2.5 pt-1 pb-1.5 text-[0.82rem] font-semibold text-ink-soft",
  item: "tap flex min-h-11 w-full items-center gap-3 rounded-[2px] px-2.5 text-left font-medium text-ink hover:bg-accent-wash",
  danger:
    "tap flex min-h-11 w-full items-center gap-3 rounded-[2px] px-2.5 text-left font-medium text-accent-ink hover:bg-accent-wash",
  icon: "grid size-5 shrink-0 place-items-center [&_svg]:size-5",
} as const;
