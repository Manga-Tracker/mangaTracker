// The little shelf beside the title: a book for every volume, ticked when
// they own it, with a line under it saying how many. A slide across several
// books at once can be undone for a few seconds (a swipe meant to scroll, on
// a phone, would otherwise tick a row of them).
// For someone collecting an edition (`edition`), the books are that
// edition's: 12 VIZBIGs, not 37 volumes. What they own is still saved as
// volumes; lib/editionShelf.ts turns one into the other, both ways.
import { useCallback, useRef, useState, type CSSProperties } from "react";
import Toast from "../../components/toast/Toast";
import { toastAction } from "../../components/toast/toastStyles";
import { shortEditionName } from "../../lib/editionShort";
import VolumeShelf from "../../components/volumeShelf/VolumeShelf";
import { recordedAgain, type NewBook, type OwnedBook } from "../../lib/books";
import { recordBoxSetsAgain } from "../../lib/booksApi";
import { orOffline } from "../../lib/offline";
import {
  boxSetsTakenOff,
  isBoxSlot,
  isSingleSlot,
  placeInSlots,
  shareOwned,
  slotName,
  slotOfVolume,
  slotsIn,
  spineOf,
  stateOf,
  toggleSlot,
  volumesAfterPaint,
  type EditionShelf,
  runLabelOf,
  SINGLES_LINE,
  booksOnlyCaption,
} from "../../lib/editionShelf";
import { rangesText } from "../../lib/ownedVolumes";
import { readLocal, writeLocal } from "../../lib/prefs";
import {
  BOOK,
  BOX_EXTRA,
  LONE_BOX,
  pageScale,
  SHORT_GROW,
} from "../../lib/volumeShelf";
import { detailsStyles as styles } from "./styles";
import type { useOwnedVolumes } from "./useOwnedVolumes";

// the shelf's least width beside the title, so its caption reads in a line or two
const SHELF_MIN = 208;
// and its most: 28 volumes keep books 20px wide, room for a readable number
const SHELF_MAX = 560;
// an edition's book on the shelf: thicker than a single volume's 22px
const EDITION_BOOK = 30;
// remembered in the browser once they've ticked a book
const SHELF_HINT_KEY = "shelfHint";
// paints this close together are one slide
const SLIDE_GAP_MS = 1200;

// what a slide across the books did, for its Undo note: "6 volumes marked
// yours", "3 volumes taken off your shelf"
function slideText(before: number[], now: number[]) {
  const added = now.filter((v) => !before.includes(v)).length;
  const removed = before.filter((v) => !now.includes(v)).length;
  const volumes = (n: number) => `${n} ${n === 1 ? "volume" : "volumes"}`;
  if (added && !removed) return `${volumes(added)} marked yours`;
  if (removed && !added) return `${volumes(removed)} taken off your shelf`;
  return `${volumes(added + removed)} changed`;
}

type Props = {
  mangaId: number;
  name: string;
  // the volumes they own
  owned: number[];
  // how many books the shelf draws
  total: number;
  // false while that's a guess (the real number is on its way, or we don't
  // know the series): the caption then doesn't say "of 10"
  totalKnown: boolean;
  // ticks a volume, or sets the whole list, and saves it
  ownedVolumes: ReturnType<typeof useOwnedVolumes>;
  // where they are, marked on the shelf and said in the caption: the volume
  // their chapter is in ("reading"), or the one they've read up to
  place?: { volume: number; kind: "reading" | "read up to" } | null;
  // the edition they collect, and its books on this shelf; null for single
  // volumes
  edition?: EditionShelf | null;
  // the series is sold only as this edition's books (useEditions noSingles):
  // the caption counts them
  booksOnly?: boolean;
  // single volumes ordered and on their way: drawn as such
  ordered?: number[];
  // the app's "Your shelf" heading; the Volumes tab's rows have their own
  heading?: boolean;
  // a phone's page of books opens near this volume (the Volumes tab: their
  // first gap, or where its bar was tapped)
  opensAt?: number | null;
  // their recorded books, hidden box sets too (useEditions
  // withHiddenBoxes): a box set tapped off is recorded again by its Undo
  books?: OwnedBook[];
  // their recorded books aren't known yet (useEditions loaded): the shelf
  // keeps its room but isn't drawn, so it doesn't jump from single volumes
  // to their box set or big books a moment after the page opens
  waiting?: boolean;
};

