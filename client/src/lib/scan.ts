// A scanned (or typed) ISBN, onto the shelf: which series and volume it is
// (GET /api/prices/scan/:isbn, free sources only, never a paid search), then
// that volume marked theirs, or the series added with it. Each answer carries
// its own undo, which takes back only that one volume: anything scanned since
// stays.
import { apiFetch, getJson, HttpError } from "./api";
import { owns } from "./ownedVolumes";
import { takeBack, takeBackSeries, type Shelf } from "./scanUndo";
import { verdictOf, type Verdict } from "./scanCheck";
import { changeOwned, findOnShelf, type Owned } from "./shelf";
import type { Manga, ScannedBook } from "./types";
import { EDITION_WORDS, newBook } from "./books";
import { getBooks, removeBook, saveBooks } from "./booksApi";

// name: the series as their shelf names it ("One Piece", where the catalog
// may say "ONE PIECE")
export type ScanResult =
  | {
      kind: "marked" | "added";
      book: ScannedBook;
      name: string;
      // the series on their shelf, for its Edit link
      id: number;
      undo: () => Promise<void>;
    }
  | { kind: "already"; book: ScannedBook; name: string; id: number }
  // the app can't tell which volumes the book holds: nothing is on the shelf
  // until they say (ScanEdit), and their answer is kept for next time
  | { kind: "unsure"; book: ScannedBook; name: string }
  | { kind: "unknown"; isbn: string }
  // `full`: not a fault, a free account has used all its scans. Only adding
  // uses them, so checking still works
  | { kind: "failed"; isbn: string; full?: boolean };

// what one series on the shelf owns right now
const ownedNow = async (id: number): Promise<Owned> => {
  const { manga } = await getJson<{ manga: Manga }>(`/api/manga/${id}`);
  return { volumesOwned: manga.volumesOwned, ownedList: manga.ownedList ?? [] };
};

// the page's own shelf, for an undo (lib/scanUndo.ts has the steps)
const shelf: Shelf = {
  ownedNow,
  changeOwned: (id, change) => changeOwned(id, change, { named: true }),
  books: getBooks,
  removeBook,
  removeSeries: async (id) => {
    const gone = await apiFetch(`/api/manga/${id}`, { method: "DELETE" });
    if (!gone.ok) throw new Error("Couldn't take it off the shelf");
  },
};

// the scanned book itself, kept with its ISBN and edition (lib/books.ts). An
// undo needs no word here: a book whose volumes are no longer owned is dropped.
// A set's edition comes as "Box set" (server scanService.ts), the same word
const recordBook = (id: number, book: ScannedBook) => {
  const recorded = newBook(
    book.title,
    book.volumes,
    book.isbn13,
    book.edition === EDITION_WORDS.boxset,
  );
  const isEdition =
    recorded.edition === "omnibus" || recorded.edition === "deluxe";
  return saveBooks(id, [
    // where its title alone can't say which book of its edition it is, the
    // scan may know ("Vol. 29-31" is the fifteenth)
    isEdition && recorded.number === null
      ? { ...recorded, number: book.bookNumber ?? null }
      : recorded,
  ]);
};

// this volume, marked theirs on a series already on the shelf
async function markOn(
  id: number,
  name: string,
  owned: Owned,
  book: ScannedBook,
): Promise<ScanResult> {
  // a book holding two volumes may bring one they already had: undo takes
  // back only what this scan added
  const added = book.volumes.filter((v) => !owns(owned, v));
  // the volumes may be ticked by hand already: the book itself is still news
  if (!added.length) {
    await recordBook(id, book);
    return { kind: "already", book, name, id };
  }
  await changeOwned(id, { add: added, take: [] }, { named: true });
  await recordBook(id, book);
  return {
    kind: "marked",
    book,
    name,
    id,
    undo: () => takeBack(shelf, id, book, added),
  };
}

// ---------- checked first, nothing saved ----------

export type CheckResult =
  | {
      kind: "checked";
      book: ScannedBook;
      // as their shelf names it, or as it would
      name: string;
      verdict: Verdict;
    }
  | Extract<ScanResult, { kind: "unsure" | "unknown" | "failed" }>;

// a book whose volumes are known, against their shelf
export async function checkBook(book: ScannedBook): Promise<CheckResult> {
  try {
    const entry = await findOnShelf(book.series);
    // (its books only tell which of theirs the volumes are in: without them
    // the answer is still right)
    const books = entry ? await getBooks(entry.id).catch(() => []) : [];
    return {
      kind: "checked",
      book,
      name: entry?.name ?? book.shelfName,
      verdict: verdictOf(book, entry, books),
    };
  } catch {
    return { kind: "failed", isbn: book.isbn13 };
  }
}

