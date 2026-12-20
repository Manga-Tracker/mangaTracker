// The stores under a series' cost box: whether they're open, whose copies
// they show (the singles' or the edition's, new or used), and those copies,
// asked for only once they're opened. No page code: the phone app's box uses
// it too
import { useEffect, useState } from "react";
import { getCopies, type Copy, type CopyKind } from "../../lib/copies";
import { isDemo } from "../../lib/demo";
import type { Way, WayKey } from "./costBoxRules";

export function useStores(
  ways: Way[],
  // the way to start on
  startOn: WayKey,
  // showing from the start
  openAtFirst = false,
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
    retry: () =>
      setAnswers((all) =>
        Object.fromEntries(
          Object.entries(all).filter(([key]) => key !== asked),
        ),
      ),
  };
}
