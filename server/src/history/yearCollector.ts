// The collector's side of a year in manga (yearRules.ts): what joined the
// shelf and when, from its dated history (shelf_events). Pure, so it can be
// tested on its own; yearOf.ts reads the rows and the catalog.
//
// What counts as joining the shelf: a volume ticked ("owned" +1), and the
// volumes a series came with when it was added by hand ("added"). Never an
// import ("imported"): a library brought over wasn't bought that year.
import type { YearEvent } from "./yearRules.js";

// A big book a volume is in (Berserk Deluxe 1 holds vols. 1 to 3): such a
// book joins the shelf as one book, however many volumes it holds
export type BookRef = {
  key: string;
  // its edition ("Deluxe"); empty for a book the series is only sold as
  // (Vinland Saga's hardcovers hold two volumes each)
  label: string;
  number: number | null;
  isbn13: string | null;
  // the series' volumes it holds
  volumes?: number[];
};
export type BookOf = (
  mangaId: number | null | undefined,
  volume: number | null | undefined,
) => BookRef | null;

// one thing that joined the shelf: a volume (its number known), a big book,
// or a series added with some volumes at once (which ones isn't recorded,
// so no number)
export type Joined = {
  series: string;
  volume: number | null;
  amount: number;
  at: Date;
  book?: BookRef;
};

// a cover for a volume or a series, from the catalog and the shelf
export type CoverOf = (
  series: string,
  volume: number | null,
) => { image: string | null; isbn13: string | null };

export type JoinedShown = {
  series: string;
  volume: number | null;
  // a big book: its edition and number ("Deluxe", 1), for its tab
  edition?: { label: string; number: number | null };
  // a book the series is only sold as: the volumes it holds ("Vols. 1–2")
  holds?: { from: number; to: number };
  // more than one: a series added with that many volumes at once
  amount: number;
  image: string | null;
  isbn13: string | null;
};

// a day or a month of them, shown as a strip of covers
export type JoinedRun = {
  // the day ("2026-11-21") or the month (1 to 12)
  when: string | number;
  count: number;
  books: JoinedShown[];
};

// a haul or a busy month is only one from this many books
export const AT_LEAST = 3;
// the most covers a strip of them shows
export const MOST_SHOWN = 24;

const dayOf = (d: Date) => d.toISOString().slice(0, 10);

// what joined the shelf, in order. A volume ticked and then taken off again
// didn't join: the tick is dropped (as the year's total nets it out). The
// volumes of one big book are that book, joining once (`bookOf`)
export function joinedOf(
  events: YearEvent[],
  bookOf: BookOf = () => null,
): Joined[] {
  const inOrder = [...events].sort((a, b) => a.at.getTime() - b.at.getTime());
  const joined: (Joined | null)[] = [];
  // where each volume's latest tick sits in `joined`, to drop it if undone;
  // and each series' latest add, for a volume it came with taken off
  const tickAt = new Map<string, number>();
  const addedAt = new Map<string, number>();
  // each big book's place in `joined`, and how many of its volumes are ticked
  const bookAt = new Map<string, { at: number; ticked: number }>();
  const bookOfTick = new Map<string, string>();
  for (const e of inOrder) {
    if (e.kind === "added" && e.amount > 0) {
      addedAt.set(e.series, joined.length);
      joined.push({
        series: e.series,
        volume: null,
        amount: e.amount,
        at: e.at,
      });
    }
    if (e.kind !== "owned") continue;
    const key = `${e.series}:${e.volume ?? ""}`;
    const book = bookOf(e.mangaId, e.volume);
    if (book && e.amount > 0) {
      bookOfTick.set(key, book.key);
      const had = bookAt.get(book.key);
      if (had) had.ticked++;
      else {
        bookAt.set(book.key, { at: joined.length, ticked: 1 });
        joined.push({
          series: e.series,
          volume: null,
          amount: 1,
          at: e.at,
          book,
        });
      }
      continue;
    }
    if (e.amount < 0 && bookOfTick.has(key)) {
      // a volume of a big book taken off: the book goes once none are left
      const bookKey = bookOfTick.get(key)!;
      bookOfTick.delete(key);
      const had = bookAt.get(bookKey);
      if (had && --had.ticked === 0) {
        joined[had.at] = null;
        bookAt.delete(bookKey);
      }
      continue;
    }
    if (e.amount > 0) {
      tickAt.set(key, joined.length);
      joined.push({
        series: e.series,
        volume: e.volume ?? null,
        amount: 1,
        at: e.at,
      });
    } else if (tickAt.has(key)) {
      joined[tickAt.get(key)!] = null;
      tickAt.delete(key);
    } else if (addedAt.has(e.series)) {
      // one the series came with: that add brought one fewer
      const at = addedAt.get(e.series)!;
      const add = joined[at];
      if (add && add.amount > 1)
        joined[at] = { ...add, amount: add.amount - 1 };
      else {
        joined[at] = null;
        addedAt.delete(e.series);
      }
    }
  }
  return joined.filter((j): j is Joined => j !== null);
}