// "Do I have this?": the scan's lookup, saving nothing and not counted as one
// of a free account's scans (the server's ?check=1)
export async function checkScan(isbn: string): Promise<CheckResult> {
  let book: ScannedBook;
  try {
    book = await getJson<ScannedBook>(`/api/prices/scan/${isbn}?check=1`);
  } catch (e) {
    return notFound(isbn, e);
  }
  if (book.unsure) return { kind: "unsure", book, name: book.shelfName };
  return checkBook(book);
}

// a checked book put right by hand (ScanEdit), or one the app couldn't tell
// the volumes of: checked again as what they say it is
export function checkAs(
  checked: Extract<CheckResult, { book: ScannedBook }>,
  change: { name: string; volumes: number[] },
): Promise<CheckResult> {
  if (checked.kind === "unsure") tellVolumes(checked.book, change.volumes);
  return checkBook(as(checked.book, change));
}

// then onto the shelf, as it was checked. The lookup is asked again as a scan
// that adds, which is what a free account's scans count
export async function addChecked(book: ScannedBook): Promise<ScanResult> {
  try {
    await getJson<ScannedBook>(`/api/prices/scan/${book.isbn13}`);
  } catch (e) {
    const missed = notFound(book.isbn13, e);
    return { ...missed, kind: "failed" };
  }
  return shelveBook(book);
}

// ---------- scanned straight onto the shelf ----------

export async function shelveScan(isbn: string): Promise<ScanResult> {
  let book: ScannedBook;
  try {
    book = await getJson<ScannedBook>(`/api/prices/scan/${isbn}`);
  } catch (e) {
    return notFound(isbn, e);
  }
  // never a guess on the shelf: the scan asks which volumes it holds
  if (book.unsure) return { kind: "unsure", book, name: book.shelfName };
  return shelveBook(book);
}

// the catalog doesn't know it, or nothing answered
const notFound = (
  isbn: string,
  e: unknown,
): Extract<ScanResult, { kind: "unknown" | "failed" }> => {
  const status = e instanceof HttpError ? e.status : 0;
  if (status === 404) return { kind: "unknown", isbn };
  return { kind: "failed", isbn, ...(status === 402 && { full: true }) };
};

// the book as they say it is: its series, and the volumes it holds
const as = (
  book: ScannedBook,
  change: { name: string; volumes: number[] },
): ScannedBook => ({
  ...book,
  unsure: false,
  volume: change.volumes[0]!,
  volumes: change.volumes,
  shelfName: change.name,
  // a novel goes by "<name> Light Novel" for the shelf match, as scanned
  series: book.lightNovel ? `${change.name} Light Novel` : change.name,
});

// what they said an unsure book holds is kept: theirs on their next scan of
// it, and everyone's once three readers say the same
const tellVolumes = (book: ScannedBook, volumes: number[]) =>
  void apiFetch("/api/manga/book-volumes", {
    method: "POST",
    body: { isbn13: book.isbn13, volumes },
  }).catch(() => {});

// a scan corrected by hand (ScanEdit): what it put on the shelf is taken
// back, and the series and volumes they chose go on instead
export async function editScan(
  scanned: Extract<ScanResult, { book: ScannedBook }>,
  change: { name: string; volumes: number[] },
): Promise<ScanResult> {
  if ("undo" in scanned) await scanned.undo();
  const { book } = scanned;
  const next = await shelveBook(as(book, change));
  if (scanned.kind === "unsure" && next.kind !== "failed")
    tellVolumes(book, change.volumes);
  return next;
}

// a book whose series and volumes are known, onto the shelf
async function shelveBook(book: ScannedBook): Promise<ScanResult> {
  const isbn = book.isbn13;
  try {
    const onShelf = await findOnShelf(book.series);
    if (onShelf)
      return await markOn(
        onShelf.id,
        onShelf.name,
        {
          volumesOwned: onShelf.volumesOwned,
          ownedList: onShelf.ownedList ?? [],
        },
        book,
      );
    // not on the shelf yet: on it, reading, owning this one volume
    const res = await apiFetch("/api/manga", {
      method: "POST",
      body: {
        name: book.shelfName,
        status: false,
        lightNovel: book.lightNovel,
        volumesOwned: Math.max(...book.volumes),
        ownedList: book.volumes,
      },
    });
    // already there under AniList's name for it: the server says which one
    if (res.status === 409) {
      const { id } = (await res.json()) as { id?: number };
      if (!id) return { kind: "failed", isbn };
      const owned = await ownedNow(id);
      return await markOn(id, book.shelfName, owned, book);
    }
    if (!res.ok) return { kind: "failed", isbn };
    const { id } = (await res.json()) as { id: number };
    await recordBook(id, book);
    return {
      kind: "added",
      book,
      id,
      name: book.shelfName,
      undo: () => takeBackSeries(shelf, id, book),
    };
  } catch {
    return { kind: "failed", isbn };
  }
}
