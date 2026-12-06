// What PRH and Anime News Network say of a series' printed books, as trusted
// books (trusted_books, trustedBooks.ts): each single volume with its
// number, each edition book with the volumes it holds where a source says,
// and each book's day. Pure: the fill that asks them is releaseFill.ts.
//
// How far each is trusted (trustedBooks.ts SWAP_TRUST):
//   one source alone ("prh" or "ann")   trust 1: fills a volume the list has
//                                        no book for, never swaps one out
//   both, saying the same ("prh+ann")    trust 2: may correct a listed ISBN
// A collector's list or readers' books are never replaced (releaseFill.ts).
//
// What an edition book holds is taken only as said, never guessed: ANN's
// "(GN 1-3)", or PRH's back cover ("collecting volumes 1–3"). Two that
// disagree say nothing, and the line's own rules decide (editionLines.ts)
import { normalize } from "./stores/match.js";
import { editionNameOf, withoutEdition } from "../util/shelf/editionNames.js";
import type { PenguinSeries, PenguinTitle } from "./sources/penguin.js";
import { ANN_SOURCE, type AnnRelease } from "./sources/ann.js";

export const PRH_SOURCE = "prh";
export { ANN_SOURCE };
export const BOTH_SOURCE = "prh+ann";
// the sources this file writes: the only rows the fill may change
export const FOUND_SOURCES = [PRH_SOURCE, ANN_SOURCE, BOTH_SOURCE];

// one printed book, as one source (or both) says
export type FoundBook = {
  isbn13: string;
  kind: "single" | "edition";
  // a single's volume number; an edition book's number in its line
  number: number | null;
  // an edition book's volumes, as said; [] when no one says
  holds: number[];
  // how the line names it ("Witch Hat Atelier, Vol. 13", "Witch Hat
  // Atelier Grimoire Edition 1")
  title: string;
  publisher: string | null;
  // "2026-05-05", or a month ("2026-05"); null when not said
  published: string | null;
  source: string;
  trust: number;
  // a hardcover or a paperback, when the source says
  format?: "hardcover" | "paperback" | null;
  // what PRH says of it: page count, US list price, its description and
  // cover (a book's page, releaseFill.ts)
  pages?: number | null;
  listCents?: number | null;
  description?: string | null;
  coverUrl?: string | null;
};

// PRH's format codes as a book's binding
const BINDING: Record<string, "hardcover" | "paperback"> = {
  HC: "hardcover",
  TR: "paperback",
  PB: "paperback",
  TP: "paperback",
  MM: "paperback",
};

const MOST_IN_ONE_BOOK = 5;
const isSeries = (one: string, name: string) =>
  normalize(one) === normalize(name);

// the series a title or a series' name is of: what comes before its
// edition's words ("Berserk Deluxe Volume 1" is Berserk's, "Witch Hat
// Atelier: Grimoire Edition" Witch Hat Atelier's)
// A PRH title or series name without its "(Manga)" tag ("The Apothecary
// Diaries 01 (Manga)", "Mushoku Tensei: Jobless Reincarnation (Manga) Vol.
// 1"): the manga's own. "(Light Novel)" stays, so a novel never reads as
// the manga
export const withoutMangaTag = (title: string) =>
  title
    .replace(/\s*\(manga\)\s*/i, " ")
    .replace(/\s+/g, " ")
    .trim();

export function seriesPart(title: string) {
  const edition = editionNameOf(title);
  const at = edition ? title.search(edition.words) : -1;
  return at > 0 ? title.slice(0, at) : withoutEdition(title);
}

// a run of volumes one book could hold ("1-3"), else []
const runOf = (from: number, to: number) =>
  Number.isInteger(from) &&
  Number.isInteger(to) &&
  from >= 1 &&
  to > from &&
  to - from < MOST_IN_ONE_BOOK
    ? Array.from({ length: to - from + 1 }, (_, i) => from + i)
    : [];

// ---------- PRH ----------

// The PRH series that are this one or an edition of it ("Witch Hat
// Atelier", "Witch Hat Atelier: Grimoire Edition"), not another that shares
// its words ("Witch Hat Atelier Kitchen")
export const ownPenguinSeries = (name: string, found: PenguinSeries[]) =>
  found.filter((series) =>
    isSeries(seriesPart(withoutMangaTag(series.name)), name),
  );

// printed formats only: trade paperback, hardcover, paperback
const PRINTED = new Set(Object.keys(BINDING));

// the volumes a title says its book holds: "Initial D Omnibus 12 (Vol.
// 23-24)"
export function holdsFromTitle(title: string): number[] {
  const said = /\(vols?\.?\s*(\d{1,3})\s*[-–]\s*(\d{1,3})\)/i.exec(title);
  return said ? runOf(Number(said[1]), Number(said[2])) : [];
}