export default function ShelfBox({
  mangaId,
  name,
  owned,
  total,
  totalKnown,
  ownedVolumes,
  place = null,
  edition = null,
  booksOnly = false,
  ordered = [],
  heading = true,
  opensAt = null,
  books: recorded = [],
  waiting = false,
}: Props) {
  // the part-owned book they tapped: asked about before it's completed
  // (with the edition it's a book of: the question goes if they switch)
  const [asked, setAsked] = useState<{ line: string; slot: number } | null>(
    null,
  );
  const asking = asked && asked.line === edition?.line.key ? asked.slot : null;
  const setAsking = (slot: number | null) =>
    setAsked(slot && edition ? { line: edition.line.key, slot } : null);
  // "Tap a book to mark it yours": said until they've done it once on this
  // device. Nothing else on the page says the books can be pressed
  const [knowsTheShelf, setKnowsTheShelf] = useState(
    () => readLocal(SHELF_HINT_KEY) === "done",
  );
  const usedTheShelf = () => {
    if (knowsTheShelf) return;
    writeLocal(SHELF_HINT_KEY, "done");
    setKnowsTheShelf(true);
  };
  // what they owned before the slide going on now, and their books then (a
  // box set the slide takes off whole is gone from them once it's saved)
  const slideStart = useRef<number[] | null>(null);
  const slideBooks = useRef<OwnedBook[]>([]);
  const slideEndTimer = useRef(0);
  // what Undo would put back; null when there's nothing to undo. Offered in
  // the app's own note at the foot of the screen (Toast), which goes by itself.
  // A box set tapped off is let go by the server: `books` records it again
  const [undo, setUndo] = useState<{ to: number[]; books: NewBook[] } | null>(
    null,
  );
  const dropUndo = useCallback(() => setUndo(null), []);
  // an Undo on its way: a second press (a double tap) does nothing, so a
  // box set is never recorded twice
  const undoing = useRef(false);
  // an Undo whose box set couldn't be recorded again: said, and its
  // volumes left off rather than put back without their box
  const [boxNotBack, setBoxNotBack] = useState(false);
  const dropBoxNotBack = useCallback(() => setBoxNotBack(false), []);

  // one slide is many paints close together: what they owned before the
  // first is what Undo gives back
  const paint = (
    next: number[],
    // whether this was a slide across several, which Undo is for. An
    // edition's shelf says (one tap there is several volumes)
    wasSlide?: boolean,
  ) => {
    usedTheShelf();
    if (slideStart.current == null) {
      slideStart.current = owned;
      slideBooks.current = recorded;
    }
    const before = slideStart.current;
    // the slide lasts until the paints stop coming for a moment
    clearTimeout(slideEndTimer.current);
    slideEndTimer.current = window.setTimeout(() => {
      slideStart.current = null;
    }, SLIDE_GAP_MS);

    ownedVolumes.paint(next);
    const added = next.filter((v) => !before.includes(v)).length;
    const removed = before.filter((v) => !next.includes(v)).length;
    setUndo(
      (wasSlide ?? added + removed > 1)
        ? { to: before, books: boxesBack(slideBooks.current, before, next) }
        : null,
    );
  };

  // halves and specials (10.5, vol. 0) aren't books on the shelf: said instead
  const offShelf = owned.filter((v) => !Number.isInteger(v) || v < 1);
  const onShelf = owned.length - offShelf.length;

  // ---------- seen through an edition ----------
  const slots = edition?.slots ?? [];
  // the box sets a change took off whole, for its Undo to record again
  const boxesBack = (books: OwnedBook[], before: number[], next: number[]) =>
    boxSetsTakenOff(books, before, next).map(recordedAgain);
  const tapSlot = (number: number) => {
    const slot = slots[number - 1];
    if (!slot) return;
    usedTheShelf();
    setUndo(null);
    // one volume of a book they tapped: completing it is asked, not assumed
    if (stateOf(slot, owned) === "part") return setAsking(number);
    setAsking(null);
    const next = toggleSlot(slot, owned);
    ownedVolumes.paint(next);
    // a box set is many volumes at one tap: offered back, as a slide is,
    // the box itself with them
    if (isBoxSlot(slot))
      setUndo({ to: owned, books: boxesBack(recorded, owned, next) });
  };
  // A slide (and a mouse's click, which the shelf treats as a short slide)
  // left exactly these slots standing. One that only stood up a book they
  // own part of is the same question as a tap on it
  const paintSlots = (standing: number[]) => {
    const before = slotsIn(slots, owned, "all");
    const stoodUp = standing.filter((n) => !before.includes(n));
    const laidDown = before.filter((n) => !standing.includes(n));
    const only = stoodUp.length === 1 && !laidDown.length ? stoodUp[0]! : null;
    if (only && stateOf(slots[only - 1]!, owned) === "part") {
      usedTheShelf();
      return setAsking(only);
    }
    setAsking(null);
    // one book stood up or laid down is a tap, not a slide to undo; a box
    // set is many volumes at once, offered back as a slide is
    const wasSlide =
      stoodUp.length + laidDown.length > 1 ||
      [...stoodUp, ...laidDown].some((n) => isBoxSlot(slots[n - 1]!));
    paint(
      volumesAfterPaint(slots, owned, standing),
      wasSlide || slideStart.current != null,
    );
  };
  const askedSlot = asking ? slots[asking - 1] : null;
  const placeInEdition = edition ? placeInSlots(slots, place) : null;
  // "You own 2 of 7": in the app it stands beside the section's heading, and
  // the caption keeps the rest (where they are, any extras)
  const singlesCount = `You own ${onShelf}${
    totalKnown ? ` of ${total} volumes` : ` volume${onShelf === 1 ? "" : "s"}`
  }`;
  // seen as single volumes (their big books standing among them): counted
  // as volumes, as singles are
  const asSingles = edition?.line.key === SINGLES_LINE.key;
  // seen as an edition: no count, only where they are (a count of books
  // across two editions, "6 of 12", read as 6 of that edition's 12)
  // (but a series sold only as these books has no other count to mistake
  // it for: "You own 0 of 8 books")
  const ownCount =
    edition && !asSingles
      ? booksOnly
        ? booksOnlyCaption(slots, owned)
        : null
      : singlesCount;

  const books = edition ? slots.length : total;
  // a tablet's page is drawn bigger (index.css): its books and room too
  const scale = pageScale();
  const bookWidth = (edition ? EDITION_BOOK : BOOK) * scale;
  // the books' own room, a box set's extra width counted in (a series
  // that's one box set is one box, not one book's width)
  const boxes = edition ? slots.filter(isBoxSlot).length : 0;
  // (a series that's one box set and nothing else: the box is drawn wide)
  const loneBox = edition && slots.length === 1 && boxes === 1;
  const booksRoom = loneBox
    ? LONE_BOX * scale
    : // (room for a short shelf's books to grow: VolumeShelf SHORT_GROW)
      books * bookWidth * SHORT_GROW + boxes * BOX_EXTRA;
  // the room a short series' books need, but never so little that the
  // caption under them breaks a word to a line
  const width = Math.min(
    SHELF_MAX * scale,
    Math.max(booksRoom, SHELF_MIN * scale),
  );

  return (
    <div
      // (eased in once their books are known, at once with less motion)
      className={`${styles.shelf} transition-opacity duration-150 ease-ink motion-reduce:transition-none ${waiting ? "pointer-events-none opacity-0" : "opacity-100"}`}
      style={{ "--shelf-w": `${width}px` } as CSSProperties}
    >
      {/* the app's section heading (index.css .app-section-title) */}
      {heading && (
        <h2 className="app-only app-section-title app-shelf-head">
          <span>Your shelf</span>
          {ownCount && <span className="app-shelf-count">{ownCount}</span>}
        </h2>
      )}
      {/* the books keep to their own width, centred over the caption,
          which gets the room: the same space either side */}
      <div
        className="mx-auto"
        style={{ maxWidth: booksRoom }}
        data-tour="spines"
      >
        {edition ? (
          <VolumeShelf
            // a different shelf for each edition: the slide and the page it
            // was on belong to the one they were looking at
            key={`${mangaId}-${edition.line.key}`}
            total={slots.length}
            owned={slotsIn(slots, owned, "all")}
            // a book whose missing volumes are all ordered: on its way
            ordered={slots.flatMap((slot, i) => {
              const missing = slot.volumes.filter((v) => !owned.includes(v));
              return missing.length && missing.every((v) => ordered.includes(v))
                ? [i + 1]
                : [];
            })}
            onToggle={tapSlot}
            onPaint={paintSlots}
            name={name}
            here={placeInEdition?.slot ?? null}
            opensAt={opensAt == null ? null : slotOfVolume(slots, opensAt)}
            slots={{
              bookWidth: EDITION_BOOK,
              spine: (n) => spineOf(slots[n - 1]!),
              // a long edition name is cut short to fit over a spine
              runName: (n) => {
                const label = runLabelOf(slots[n - 1]!, edition.line);
                return label.length > 10 ? shortEditionName(label) : label;
              },
              // for a run too narrow for its whole name ("Def.")
              shortRunName: (n) =>
                shortEditionName(runLabelOf(slots[n - 1]!, edition.line)),
              name: (n) => slotName(edition.line, slots[n - 1]!, owned),
              share: (n) => shareOwned(slots, owned, n),
              isSingle: (n) => isSingleSlot(slots[n - 1]!),
              isBox: (n) => isBoxSlot(slots[n - 1]!),
            }}
          />
        ) : (
          <VolumeShelf
            key={mangaId}
            total={total}
            owned={owned}
            onToggle={(volume) => {
              usedTheShelf();
              setUndo(null);
              ownedVolumes.toggle(volume);
            }}
            onPaint={paint}
            name={name}
            here={place?.volume ?? null}
            ordered={ordered}
            opensAt={opensAt}
          />
        )}
      </div>
      {/* what the shelf says, in words: how many of how many, and any halves
          or specials it has no book for */}
      <p className={styles.shelfCaption}>
        {edition ? (
          <span>
            {/* "Read up to book 4 · You own 4 of 12". Once every book is
                theirs, only where they are: "Read up to book 12" */}
            {placeInEdition && (
              <span className={styles.shelfPlace}>{placeInEdition.text}</span>
            )}
            {/* singles with their big books among them: counted as
                volumes, beside the heading in the app (ownCount) */}
            {ownCount && (
              <span className={heading ? "app-web-only" : undefined}>
                {placeInEdition && (
                  // hidden with the place on a phone
                  <span className="upto-720:hidden"> · </span>
                )}
                {ownCount}
              </span>
            )}
            {offShelf.length > 0 &&
              `, plus vol${offShelf.length > 1 ? "s" : ""}. ${rangesText(offShelf)}`}
          </span>
        ) : (
          <span>
            {/* where they are first, in the marker's red: "Read up to vol. 2" */}
            {place && (
              <span className={styles.shelfPlace}>
                {place.kind === "reading" ? "Reading" : "Read up to"} vol.{" "}
                {place.volume}
              </span>
            )}
            {/* said beside the heading in the app (ownCount) */}
            <span className={heading ? "app-web-only" : undefined}>
              {place && (
                // hidden with the place on a phone
                <span className="upto-720:hidden"> · </span>
              )}
              {ownCount}
            </span>
            {offShelf.length > 0 &&
              `, plus vol${offShelf.length > 1 ? "s" : ""}. ${rangesText(offShelf)}`}
          </span>
        )}
        {/* they tapped a book they own part of: what they have of it, and
            the question, before anything changes */}
        {edition && askedSlot && (
          <span
            className={styles.shelfAsk}
            role="group"
            aria-label="Own the whole book?"
          >
            <span>
              {slotName(edition.line, askedSlot, owned)}. Own the whole book?
            </span>
            <button
              type="button"
              className={styles.chaptersToo}
              onClick={() => {
                setAsking(null);
                ownedVolumes.paint(toggleSlot(askedSlot, owned));
              }}
            >
              Yes, all of it
            </button>
            <button
              type="button"
              className={styles.chaptersToo}
              onClick={() => setAsking(null)}
            >
              No
            </button>
          </span>
        )}
        {/* (not once every volume is theirs: nothing left to mark) */}
        {!knowsTheShelf && !(totalKnown && onShelf >= total) && (
          <span className={styles.shelfHint}>Tap a book to mark it yours.</span>
        )}
      </p>
      {undo && (
        // one note a slide: a new slide starts it again
        <Toast key={undo.to.join()} onGone={dropUndo}>
          <span className="min-w-0">{slideText(undo.to, owned)}</span>
          <button
            type="button"
            className={toastAction}
            onClick={async () => {
              if (undoing.current) return;
              undoing.current = true;
              setUndo(null);
              try {
                // a box set first, once the save that took it off is done,
                // so its volumes come back as the box's (lib/books.ts
                // boxSetsBack)
                const back = await recordBoxSetsAgain(
                  mangaId,
                  undo.books,
                  ownedVolumes.settled,
                );
                if (back) ownedVolumes.paint(undo.to);
                else setBoxNotBack(true);
              } finally {
                undoing.current = false;
              }
            }}
          >
            Undo
          </button>
        </Toast>
      )}
      {boxNotBack && (
        <Toast key="box-not-back" onGone={dropBoxNotBack}>
          <span className="min-w-0">
            {orOffline("Couldn't put the box set back.")}
          </span>
        </Toast>
      )}
    </div>
  );
}
