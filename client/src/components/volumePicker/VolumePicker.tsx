// Which volumes they own, on the add and edit forms: a little bookcase. Each
// volume is a spine on a shelf; theirs stand up inked, the rest lean pale.
// Tap a spine to stand it up or lay it down. Drag across spines to do a run
// at once ("up to 14" is a drag from 1 to 14): starting on one that's down
// stands them up, on one that's up lays them down. Shift-click fills
// everything between the last spine and this one. "Up to vol." types a run.
// Shelves wrap rather than scroll sideways, so on a phone a sideways drag
// paints and an up-and-down swipe still scrolls the page. Phones get
// smaller spines, ten to a row.
// The form reads `volumesOwned` and `ownedList` (comma separated) from its
// fields, as it reads everything else.
// A long run they own folds shut into one box, and so does a box set of
// theirs ("Box set 28–48"): locked until opened (lib/pickerShelves.ts).
// For a series collected as an edition (`edition`), the bookcase holds that
// edition's books instead, as the details page's shelf does: tap a book to
// own every volume in it (lib/editionShelf.ts). What the form sends is still
// volumes.
import { tick } from "../../lib/haptics";
import {
  useId,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  isSingleSlot,
  ownedCaption,
  shareOwned,
  slotName,
  spineOf,
  stateOf,
  toggleSlot,
  type EditionShelf,
} from "../../lib/editionShelf";
import { ownedOf, ownedVolumes, rangesText } from "../../lib/ownedVolumes";
import {
  boxKey,
  fullRuns,
  openFold,
  isLocked,
  keepShut,
  pickerRows,
  SHELF as MORE,
  shutBoxes,
  type PickerBox,
  type Run,
} from "../../lib/pickerShelves";
import { formStyles } from "../../styles/form";
import { volumePickerStyles as styles } from "./styles";
import Spine from "./Spine";

// spines to start with, and how many more each tap adds: whole shelves
const FIRST_SHOWN = 20;
// how far past the newest the list knows "Up to vol." goes
const PAST_THE_NEWEST = 3;
const roundUp = (n: number) => Math.ceil(n / MORE) * MORE;

const sorted = (set: Set<number>) => [...set].sort((a, b) => a - b);

type Start = { volumesOwned: number | null; ownedList?: number[] };