// The volumes a back cover says a book holds: "collecting volumes 1–3",
// "Includes Witch Hat Atelier Vols. 1–3", "collects volumes 4 and 5". Only
// as what the book collects, in the same sentence: "following volumes 1–3"
// is another book's. [] when it gives only a count ("includes three
// volumes") or nothing
const COLLECTS =
  /\b(?:collect|includ|contain|compil|gather|bring)\w*\b[^.!?]{0,80}?\b(?:vols\.?|volumes)\s*(\d{1,3})\s*(?:–|—|-|to|through|and|&)\s*(\d{1,3})\b/i;
export function holdsFromBlurb(text: string | null | undefined): number[] {
  const said = COLLECTS.exec(text ?? "");
  return said ? runOf(Number(said[1]), Number(said[2])) : [];
}

// One PRH title as a printed book of the series, or null when it isn't one
// (a box set, an ebook, another series)
export function fromPenguin(
  name: string,
  record: PenguinTitle,
  blurb: string | null = null,
): FoundBook | null {
  const title = { ...record, title: withoutMangaTag(record.title) };
  if (title.format && !PRINTED.has(title.format)) return null;
  if (/\bbox\s*set\b/i.test(title.title)) return null;
  const base = {
    isbn13: title.isbn13,
    publisher: title.publisher,
    published: title.onsale,
    source: PRH_SOURCE,
    trust: 1,
    format: title.format ? (BINDING[title.format] ?? null) : null,
    pages: title.pages ?? null,
    listCents: title.usCents ?? null,
  };
  const edition = editionNameOf(title.title);
  if (edition) {
    if (!isSeries(seriesPart(title.title), name)) return null;
    // (the number before any "(Vol. 23-24)")
    const bare = title.title.replace(/\s*\([^)]*\)\s*$/, "");
    const ending = /(\d{1,3})\s*$/.exec(bare)?.[1];
    const number = title.number ?? (ending ? Number(ending) : null);
    if (!number) return null;
    const fromTitle = holdsFromTitle(title.title);
    return {
      ...base,
      kind: "edition",
      number,
      holds: fromTitle.length ? fromTitle : holdsFromBlurb(blurb),
      title: `${name} ${edition.label} ${number}`,
    };
  }
  // a single: the series' name, then its number ("Witch Hat Atelier 13",
  // "Berserk Volume 42")
  const head = normalize(title.title);
  const own = normalize(name);
  if (!head.startsWith(`${own} `)) return null;
  const rest = head.slice(own.length).trim();
  const said = /^(?:vol(?:ume)?\s*)?(\d{1,3})$/.exec(rest);
  if (!said) return null;
  const number = Number(said[1]);
  if (title.number != null && title.number !== number) return null;
  return {
    ...base,
    kind: "single",
    number,
    holds: [],
    title: `${name}, Vol. ${number}`,
  };
}

// ---------- ANN ----------

// "2026-05-05" as it is, "2026-05-00" a month, "2025-00-00" nothing
export function annDay(date: string): string | null {
  const [y, m, d] = date.split("-");
  if (!y || !m || m === "00") return null;
  return d && d !== "00" ? `${y}-${m}-${d}` : `${y}-${m}`;
}

// "Witch Hat Atelier - Grimoire Edition [Hardcover] (GN 1-3)": the series,
// what follows its dash, what's in brackets, and the GN number or range
const ANN_TITLE =
  /^(.+?)(?:\s+-\s+(.+?))?\s*(?:\[([^\]]*)\])?\s*\(GN\s+(\d{1,3})(?:\s*-\s*(\d{1,3}))?\)\s*$/i;