// What joined, less what has left since, whenever that was (a volume sold in
// January leaves last year's haul too). `ownedOf`: the volumes of a series
// on the shelf now. Which ones a series came with isn't known, so that's
// never more than it has
export const stillHere = (
  joined: Joined[],
  ownedOf: (series: string) => ReadonlySet<number>,
): Joined[] =>
  joined.flatMap((j) => {
    const owned = ownedOf(j.series);
    if (j.volume !== null) return owned.has(j.volume) ? [j] : [];
    const amount = Math.min(j.amount, owned.size);
    return amount > 0 ? [{ ...j, amount }] : [];
  });

const shown = (joined: Joined[], coverOf: CoverOf): JoinedShown[] =>
  joined.map((j) =>
    j.book
      ? {
          series: j.series,
          volume: null,
          ...(j.book.label
            ? { edition: { label: j.book.label, number: j.book.number } }
            : j.book.volumes?.length
              ? {
                  holds: {
                    from: Math.min(...j.book.volumes),
                    to: Math.max(...j.book.volumes),
                  },
                }
              : {}),
          amount: 1,
          // the book's own cover, by its ISBN (prices covers.ts)
          image: j.book.isbn13
            ? `/api/prices/cover/${j.book.isbn13}`
            : coverOf(j.series, null).image,
          isbn13: j.book.isbn13,
        }
      : {
          series: j.series,
          volume: j.volume,
          amount: j.amount,
          ...coverOf(j.series, j.volume),
        },
  );

// the group with the most volumes, the earliest on a tie; null under AT_LEAST
function biggest<K extends string | number>(
  joined: Joined[],
  keyOf: (j: Joined) => K,
  coverOf: CoverOf,
): JoinedRun | null {
  const groups = new Map<K, Joined[]>();
  for (const j of joined) {
    const key = keyOf(j);
    groups.set(key, [...(groups.get(key) ?? []), j]);
  }
  let best: [K, Joined[]] | null = null;
  const countOf = (list: Joined[]) => list.reduce((n, j) => n + j.amount, 0);
  for (const entry of groups)
    if (!best || countOf(entry[1]) > countOf(best[1])) best = entry;
  if (!best || countOf(best[1]) < AT_LEAST) return null;
  return {
    when: best[0],
    count: countOf(best[1]),
    // the strip's covers: the first ones, never hundreds (the count is all)
    books: shown(best[1].slice(0, MOST_SHOWN), coverOf),
  };
}

// the day the most volumes joined the shelf
export const biggestHaul = (joined: Joined[], coverOf: CoverOf) =>
  biggest(joined, (j) => dayOf(j.at), coverOf);

// the month the most volumes joined the shelf, 1 to 12
export const busiestMonthOf = (joined: Joined[], coverOf: CoverOf) =>
  biggest(joined, (j) => j.at.getUTCMonth() + 1, coverOf);