export function useVolumePicker(
  start: Start,
  // how many volumes are out, as far as the price list knows: the count
  // says "of 113". Not a limit: the list can lag behind what's out
  out?: number | null,
  // the edition they collect, and its books; null for single volumes
  edition: EditionShelf | null = null,
  // their box sets (lib/editionShelf.ts theirBoxSets): each shut in a box
  // until opened
  boxSets: PickerBox[] = [],
): {
  field: ReactNode;
  // the edit form's manga arrives after the page: start from it
  reset: (to: Start) => void;
  // the volumes ticked now
  owned: number[];
} {
  const [owned, setOwned] = useState<number[]>(() => ownedOf(start));
  // an edition's book they own part of, tapped: asked about before it's
  // completed
  const [asking, setAsking] = useState<number | null>(null);
  // another edition picked (the add form): a question about the last one's
  // book isn't this one's
  const lineKey = edition?.line.key ?? null;
  const [askingIn, setAskingIn] = useState(lineKey);
  // box sets: what was already theirs, or typed as "up to". Never mid-drag, so
  // nothing folds away from under a finger
  const [folds, setFolds] = useState<Run[]>(() => fullRuns(ownedOf(start)));
  // the box sets they've opened, by boxKey
  const [opened, setOpened] = useState<string[]>([]);
  const shut = shutBoxes(boxSets, owned, opened);
  const top = owned[owned.length - 1] ?? 0;
  const [shown, setShown] = useState(() =>
    Math.max(FIRST_SHOWN, roundUp(top + 1)),
  );
  const labelId = useId();
  // a drag in progress, like selecting text: from the spine it started on
  // to the one under the pointer, standing them up or laying them down.
  // Dragging back gives the spines it leaves back what they were before
  const painting = useRef<null | {
    from: number;
    up: boolean;
    before: number[];
    // a mouse: which way it drags decides, not the spine it started on (as
    // on the details page's shelf)
    byDirection?: boolean;
    // the spine it's over now: a tick each time that changes
    at: number | null;
    // it has been off the spine it started on
    left: boolean;
  }>(null);
  // the last spine touched, for shift-click
  const anchor = useRef<number | null>(null);
  // a finger that's just landed: a tap, a sideways drag, or the page
  // scrolling, which the first move tells apart
  const landed = useRef<{ v: number; x: number; y: number } | null>(null);

  const saved = ownedVolumes(null, owned);
  // a run from 1 shows as its number; with gaps the box waits to be typed in
  const run = !saved.ownedList.length ? saved.volumesOwned : null;
  const [upToText, setUpToText] = useState<string | null>(null);
  // what they owned when they started typing: each keystroke works from it,
  // so clearing the box to type a new number never loses anything
  const typingFrom = useRef<number[] | null>(null);
  if (askingIn !== lineKey) {
    setAskingIn(lineKey);
    setAsking(null);
    setUpToText(null);
  }

  const change = (vols: number[], up: boolean) =>
    setOwned((list) => {
      const next = new Set(list);
      for (const v of vols) {
        if (up) next.add(v);
        else next.delete(v);
      }
      return sorted(next);
    });
  const between = (a: number, b: number) =>
    Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => Math.min(a, b) + i);
  // the drag, now over spine `to`: the range set, everything else as it was
  // a fold or box set is locked until it's opened: a drag or shift-click
  // across it leaves its volumes alone, so "all yours" stays true
  const inBox = (v: number) => isLocked(v, folds, boxSets, shut);
  const paintTo = (to: number) => {
    const drag = painting.current;
    if (!drag) return;
    // a tick for each spine the drag reaches, as on the series page's shelf
    if (drag.at !== to) tick();
    drag.at = to;
    // back on the spine it started on after leaving it: the whole drag taken
    // back, that spine too (11 → 13 → 11 leaves 11 as it was)
    if (to === drag.from && drag.left) {
      setOwned(drag.before);
      return;
    }
    if (to !== drag.from) drag.left = true;
    const next = new Set(drag.before);
    // a mouse dragging on (to later volumes) stands up what it passes,
    // dragging back lays it down; back on the spine it started on, that one
    // is as the click left it
    const up = drag.byDirection && to !== drag.from ? to > drag.from : drag.up;
    for (const v of between(drag.from, to).filter((x) => !inBox(x))) {
      if (up) next.add(v);
      else next.delete(v);
    }
    setOwned(sorted(next));
  };
  const startPainting = (v: number, byDirection = false) => {
    painting.current = {
      from: v,
      up: !owned.includes(v),
      before: owned,
      byDirection,
      at: null,
      left: false,
    };
    paintTo(v);
    anchor.current = v;
    setUpToText(null);
    typingFrom.current = null;
  };
  const spineAt = (x: number, y: number) => {
    const el = document
      .elementFromPoint(x, y)
      ?.closest<HTMLElement>("[data-vol]");
    return el ? Number(el.dataset.vol) : null;
  };
  // mid-drag, a box set counts as its edge nearest where the drag began, so
  // a drag onto it still reaches every spine up to it (and never into it)
  const edgeAt = (x: number, y: number, from: number) => {
    const box = document
      .elementFromPoint(x, y)
      ?.closest<HTMLElement>("[data-box-from]");
    if (!box) return null;
    const first = Number(box.dataset.boxFrom);
    const last = Number(box.dataset.boxTo);
    return from > last ? last : first;
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const v = spineAt(e.clientX, e.clientY);
    if (v == null || e.button !== 0) return;
    if (e.pointerType === "touch") {
      landed.current = { v, x: e.clientX, y: e.clientY };
      return;
    }
    e.preventDefault();
    if (e.shiftKey && anchor.current != null) {
      change(
        between(anchor.current, v).filter((x) => !inBox(x)),
        true,
      );
      anchor.current = v;
      setUpToText(null);
      typingFrom.current = null;
    } else {
      startPainting(v, e.pointerType === "mouse");
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const start = landed.current;
    if (start) {
      const dx = Math.abs(e.clientX - start.x);
      const dy = Math.abs(e.clientY - start.y);
      if (dx < 6 && dy < 6) return;
      landed.current = null;
      // up and down is the page scrolling (it takes the pointer itself)
      if (dy >= dx) return;
      startPainting(start.v);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (!painting.current) return;
    const v =
      spineAt(e.clientX, e.clientY) ??
      edgeAt(e.clientX, e.clientY, painting.current.from);
    if (v != null) paintTo(v);
  };
  const stopPainting = () => {
    painting.current = null;
    landed.current = null;
  };
  // a finger that lifted without moving: a tap
  const onPointerUp = () => {
    const tap = landed.current;
    if (tap) {
      change([tap.v], !owned.includes(tap.v));
      anchor.current = tap.v;
      setUpToText(null);
      typingFrom.current = null;
    }
    stopPainting();
  };

  // typed: 1 to N stand up, and every volume they owned above N stays (own
  // 1-5 and 8, type 6: 1-6 and 8, never losing the 8). Fewer is done by
  // laying spines down. An empty box changes nothing. The shelves fit the
  // number, growing or shrinking back (50 then 30 leaves four, not six)
  const typeUpTo = (text: string) => {
    typingFrom.current ??= owned;
    const before = typingFrom.current;
    setUpToText(text);
    if (!text.trim()) {
      setOwned(before);
      setFolds(fullRuns(before));
      return;
    }
    // never far past what's out: the list can lag a few behind, but 5000
    // on One Piece isn't a shelf (and would fill every gap). The box shows
    // the number it came to
    const most =
      out && out > 0 ? Math.max(out + PAST_THE_NEWEST, ...before) : 999;
    const typed = Math.floor(Number(text));
    const n = Math.min(999, most, typed);
    if (!(n >= 1)) return;
    if (n < typed) setUpToText(String(n));
    const list = keepShut(
      [...ownedOf({ volumesOwned: n }), ...before.filter((v) => v > n)],
      shut,
    );
    setOwned(list);
    setFolds(fullRuns(list));
    setShown(Math.max(FIRST_SHOWN, roundUp(Math.max(n, ...list) + 1)));
  };

  const known = out && out > 0 ? Math.max(out, Math.ceil(top)) : null;
  // a short series shows just what's out, until they ask for more
  const [grown, setGrown] = useState(false);
  const spines = Array.from(
    {
      length: Math.max(
        known && !grown ? Math.min(shown, known) : shown,
        Math.ceil(top),
      ),
    },
    (_, i) => i + 1,
  );
  // whole volumes only, as the "of 113" counts them (10.5 and vol. 0 aren't)
  const ownedWhole = owned.filter((v) => Number.isInteger(v) && v >= 1).length;
  // the line under the picker: what's ticked, in words
  let said = "None yet";
  if (owned.length) {
    const ofKnown = known ? ` of ${known}` : "";
    said = `${ownedWhole}${ofKnown} on your shelf · vol. ${rangesText(owned)}`;
  } else if (known) said = `None yet · ${known} volumes out`;
  // Enter or Space on a spine (pointers are the shelf's)
  const keyToggle = (v: number, yours: boolean) => {
    change([v], !yours);
    anchor.current = v;
  };
  // ones like 10.5, which have no spine of their own
  const offShelf = owned.filter(
    (v) => !Number.isInteger(v) || v > spines.length,
  );

  const field = (
    <div className={styles.field} data-tour="volume-picker">
      <div className={styles.head}>
        <span className={formStyles.label} id={labelId}>
          Volumes you own{" "}
          {/* phones: the room goes to "Up to vol.", on the same line */}
          <span className={`${formStyles.optional} upto-480:hidden`}>
            (optional)
          </span>
        </span>
        <label className={styles.upTo}>
          Up to vol.
          <input
            className={styles.upToInput}
            inputMode="numeric"
            type="number"
            min="1"
            max="999"
            placeholder="e.g. 12"
            value={upToText ?? (run ? String(run) : "")}
            onChange={(e) => typeUpTo(e.target.value)}
            onBlur={() => {
              setUpToText(null);
              typingFrom.current = null;
            }}
          />
        </label>
      </div>
      {/* what the spines are, said once: a new reader took them for
          decoration */}
      <p className={styles.note} id={`${labelId}-how`}>
        Each spine is a volume. Tap the ones you own, or hold and slide to mark
        several.
      </p>
      {/* what the form sends */}
      <input
        type="hidden"
        name="volumesOwned"
        value={saved.volumesOwned ?? ""}
      />
      <input type="hidden" name="ownedList" value={saved.ownedList.join(",")} />
      <div
        className={styles.shelf}
        role="group"
        aria-labelledby={labelId}
        aria-describedby={`${labelId}-how`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={stopPainting}
        // only the shelf's own: a finger is held by the spine it landed on
        // until the shelf takes it, and that spine letting go isn't the end
        onLostPointerCapture={(e) => {
          if (e.target === e.currentTarget) stopPainting();
        }}
      >
        {pickerRows(spines.length, folds, boxSets, shut).map((row) => {
          if (row.kind === "fold") {
            const { run, from, to } = row;
            return (
              <button
                key={`box-${from}`}
                type="button"
                className={styles.box}
                data-box-from={from}
                data-box-to={to}
                aria-label={`Vols. ${from} to ${to}, all yours. Open to change`}
                onClick={() => setFolds((all) => openFold(all, run))}
              >
                <span className={styles.boxSet}>
                  <span className={styles.boxTitle}>
                    Vols. {from}–{to}
                  </span>
                  <span className={styles.boxNote}>all yours · open</span>
                </span>
              </button>
            );
          }
          if (row.kind === "box") {
            const range = rangesText(row.box.volumes);
            return (
              <button
                key={`set-${row.from}`}
                type="button"
                className={styles.box}
                data-box-from={row.from}
                data-box-to={row.to}
                aria-label={`Box set, vols. ${range}, all yours. Open to change`}
                onClick={() => setOpened((all) => [...all, boxKey(row.box)])}
              >
                <span className={`${styles.boxSet} ${styles.boxSetIsBox}`}>
                  <span className={styles.boxTitle}>Box set {range}</span>
                  <span className={styles.boxNote}>all yours · open</span>
                </span>
              </button>
            );
          }
          return spines
            .slice(row.from - 1, row.to)
            .map((v) => (
              <Spine
                key={v}
                volume={v}
                yours={owned.includes(v)}
                onKeyboard={keyToggle}
                boxed={boxSets.some(
                  (box) =>
                    opened.includes(boxKey(box)) && box.volumes.includes(v),
                )}
              />
            ));
        })}
      </div>
      <div className={styles.foot}>
        <p className={styles.said} aria-live="polite">
          {said}
        </p>
        <span className={styles.footActions}>
          <button
            type="button"
            className={styles.clear}
            onClick={() => {
              setGrown(true);
              setShown((n) => Math.max(n, spines.length) + MORE);
            }}
          >
            {/* every volume known to be out is already showing: these are
                spines past it, not ones that exist for sure */}
            {known && spines.length >= known
              ? `Show vols. ${spines.length + 1}–${spines.length + MORE}`
              : `Show ${MORE} more`}
          </button>
          {owned.length > 0 && (
            <button
              type="button"
              className={styles.clear}
              onClick={() => {
                setOwned([]);
                setFolds([]);
                // box sets too: Clear is the one way to take a shut one off
                setOpened(boxSets.map(boxKey));
                setUpToText(null);
                typingFrom.current = null;
                setShown(FIRST_SHOWN);
              }}
            >
              Clear
            </button>
          )}
        </span>
      </div>
      {offShelf.length > 0 && (
        <p className={styles.note}>Also: vol. {rangesText(offShelf)}</p>
      )}
      {/* past what's out (Look Back is one book): said, not stopped, as the
          count can lag behind a new volume */}
      {out != null && out > 0 && top > out && (
        <p className={styles.note} role="status">
          Only {out} {out === 1 ? "volume is" : "volumes are"} out as far as we
          know. Check vol. {Math.ceil(top)} is right.
        </p>
      )}
    </div>
  );

  // ---------- the same bookcase, holding an edition's books ----------
  const slots = edition?.slots ?? [];
  // the whole bookcase changed from an edition's books: the boxes single
  // volumes fold into, and "Up to vol.", start from what's theirs now
  const setFromBooks = (list: number[]) => {
    setOwned(list);
    setFolds(fullRuns(list));
    typingFrom.current = null;
  };
  const tapSlot = (number: number) => {
    const slot = slots[number - 1];
    if (!slot) return;
    if (stateOf(slot, owned) === "part") return setAsking(number);
    setAsking(null);
    setFromBooks(toggleSlot(slot, owned));
  };
  const askedSlot = asking ? slots[asking - 1] : null;
  // volumes with no book on this shelf (10.5, a vol. 0)
  const inASlot = new Set(slots.flatMap((slot) => slot.volumes));
  const offEditionShelf = owned.filter((v) => !inASlot.has(v));
  const editionField = edition && (
    <div className={styles.field} data-tour="volume-picker">
      <div className={styles.head}>
        <span className={formStyles.label} id={labelId}>
          Your shelf <span className={formStyles.optional}>(optional)</span>
        </span>
      </div>
      <p className={styles.note} id={`${labelId}-how`}>
        Each spine is a {edition.line.label} book. Tap the ones you own.
      </p>
      {/* what the form sends: volumes, as ever */}
      <input
        type="hidden"
        name="volumesOwned"
        value={saved.volumesOwned ?? ""}
      />
      <input type="hidden" name="ownedList" value={saved.ownedList.join(",")} />
      <div
        className={styles.shelf}
        role="group"
        aria-labelledby={labelId}
        aria-describedby={`${labelId}-how`}
      >
        {slots.map((slot, i) => (
          <Spine
            key={i}
            volume={i + 1}
            yours={stateOf(slot, owned) === "all"}
            onKeyboard={() => {}}
            book={{
              label: spineOf(slot),
              name: slotName(edition.line, slot, owned),
              share: shareOwned(slots, owned, i + 1),
              single: isSingleSlot(slot),
              onTap: () => tapSlot(i + 1),
            }}
          />
        ))}
      </div>
      {askedSlot && (
        <p className={styles.ask} role="group" aria-label="Own the whole book?">
          <span>
            {slotName(edition.line, askedSlot, owned)}. Own the whole book?
          </span>
          <button
            type="button"
            className={styles.clear}
            onClick={() => {
              setAsking(null);
              setFromBooks(toggleSlot(askedSlot, owned));
            }}
          >
            Yes, all of it
          </button>
          <button
            type="button"
            className={styles.clear}
            onClick={() => setAsking(null)}
          >
            No
          </button>
        </p>
      )}
      <div className={styles.foot}>
        <p className={styles.said} aria-live="polite">
          {owned.length ? ownedCaption(slots, owned) : "None yet"}
        </p>
        {owned.length > 0 && (
          <button
            type="button"
            className={styles.clear}
            onClick={() => {
              setFromBooks([]);
              setAsking(null);
            }}
          >
            Clear
          </button>
        )}
      </div>
      {offEditionShelf.length > 0 && (
        <p className={styles.note}>Also: vol. {rangesText(offEditionShelf)}</p>
      )}
    </div>
  );

  const reset = (to: Start) => {
    const list = ownedOf(to);
    setOwned(list);
    setFolds(fullRuns(list));
    setOpened([]);
    setUpToText(null);
    typingFrom.current = null;
    anchor.current = null;
    setShown(Math.max(FIRST_SHOWN, roundUp((list[list.length - 1] ?? 0) + 1)));
  };

  return { field: editionField || field, reset, owned };
}
