// Classes for the owner's stores' sales (ManageSales). Built on the other
// owner pages' look (reviews/reportedStyles.ts) and the add form's fields
// (styles/form.ts)
import { ownerStyles as owner } from "./ownerStyles";

export const salesStyles = {
  page: owner.page,
  sub: owner.sub,

  // the form: one inked panel, the store and last day side by side
  form: "flex flex-col gap-4 border-[1.5px] border-line bg-card px-4 py-[0.9rem]",
  formTitle:
    "font-brand text-[1.35rem] leading-none tracking-[0.04em] uppercase",
  pair: "grid grid-cols-[minmax(0,1fr)_12rem] gap-4 upto-520:grid-cols-1",
  hint: "text-[0.82rem] text-muted",
  // a fieldset's legend sits like the other fields' labels
  legend: "mb-[0.35rem] p-0",
  placed: "mt-1 text-[0.82rem] text-muted",
  code: "font-mono uppercase placeholder:normal-case",
  formActions:
    "flex items-center justify-end gap-3 upto-520:flex-col-reverse upto-520:items-stretch",

  listSection: "flex flex-col gap-3",
  list: owner.list,
  item: owner.item,
  // off or over: still there to change, but quieter than the live ones
  itemQuiet: "border-line-soft bg-paper",
  itemEditing: "border-dashed",
  meta: owner.meta,
  chip: owner.chip,
  chipLive: owner.chipHot,
  when: owner.when,
  text: "mt-[0.4rem] flex flex-wrap items-center gap-x-2 gap-y-1 text-[1rem] font-medium [overflow-wrap:anywhere]",
  codeChip:
    "border-[1.5px] border-dashed border-line px-[0.4rem] pt-[0.15rem] pb-[0.1rem] font-mono text-[0.78rem] tracking-[0.06em]",
  link: `${owner.link} mt-1 inline-block [overflow-wrap:anywhere]`,
  actions: owner.actions,
  ask: "text-[0.9rem] font-medium upto-520:basis-full",
  deleteLink:
    "tap min-h-11 px-1 text-[0.86rem] font-medium text-accent-ink underline decoration-line-soft underline-offset-3 hover:decoration-current upto-520:ml-auto",
  problem: owner.problem,
};
