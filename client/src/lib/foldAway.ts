// A box folding away before it's taken off the page (a sales strip
// closed): it fades and shrinks to nothing, its margins and its gap in the
// parent going too, so what's around it slides up instead of jumping. At
// once when the reader asks for less motion. Web only (it reads the DOM).
// While it folds it's marked data-folding (the margin column beside a
// strip moves with it then, marginColumn)
const FOLD_MS = 300;
// the site's --ease-ink
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";

const lessMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// the gap a flex or grid parent leaves for the box: none when it's alone
function gapOf(box: HTMLElement) {
  const parent = box.parentElement;
  if (!parent) return 0;
  const style = getComputedStyle(parent);
  if (!/flex|grid/.test(style.display)) return 0;
  const others = [...parent.children].some(
    (el) =>
      el !== box &&
      el instanceof HTMLElement &&
      getComputedStyle(el).display !== "none" &&
      !/absolute|fixed/.test(getComputedStyle(el).position),
  );
  return others ? parseFloat(style.rowGap) || 0 : 0;
}

export function foldAway(box: HTMLElement | null, done: () => void) {
  if (!box || lessMotion()) return done();
  const gap = gapOf(box);
  const fold = ["height", "margin", "padding", "border-width"]
    .map((part) => `${part} ${FOLD_MS}ms ${EASE}`)
    .concat(`opacity ${FOLD_MS * 0.6}ms ${EASE}`)
    .join(", ");
  box.dataset.folding = "";
  // from its height now, so the change can be animated. Clipped below only:
  // a stamp hanging over its top edge fades rather than being cut off
  Object.assign(box.style, {
    height: `${box.offsetHeight}px`,
    clipPath: "inset(-2rem -2rem 0 -2rem)",
    pointerEvents: "none",
    transition: fold,
  });
  void box.offsetHeight;
  Object.assign(box.style, {
    height: "0px",
    marginTop: "0px",
    // its gap, taken back as it goes
    marginBottom: `${-gap}px`,
    paddingTop: "0px",
    paddingBottom: "0px",
    borderTopWidth: "0px",
    borderBottomWidth: "0px",
    opacity: "0",
  });
  // a little after the fold ends, so its last pixels are drawn first
  window.setTimeout(() => {
    done();
    // still on the page (a strip keeping sales shown at other widths):
    // back as it was, for when those show
    window.setTimeout(() => {
      if (!box.isConnected) return;
      box.removeAttribute("style");
      delete box.dataset.folding;
    });
  }, FOLD_MS + 50);
}

// where focus goes from a box about to fold away (its close button goes
// with it): the next thing on the page a key reaches, else the page's title.
// Asked before it folds, so the box's own buttons aren't counted
const REACHABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';
export function focusAfter(box: HTMLElement): HTMLElement | null {
  const next = [...document.querySelectorAll<HTMLElement>(REACHABLE)].find(
    (el) =>
      !box.contains(el) &&
      box.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING &&
      el.offsetParent !== null,
  );
  if (next) return next;
  const title =
    document.querySelector<HTMLElement>("main h1") ??
    document.querySelector<HTMLElement>("h1");
  if (title && !title.hasAttribute("tabindex"))
    title.setAttribute("tabindex", "-1");
  return title;
}
