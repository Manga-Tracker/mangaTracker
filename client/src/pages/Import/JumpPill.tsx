// A long book import's way about its list, on a phone: a pill floating over
// the foot of the screen. Scrolling the list, "↓ Add 412 series" takes them
// down to the Add button; there, "↑ Back to top" takes them up to the list's
// top (Not found, Select all). Hidden on a short list and at either end of
// the page, and on a laptop, where the list scrolls in its own box. In the
// middle, so it never sits on a row's Edit. (The app's: its own JumpPill)
import { useEffect, useRef, useState } from "react";

// a list shorter than this is quick to scroll as it is
const LONG_FROM = 30;
// how much of the list must be on screen before the pill shows
const LIST_IN_VIEW = 150;
// the phone's tab bar and a gap: the pill sits above them
const OVER_TABS = 80;

type Way = "down" | "up" | null;

export function useJumpPill({
  rows,
  downLabel,
}: {
  rows: number;
  // "Add 412 series", or where the foot is while there's no Add yet
  downLabel: string;
}) {
  const top = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const [way, setWay] = useState<Way>(null);
  const long = rows > LONG_FROM;

  useEffect(() => {
    if (!long) return;
    const look = () => {
      const topAt = top.current?.getBoundingClientRect().top;
      const endAt = end.current?.getBoundingClientRect().top;
      if (topAt === undefined || endAt === undefined) return;
      const seen = window.innerHeight;
      const endInView = endAt < seen - OVER_TABS;
      const listInView = topAt + LIST_IN_VIEW < seen;
      setWay(
        listInView && !endInView
          ? "down"
          : endInView && topAt < -100
            ? "up"
            : null,
      );
    };
    look();
    window.addEventListener("scroll", look, { passive: true });
    window.addEventListener("resize", look);
    return () => {
      window.removeEventListener("scroll", look);
      window.removeEventListener("resize", look);
    };
  }, [long]);

  // (a list that's turned short keeps its last way, unshown)
  const shown = long ? way : null;
  const jump = () =>
    (shown === "down" ? end : top).current?.scrollIntoView({
      behavior: "smooth",
      block: shown === "down" ? "center" : "start",
    });

  const pill = shown && (
    <button
      type="button"
      onClick={jump}
      className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-1/2 z-30 hidden -translate-x-1/2 rounded-full bg-ink px-5 py-3 font-semibold text-paper shadow-[0_6px_18px_-6px_rgba(0,0,0,0.5)] upto-720:block"
    >
      {shown === "down" ? `↓ ${downLabel}` : "↑ Back to top"}
    </button>
  );

  return { top, end, pill };
}
