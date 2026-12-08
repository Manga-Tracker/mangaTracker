// The rules for searching and comparing series names: one place, for every
// search on the site and in the apps. No imports, so the API (a copy kept in
// step by a test: server/src/prices/searchText.ts) and the apps (synced from
// here) run the very same rules. Two jobs, two kinds of function:
//
//   asking a search (AniList)   searchForms: what to send. AniList matches
//                               only the exact marks typed: "pokémon" and
//                               full-width "ＳＰＹ" find nothing, and ' never
//                               finds a name written with ’
//   comparing names we have     nameKey / nameHas: case, accents, long
//                               vowels, punctuation, "&", "×" and a leading
//                               "The" don't count ("jojos" is "JoJo's")
//
// Page addresses and saved keys are another job with their own rule
// (slugify): they must never change, so they don't use these.

// the marks people and catalogs use for an apostrophe: ' ’ ‘ ʼ
const APOSTROPHES = /['’‘ʼ]/g;

// Latin accents only, so Japanese keeps its voiced marks (they're outside
// this range)
const withoutAccents = (text: string) =>
  text.normalize("NFKD").replace(/[̀-ͯ]/g, "").normalize("NFKC");

// what was typed, as a search wants it: full-width letters as plain ones
// (NFKC), "×" as " x " ("SPY×FAMILY" is "SPY x FAMILY" in every catalog),
// accents off, every apostrophe straight, spaces single. Case kept
export function searchBase(typed: string): string {
  return withoutAccents(typed.normalize("NFKC"))
    .replace(/\s*×\s*/g, " x ")
    .replace(APOSTROPHES, "'")
    .replace(/\s+/g, " ")
    .trim();
}

// the texts to send a search: the base, and with an apostrophe also the same
// with ’ (AniList keeps whichever the publisher used: "I’m in Love with the
// Villainess"). One text when there's no apostrophe
export function searchForms(typed: string): string[] {
  const base = searchBase(typed);
  return base.includes("'") ? [base, base.replace(/'/g, "’")] : [base];
}

// A name reduced to what identifies it: case, spacing and punctuation gone,
// "×" is "x", "&" is "and", a leading "The", "A" or "An" doesn't count, and
// long vowels spelt as AniList's romaji spells them ("Fushigi Yûgi" is
// "fushigiyuugi"). Two names are the same series' when their keys are equal
export const nameKey = (name: string) =>
  name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ûū]/g, "uu")
    .replace(/[ôō]/g, "ou")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .normalize("NFKC")
    .replace(/×/g, "x")
    .replace(/&/g, " and ")
    .replace(/^\s*(the|a|an)\s+/, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");

// whether a name holds what was typed: by their keys ("jojos" finds "JoJo's
// Bizarre Adventure", "pokemon" finds "Pokémon"), or as typed, so it finds
// everything a plain look did too ("the" still finds "The Rose of
// Versailles", whose key leaves "The" out)
export function nameHas(name: string, typed: string): boolean {
  const asTyped = typed.trim().toLowerCase();
  if (asTyped && name.toLowerCase().includes(asTyped)) return true;
  const wanted = nameKey(typed);
  return Boolean(wanted) && nameKey(name).includes(wanted);
}

// each list's first, then each one's second, and so on: one search's weaker
// matches never push another's best ones down
export function interleaved<T>(lists: T[][]): T[] {
  const longest = Math.max(0, ...lists.map((list) => list.length));
  const out: T[] = [];
  for (let at = 0; at < longest; at++)
    for (const list of lists) if (at < list.length) out.push(list[at]!);
  return out;
}

// each item once (by what tells them apart: an AniList id), in the order
// given
export function onceEach<T>(items: T[], keyOf: (item: T) => unknown): T[] {
  const seen = new Set<unknown>();
  return items.filter((item) => {
    const key = keyOf(item);
    return !seen.has(key) && Boolean(seen.add(key));
  });
}

// the answers of several searches for one typed text, merged: taken in turn
// by rank, each series once, the names that start with what was typed first
export function mergedAnswers<T>(
  lists: T[][],
  typed: string,
  nameOf: (item: T) => string,
  keyOf: (item: T) => unknown,
): T[] {
  const once = onceEach(interleaved(lists), keyOf);
  const start = nameKey(typed);
  if (!start) return once;
  const starts = (item: T) => nameKey(nameOf(item)).startsWith(start);
  return [...once.filter(starts), ...once.filter((item) => !starts(item))];
}
