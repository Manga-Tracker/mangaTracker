// The stores under a series' cost box: whether they're open, whose copies
// they show (the singles' or the edition's, new or used), and those copies,
// asked for only once they're opened. No page code: the phone app's box uses
// it too
import { useEffect, useRef, useState } from "react";
import {
  checkCopies,
  getCopies,
  type Copy,
  type CopyKind,
} from "../../lib/copies";
import { isDemo } from "../../lib/demo";
import type { Way, WayKey } from "./costBoxRules";
import type { Checked } from "./seriesPageRules";

export function useStores(
  ways: Way[],
  // the way to start on
  startOn: WayKey,
  // showing from the start
  openAtFirst = false,
  // what a check of the stores found, for the page's own prices: its totals
  // change with the list, never one without the other
  onChecked?: (found: Checked) => void,
) {
  const [open, setOpen] = useState(openAtFirst);
  const [pickedWay, setPickedWay] = useState<WayKey | null>(null);
  const way = ways.find((w) => w.key === (pickedWay ?? startOn)) ?? ways[0]!;
  const { books, kinds } = way;
  const [picked, setPicked] = useState<CopyKind>("new");
  const kind = kinds.includes(picked) ? picked : (kinds[0] ?? "new");
  // by what was asked, so another kind or another run is its own answer
  const [answers, setAnswers] = useState<
    Record<string, Record<string, Copy> | "failed">
  >({});
  const isbns = books.map((b) => b.isbn13).join(",");
  // the demo's made-up shelf has no stores to send anyone to
  const offered = books.length > 0 && !isDemo();
  const asked = `${kind}:${isbns}`;
  const answer = answers[asked];
  const wanted = open && offered && !answer;
  useEffect(() => {
    if (!wanted) return;
    const keep = (got: Record<string, Copy> | "failed") =>
      setAnswers((all) => ({ ...all, [asked]: got }));
    getCopies(isbns.split(","), kind)
      .then(keep)
      .catch(() => keep("failed"));
  }, [wanted, asked, isbns, kind]);

  // The list is up at once, from saved prices. Then, once for each list
  // opened, the free stores are asked about the copies that need it, and it
  // all changes together when they've answered: never as they trickle in, and
  // not at all once a copy has been tapped, so nothing moves under a finger
  const life = useRef<AbortController | null>(null);
  useEffect(() => {
    const here = new AbortController();
    life.current = here;
    return () => here.abort();
  }, []);
  const started = useRef(new Set<string>());
  const tapped = useRef<string | null>(null);
  const [finished, setFinished] = useState<string[]>([]);
  const due =
    open &&
    offered &&
    !finished.includes(asked) &&
    typeof answer === "object" &&
    books.some(({ isbn13 }) => !answer[isbn13] || answer[isbn13].old);
  useEffect(() => {
    if (!due || started.current.has(asked)) return;
    started.current.add(asked);
    checkCopies(isbns.split(","), kind, life.current?.signal)
      .then((found) => {
        if (!found || tapped.current === asked) return;
        const gone = new Set(found.asked);
        setAnswers((all) => {
          const before = all[asked];
          if (typeof before !== "object") return all;
          const kept = Object.entries(before).filter(([i]) => !gone.has(i));
          return {
            ...all,
            [asked]: { ...Object.fromEntries(kept), ...found.copies },
          };
        });
        onChecked?.(
          Object.fromEntries(
            found.asked.map((i) => [
              i,
              { [kind]: found.copies[i]?.cents ?? null },
            ]),
          ),
        );
      })
      // the saved prices stay
      .catch(() => {})
      .finally(() => setFinished((all) => [...all, asked]));
  }, [due, asked, isbns, kind, onChecked]);

  return {
    // there's something to open
    offered,
    open,
    toggle: () => setOpen(!open),
    way,
    kind,
    showWay: (key: WayKey) => {
      setPickedWay(key);
      setOpen(true);
    },
    showKind: (next: CopyKind) => {
      setPicked(next);
      setOpen(true);
    },
    // what was asked, as a key for the list that shows it; its copies, once
    // they're in
    asked,
    answer,
    // the stores are being asked again
    checking: due,
    // a copy was followed to its store
    onTap: () => {
      tapped.current = asked;
    },
    retry: () =>
      setAnswers((all) =>
        Object.fromEntries(
          Object.entries(all).filter(([key]) => key !== asked),
        ),
      ),
  };
}