// One ANN release as a printed book of the series, or null when it isn't
// one: an ebook, an artbook, a box set, or a store's exclusive cover (the
// same volume under another ISBN)
export function fromAnn(name: string, release: AnnRelease): FoundBook | null {
  const read = ANN_TITLE.exec(release.title);
  if (!read) return null;
  const [, series, dashed, bracket, first, last] = read;
  if (!isSeries(series!, name)) return null;
  if (
    /\bexclusive\b|\bvariant\b|\bcover\b/i.test(
      `${dashed ?? ""} ${bracket ?? ""}`,
    )
  )
    return null;
  // the edition, after the dash or in the brackets ("Attack on Titan
  // [Colossal Edition] (GN 1)"); "[Hardcover]" alone names none
  const part =
    dashed ?? (bracket && editionNameOf(bracket) ? bracket : undefined);
  if (/\bbox\s*set\b/i.test(part ?? "")) return null;
  // a bracket naming something else ("[Special Edition]") is no plain
  // volume either: only a format may stand beside one
  if (
    !part &&
    bracket &&
    !/^(hardcover|paperback|softcover)$/i.test(bracket.trim())
  )
    return null;
  const base = {
    isbn13: release.isbn13,
    publisher: null,
    published: annDay(release.date),
    source: ANN_SOURCE,
    trust: 1,
    format: /hardcover/i.test(bracket ?? "") ? ("hardcover" as const) : null,
  };
  const from = Number(first);
  const to = last ? Number(last) : null;
  if (!part) {
    // a single volume; a range with no edition named is some other book
    if (to != null) return null;
    return {
      ...base,
      kind: "single",
      number: from,
      holds: [],
      title: `${name}, Vol. ${from}`,
    };
  }
  const edition = editionNameOf(part);
  if (!edition) return null;
  // "[Omnibus] 34 - Wano (GN 100)": a number right after the edition is the
  // book's own. The one volume after it isn't all it holds (VIZ's One Piece
  // omnibus 34 holds 100 to 102: ANN wrote the first), so what it holds is
  // left unsaid, for the line's own sources. A range keeps the rule below,
  // so a book PRH numbers too isn't put in doubt (mergeFound drops one the
  // two number differently)
  // (the bracket before the number names the edition itself: a number
  // after "[Hardcover]" says nothing of what the book is)
  const numbered = /\[([^\]]+)\]\s*(\d{1,3})\b/.exec(dashed ?? "");
  const stated =
    numbered && editionNameOf(numbered[1]!) ? numbered[2] : undefined;
  if (stated && to == null)
    return {
      ...base,
      kind: "edition",
      number: Number(stated),
      holds: [],
      title: `${name} ${edition.label} ${stated}`,
    };
  // "(GN 1-3)": the volumes it holds (its number in the line the line
  // works out); "(GN 2)": its number, what it holds not said
  if (to != null) {
    const holds = runOf(from, to);
    if (!holds.length) return null;
    return {
      ...base,
      kind: "edition",
      number: null,
      holds,
      title: `${name} ${edition.label} (Vols. ${from}-${to})`,
    };
  }
  return {
    ...base,
    kind: "edition",
    number: from,
    holds: [],
    title: `${name} ${edition.label} ${from}`,
  };
}

// ---------- both ----------

// Each ISBN once: what both sources say of it where both do (trust 2 when
// they agree on what it is), else what the one says. A book they disagree
// about (a different volume number, a single to one and an edition book to
// the other) is left out
export function mergeFound(
  penguin: FoundBook[],
  ann: FoundBook[],
): FoundBook[] {
  const annOf = new Map(ann.map((book) => [book.isbn13, book]));
  const merged: FoundBook[] = [];
  for (const p of penguin) {
    const a = annOf.get(p.isbn13);
    annOf.delete(p.isbn13);
    if (!a) {
      merged.push(p);
      continue;
    }
    if (a.kind !== p.kind) continue;
    if (a.number != null && p.number != null && a.number !== p.number) continue;
    const holds = agreedHolds(p.holds, a.holds);
    merged.push({
      ...p,
      format: p.format ?? a.format ?? null,
      // PRH's title and day: the distributor's own (ANN's book number may
      // be missing: "(GN 1-3)"). Only PRH's day: "prh+ann" counts as exact
      // (volumeDetails.ts dayOf), and ANN's often says only the month
      holds,
      source: BOTH_SOURCE,
      trust: 2,
    });
  }
  return withoutTwins([...merged, ...annOf.values()]);
}

// Two printed books for one volume: the series' volume is the one that's
// no hardcover (a hardcover beside a paperback is a special printing); when
// that can't be told (two paperbacks, or no format said), neither is kept,
// and the list's own stands
export function withoutTwins(books: FoundBook[]) {
  const byNumber = new Map<number, FoundBook[]>();
  for (const book of books)
    if (book.kind === "single" && book.number != null)
      byNumber.set(book.number, [...(byNumber.get(book.number) ?? []), book]);
  const kept = new Set<FoundBook>();
  for (const same of byNumber.values()) {
    if (same.length === 1) kept.add(same[0]!);
    else {
      const soft = same.filter((book) => book.format !== "hardcover");
      const hard = same.filter((book) => book.format === "hardcover");
      if (soft.length === 1 && hard.length === same.length - 1)
        kept.add(soft[0]!);
    }
  }
  return books.filter(
    (book) => book.kind !== "single" || book.number == null || kept.has(book),
  );
}

// the volumes a book holds by both: either's when only one says, none when
// they say different things
function agreedHolds(one: number[], other: number[]) {
  if (!one.length) return other;
  if (!other.length) return one;
  return one.join() === other.join() ? one : [];
}