// the round numbers a shelf can pass
const STEPS = [50, 100, 250, 500, 750, 1000];
const stepsUpTo = (n: number) => {
  const steps = STEPS.filter((s) => s <= n);
  for (let s = 1500; s <= n; s += 500) steps.push(s);
  return steps;
};

export type Milestone = {
  number: number;
  series: string;
  volume: number | null;
  day: string;
  image: string | null;
  isbn13: string | null;
};

// The biggest round number the shelf passed that year, and the volume that
// passed it. `ownedNow`: the volumes on the shelf today. `since`: every
// event from the year's start until now (later ones too), so the count at
// the start of the year is today's less all that changed since. An import
// moves the count but never makes the milestone. `isHere`: whether the volume
// is still on the shelf (null: the series, with any volume): one taken off
// since isn't shown as the one that made it, nor is a number the shelf is
// under again
export function milestoneOf(
  year: number,
  ownedNow: number,
  since: YearEvent[],
  coverOf: CoverOf,
  isHere: (series: string, volume: number | null) => boolean = () => true,
): Milestone | null {
  const changes = since
    .filter(
      (e) => e.kind === "owned" || e.kind === "added" || e.kind === "imported",
    )
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  let count = ownedNow - changes.reduce((n, e) => n + e.amount, 0);
  let found: Milestone | null = null;
  for (const e of changes) {
    if (e.at.getUTCFullYear() !== year) break;
    const before = count;
    count += e.amount;
    if (e.kind === "imported" || e.amount <= 0) continue;
    const passed = stepsUpTo(Math.min(count, ownedNow)).filter(
      (s) => s > before,
    );
    if (!passed.length) continue;
    const volume = e.kind === "owned" ? (e.volume ?? null) : null;
    if (!isHere(e.series, volume)) continue;
    found = {
      number: passed.at(-1)!,
      series: e.series,
      volume,
      day: dayOf(e.at),
      ...coverOf(e.series, volume),
    };
  }
  return found;
}

// an omnibus, deluxe or other big book on the shelf, or a box set
export type EditionBook = {
  mangaId: number;
  series: string;
  // "Deluxe", "VIZBIG", "3-in-1" (util/shelf/editionNames.ts), "Box set"
  label: string;
  number: number | null;
  volumes: number[];
  isbn13: string | null;
  // a box set: single volumes in a box, drawn as a box
  box?: boolean;
  // the day it was recorded; null for one recorded before that was kept
  // (owned_books.created_at)
  addedAt?: Date | null;
};

export type EditionStack = {
  series: string;
  label: string;
  // the books' numbers in their line: Deluxe 1 to 4 (null: unnumbered)
  from: number | null;
  to: number | null;
  books: number;
  // the series' volumes they hold, lowest and highest, and how many
  firstVolume: number | null;
  lastVolume: number | null;
  inside: number;
  // the front book's cover, by its ISBN
  isbn13: string | null;
  // box sets: drawn as boxes, not books
  box: boolean;
  // every book's own cover, in order (the stack's books behind the front);
  // null for one with no ISBN, so each stays in its own place
  covers: (string | null)[];
};

