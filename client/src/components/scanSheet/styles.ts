// The barcode scanner (ScanSheet.tsx). Dark in every theme, as a camera's
// surround is: the dialog wears the dark theme's colours itself
// (data-theme="dark"), so ink, card and the site's buttons are the dark ones
export const scanStyles = {
  // the whole screen on phones; a panel on wider screens, sized to a webcam
  dialog:
    "m-auto h-[min(46rem,92dvh)] w-[min(30rem,calc(100vw-2rem))] max-w-none flex-col overflow-hidden border-[2.5px] border-line bg-paper p-0 text-left text-ink shadow-ink-lg open:flex backdrop:bg-[rgba(20,14,8,0.6)] upto-720:h-dvh upto-720:max-h-none upto-720:w-screen upto-720:border-0",
  top: "grid flex-none grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center px-3 pt-3 pb-2",
  title: "m-0 text-center font-body text-[0.95rem] font-semibold",
  round:
    "grid size-11 place-items-center rounded-full border-[1.5px] border-line-soft text-ink aria-pressed:bg-ink aria-pressed:text-paper disabled:invisible [&_svg]:size-5",
  // the picture, then the bar that names the book. Kept low on a small
  // screen, so the answer and its buttons have the room
  camera:
    "relative mx-4 flex h-[clamp(9.5rem,30dvh,16rem)] flex-none flex-col overflow-hidden border-[2.5px] border-line bg-black",
  // every scan counts now: the whole frame says so
  cameraRapid: "border-ok! outline-[2.5px] outline-ok",
  video: "absolute inset-0 size-full object-cover",
  aim: "relative grid min-h-0 flex-1 place-items-center p-3",
  // the box the barcode goes in, drawn in ink like a manga panel's border
  frame:
    "relative aspect-[16/9] h-full max-w-full border-[3px] border-[#f3eee2] outline-[3px] outline-[#0e0c09] transition-colors duration-150 data-read:border-accent",
  laser:
    "absolute inset-x-[6%] h-0.5 animate-[scan-sweep_1.8s_ease-in-out_infinite_alternate] bg-accent motion-reduce:hidden",
  // Rapid add's "read!": a paper disc stamped in the middle of the frame, its
  // tick drawn in red, there and gone in 0.7s. Never in the way of a tap or
  // the camera. With motion turned down it simply shows, then goes
  tick: "pointer-events-none absolute top-1/2 left-1/2 grid size-16 -translate-1/2 animate-[scan-tick_0.7s_var(--ease-ink)_forwards] place-items-center rounded-full border-[3px] border-[#0e0c09] bg-[#f3eee2] text-accent shadow-[3px_3px_0_#0e0c09] motion-reduce:animate-none [&_path]:[stroke-dasharray:30] [&_path]:animate-[scan-tick-draw_0.26s_ease-out_0.1s_backwards] motion-reduce:[&_path]:animate-none [&_svg]:size-9 [&_svg]:[stroke-width:3]",
  // a word about the scanning itself, over the top of the picture
  notice:
    "absolute inset-x-8 top-2 z-10 m-0 bg-paper px-3 py-1.5 text-center text-[0.88rem] text-balance",
  // the book's name, in its answer's colour
  bar: "relative flex flex-none flex-wrap items-baseline justify-between gap-x-3 px-3 py-2 text-[#16140f]",
  barName: "line-clamp-2 min-w-0 text-[0.98rem] font-semibold",
  barNote: "text-[0.85rem]",
  blocked:
    "mx-4 grid flex-none gap-2 text-center text-[0.95rem] text-balance text-ink-soft",
  retry:
    "tap mx-auto min-h-11 px-1 text-[0.95rem] font-medium text-ink underline decoration-line-soft underline-offset-3 hover:decoration-current",
  typed: "mx-4 mt-3 grid flex-none grid-cols-[minmax(0,1fr)_auto] gap-2",
  input:
    "min-h-12 min-w-0 border-2 border-line bg-card px-3 font-mono text-[1rem] text-ink outline-none placeholder:text-muted focus-visible:border-accent",
  typedError: "col-span-full m-0 text-[0.88rem] text-accent",
  // the answer, then the books before it
  body: "flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-4 pb-3",
  ready: "m-0 text-center text-balance",
  readyTitle: "block text-[1.02rem] font-medium",
  readyLine: "text-[0.9rem] text-muted",
  tip: "mt-auto grid grid-cols-[3.25rem_minmax(0,1fr)] items-center gap-4 border-[1.5px] border-dashed border-line-soft px-4 py-3 text-[0.9rem] text-ink-soft",
  // his own printed colours, and a sticker's edge so his hair shows on the dark
  kenji:
    "printed [filter:drop-shadow(1px_0_0_var(--card))_drop-shadow(-1px_0_0_var(--card))_drop-shadow(0_-1px_0_var(--card))]",
  tipTitle: "block text-[1rem] font-semibold text-ink",
  answer: "grid flex-none gap-3.5",
  said: "grid gap-1 text-center",
  saidName: "text-[1rem] font-semibold",
  saidTitle:
    "font-brand text-[2.1rem] leading-[1.1] font-normal tracking-[1px] text-balance uppercase",
  saidLine: "text-[0.95rem] text-balance text-ink-soft",
  problem: "m-0 text-center text-[0.9rem] font-medium text-accent",
  buttons: "flex gap-3",
  button: "btn min-h-12 min-w-0 flex-1 px-3 text-[1rem]",
  fix: "tap mx-auto min-h-11 px-2 text-[0.9rem] text-ink-soft underline decoration-line-soft underline-offset-3 hover:decoration-current",
  list: "m-0 flex-none list-none p-0",
  row: "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-line-soft py-2",
  rowTitle: "line-clamp-2 text-[0.95rem] font-medium",
  rowNote: "block text-[0.84rem] text-muted",
  rowActions: "flex items-center gap-x-3",
  link: "tap min-h-11 px-1 text-[0.9rem] font-medium underline decoration-line-soft underline-offset-3 hover:decoration-current",
  foot: "grid flex-none gap-2 px-4 pt-2 pb-[max(0.9rem,env(safe-area-inset-bottom))]",
  rapid: "btn min-h-12 w-full text-[0.98rem] [&_svg]:size-5",
  rapidOn: "bg-ok! text-[#16140f]!",
  footer:
    "mt-1 flex items-center justify-between border-t border-line-soft pt-3",
};
