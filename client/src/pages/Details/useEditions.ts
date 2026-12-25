// The series' omnibus and deluxe lines, and which one this reader collects:
// the one they picked, or else the one their recorded books point to.
import { useEffect, useMemo, useState } from "react";
import { getJson } from "../../lib/api";
import { keepWhenAnswered, recalled } from "../../lib/seriesMemory";
import { getRecordedBooks } from "../../lib/booksApi";
import {
  editionPlan,
  guessEdition,
  mostlyInEditionBooks,
  onlyBooksLine,
  onlyLineInEnglish,
  ownsPartOfABook,
  soldOnlyInBooks,
  type EditionLine,
} from "../../lib/editions";
import type { OwnedBook } from "../../lib/books";

const NO_BOOKS: OwnedBook[] = [];
const boxSetsOf = (books: OwnedBook[]) =>
  books.filter((b) => b.edition === "boxset");
// how long the shelf waits for the series' edition lines (a publisher
// lookup can take up to a minute) before it's drawn from their books alone
export const LINES_WAIT_MS = 1500;

export function useEditions(
  // null: nothing to ask about (a light novel, or the page isn't loaded)
  name: string | null,
  mangaId: number | null,
  // what they picked: a line's key, "singles", or null for not chosen
  chosen: string | null | undefined,
  owned: number[],
  // the ISBN of each volume the catalog lists: shared ones mean there are
  // no singles in English (onlyLineInEnglish)
  listedIsbns: (string | null)[] = [],
  // with none owned: the volume their next chapter is in (editionPlan)
  readingFrom: number | null = null,
  // goes up when their recorded books may have changed: read again
  booksChanged = 0,
) {
  // the series' lines and their own recorded books come apart: the books
  // are quick and the shelf waits for them (`loaded`); the lines can be
  // slow (looked up from the publishers) and the shelf doesn't wait
  const [linesState, setLinesState] = useState<{
    name: string | null;
    lines: EditionLine[];
  }>({ name: null, lines: [] });
  // the series whose lines took too long (LINES_WAIT_MS): the shelf stops
  // waiting for them, and is drawn from their books until they come
  const [linesLate, setLinesLate] = useState<string | null>(null);
  const [state, setState] = useState<{
    mangaId: number | null;
    books: OwnedBook[];
    // the books shown since the page opened, by id
    seen: number[];
    // of those, the ones they've since unticked a volume of (keptWhole)
    unticked: OwnedBook[];
    // their box sets with a volume unticked: hidden, but kept by the server
    // while any volume of one is theirs (withHiddenBoxes)
    hiddenBoxes: OwnedBook[];
  }>({ mangaId: null, books: [], seen: [], unticked: [], hiddenBoxes: [] });

  // (each answer is kept for the next time the page opens:
  // lib/seriesMemory.ts)
  useEffect(() => {
    if (!name || !mangaId) return;
    const controller = new AbortController();
    const keepLines = keepWhenAnswered("lines", name);
    const late = setTimeout(() => setLinesLate(name), LINES_WAIT_MS);
    getJson<{ lines: EditionLine[] }>(
      `/api/prices/editions?${new URLSearchParams({ name })}`,
      controller.signal,
    )
      .then(({ lines }) => keepLines(lines ?? []))
      .catch(() => [])
      .then((lines) => {
        clearTimeout(late);
        if (!controller.signal.aborted) setLinesState({ name, lines });
      });
    return () => {
      clearTimeout(late);
      controller.abort();
    };
  }, [name, mangaId]);
  // their books, a light novel's too: Your books lists them (only a manga's
  // are drawn on the shelf, below)
  useEffect(() => {
    if (!mangaId) return;
    const controller = new AbortController();
    const keepBooks = keepWhenAnswered("books", mangaId);
    getRecordedBooks(mangaId, controller.signal)
      .then(({ books, unticked }) => ({ books: keepBooks(books), unticked }))
      .catch(() => ({ books: [] as OwnedBook[], unticked: [] as OwnedBook[] }))
      .then(({ books, unticked }) => {
        if (!controller.signal.aborted)
          setState({
            mangaId,
            books,
            seen: books.map((b) => b.id),
            unticked: [],
            hiddenBoxes: boxSetsOf(unticked),
          });
      });
    return () => controller.abort();
  }, [mangaId]);
  // their recorded books alone, after a change to them (a spine ticked, a
  // book added or removed): the lines don't need asking for again
  useEffect(() => {
    if (!mangaId || !booksChanged) return;
    const controller = new AbortController();
    const keepBooks = keepWhenAnswered("books", mangaId);
    getRecordedBooks(mangaId, controller.signal)
      .then(({ books, unticked }) => {
        keepBooks(books);
        setState((now) => {
          if (now.mangaId !== mangaId) return now;
          const seen = [...new Set([...now.seen, ...books.map((b) => b.id)])];
          return {
            ...now,
            books,
            seen,
            // (never a box set: one taken off whole is gone, one taken
            // off in part is its volumes, as singles)
            unticked: unticked.filter(
              (b) => seen.includes(b.id) && b.edition !== "boxset",
            ),
            hiddenBoxes: boxSetsOf(unticked),
          };
        });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [mangaId, booksChanged]);

  // asked for already this visit: what was said then, until the answers
  // come again (lib/seriesMemory.ts)
  const rememberedLines = name
    ? recalled<EditionLine[]>("lines", name)
    : undefined;
  const rememberedBooks = mangaId
    ? recalled<OwnedBook[]>("books", mangaId)
    : undefined;
  const fromMemory = useMemo(
    () =>
      rememberedBooks && {
        mangaId,
        books: rememberedBooks,
        seen: rememberedBooks.map((b) => b.id),
        unticked: NO_BOOKS,
        hiddenBoxes: NO_BOOKS,
      },
    [mangaId, rememberedBooks],
  );
  const shown = state.mangaId === mangaId ? state : fromMemory;
  const lines =
    linesState.name === name ? linesState.lines : (rememberedLines ?? []);
  // what the shelf waits for: their books, and the series' lines only when
  // they collect an edition (picked, or most of what they own in its books),
  // since only then is the shelf drawn from a line
  const booksKnown = Boolean(shown);
  const linesKnown =
    linesState.name === name ||
    rememberedLines !== undefined ||
    linesLate === name;
  // every book of theirs, for Your books; only a manga's (one with a name to
  // ask about) are drawn on the shelf and pick its edition
  const allBooks = shown?.books ?? NO_BOOKS;
  const books = name ? allBooks : NO_BOOKS;
  // (the same list from one draw to the next while nothing changed: the
  // shelf works its books out again only when it does)
  const keptWhole = useMemo(
    () =>
      shown && name
        ? [...shown.books, ...shown.unticked.map((b) => ({ ...b, kept: true }))]
        : NO_BOOKS,
    [shown, name],
  );
  const withHiddenBoxes = useMemo(
    () => (shown && name ? [...shown.books, ...shown.hiddenBoxes] : NO_BOOKS),
    [shown, name],
  );
  // sold only as books holding several volumes: its shelf is drawn from
  // that line, so it waits for the lines too, rather than as single
  // volumes first
  const booksOnly = soldOnlyInBooks(listedIsbns);
  const needsLines =
    (chosen != null && chosen !== "singles") ||
    (booksOnly && (chosen == null || chosen === "singles")) ||
    (booksKnown && mostlyInEditionBooks(books, owned));
  const guessed =
    chosen == null
      ? (guessEdition(lines, books, owned) ??
        onlyLineInEnglish(lines, listedIsbns))
      : null;
  // no single volumes to collect (onlyBooksLine): "singles", picked before
  // its line was whole, gives way to the books. Not while they own half a
  // book: those are volumes, ticked one by one
  const booksKey = onlyBooksLine(lines, listedIsbns);
  const booksLine = lines.find((l) => l.key === booksKey);
  const noSingles = Boolean(booksLine && !ownsPartOfABook(booksLine, owned));
  const key =
    chosen === "singles" && noSingles ? booksKey : (chosen ?? guessed);
  const line = lines.find((l) => l.key === key) ?? null;
  return {
    // their recorded books are known (or there's nothing to ask: no name
    // yet, a light novel): until then the shelf waits, rather than drawing
    // as single volumes and jumping to their box set or big books a moment
    // later
    loaded: !name || !mangaId || (booksKnown && (!needsLines || linesKnown)),
    lines,
    line,
    // "single volumes" isn't offered: the series has none
    noSingles,
    // the books they've recorded, for the names over the shelf's spines
    books,
    // and with a light novel's, for the list of what they own (Your books)
    allBooks,
    // their books and their hidden box sets (one with a volume unticked):
    // what a change that lets a box set go (server mangaQueries.ts
    // dropEmptyBoxSets) is checked against, for its Undo to record it again
    withHiddenBoxes,
    // what the shelf is drawn from (slotsOf): their books, and any shown
    // since the page opened that they've unticked a volume of. Unticking
    // VIZBIG 7 on a Definitive shelf leaves it one empty book, so a tap
    // ticks it back, rather than three volumes to tick one by one. Open the
    // page again and it's those three volumes
    keptWhole,
    // they collect an edition, known even before its line is (offline, it
    // may be missing): picked, or their recorded edition books hold at least
    // half of what they own, as guessEdition decides it
    collects:
      chosen != null
        ? chosen !== "singles"
        : mostlyInEditionBooks(books, owned),
    // picked for them from their books, until they choose
    guessed: Boolean(line && guessed),
    plan: line ? editionPlan(line, owned, readingFrom) : null,
  };
}

export type Editions = ReturnType<typeof useEditions>;