// The big books that joined the shelf that year: a book joins when its
// volumes are ticked (the shelf ticks them as it's recorded). A box set
// also joins the year it was recorded, though its volumes were had before
// (a set bought to hold singles they already own). Books from one line come
// together as a stack; the biggest stacks first
export function editionsOf(
  year: number,
  books: EditionBook[],
  ticked: { mangaId: number | null; volume: number | null; at: Date }[],
): EditionStack[] {
  const tickedIn = new Set(
    ticked
      .filter((t) => t.at.getUTCFullYear() === year && t.volume !== null)
      .map((t) => `${t.mangaId}:${t.volume}`),
  );
  // a volume of it ticked that year: the book joined then (as the haul
  // counts it, joinedOf), even if one of its volumes was had before
  const addedThatYear = (b: EditionBook) =>
    Boolean(b.box && b.addedAt && b.addedAt.getUTCFullYear() === year);
  const joined = books.filter(
    (b) =>
      b.volumes.length > 0 &&
      (b.volumes.some((v) => tickedIn.has(`${b.mangaId}:${v}`)) ||
        addedThatYear(b)),
  );
  const stacks = new Map<string, EditionBook[]>();
  for (const b of joined) {
    const key = `${b.mangaId}:${b.label}`;
    stacks.set(key, [...(stacks.get(key) ?? []), b]);
  }
  return [...stacks.values()]
    .map((list) => {
      const inOrder = [...list].sort(
        (a, b) => (a.number ?? 0) - (b.number ?? 0),
      );
      const numbers = inOrder.flatMap((b) =>
        b.number === null ? [] : [b.number],
      );
      const volumes = inOrder.flatMap((b) => b.volumes);
      return {
        series: inOrder[0]!.series,
        label: inOrder[0]!.label,
        from: numbers.length ? Math.min(...numbers) : null,
        to: numbers.length ? Math.max(...numbers) : null,
        books: inOrder.length,
        firstVolume: volumes.length ? Math.min(...volumes) : null,
        lastVolume: volumes.length ? Math.max(...volumes) : null,
        inside: volumes.length,
        isbn13: inOrder[0]!.isbn13,
        box: Boolean(inOrder[0]!.box),
        // each book's own cover; a box set's is a photo of the box, shown
        // as the box when it loads (the page draws one when it won't)
        covers: inOrder.map((b) =>
          b.isbn13 ? `/api/prices/cover/${b.isbn13}` : null,
        ),
      };
    })
    .sort((a, b) => tierOf(a.label) - tierOf(b.label) || b.inside - a.inside);
}

// which big books lead the display case: the collector's editions first
// (Deluxe, Definitive, Perfect, Collector's...), then the big value ones
// (VIZBIG, All-in-One), then the 2-in-1s, 3-in-1s and omnibuses
export function tierOf(label: string) {
  if (/^(VIZBIG|All-in-One)$/i.test(label)) return 1;
  if (/-in-1$|^omnibus$/i.test(label)) return 2;
  return 0;
}

// A series they own every volume of: finished ("complete") or still coming
// out ("caught up"), and only when a volume joined that year
export type FullSet = {
  series: string;
  image: string | null;
  volumes: number;
  ongoing: boolean;
};

export function fullSetsOf(
  series: {
    name: string;
    image: string | null;
    // every volume out, from 1 to `out` (the catalog's rule:
    // util/shelf/sharedVolumes.ts ownsAll)
    ownsAll: boolean;
    out: number;
    // the series has ended, its last volume known (AniList FINISHED)
    lastVolume: number | null;
  }[],
  joined: Joined[],
): FullSet[] {
  const joinedFor = new Set(joined.map((j) => j.series));
  return series
    .filter((s) => s.ownsAll && s.out > 0 && joinedFor.has(s.name))
    .map((s) => ({
      series: s.name,
      image: s.image,
      volumes: s.out,
      ongoing: !(s.lastVolume !== null && s.out >= s.lastVolume),
    }))
    .sort(
      (a, b) => Number(a.ongoing) - Number(b.ongoing) || b.volumes - a.volumes,
    );
}

// A series' name for a line of words: the subtitle off ("Kaguya-sama: Love
// is War" is "Kaguya-sama"). The one rule, so every card and the cover say
// names alike
export const shortSeries = (name: string) => name.split(":")[0]!.trim() || name;

// "A", "A and B", "A, B and C"; past about two lines of a card, the first
// one or two and "and N more"
const MOST_LETTERS = 60;
export function namesOf(names: string[]) {
  const short = names.map(shortSeries);
  const join = (list: string[]) =>
    list.length <= 1
      ? (list[0] ?? "")
      : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
  for (let shownCount = short.length; shownCount >= 1; shownCount--) {
    const left = short.length - shownCount;
    const said = left
      ? `${short.slice(0, shownCount).join(", ")} and ${left} more`
      : join(short);
    if (said.length <= MOST_LETTERS || shownCount === 1) return said;
  }
  return "";
}
