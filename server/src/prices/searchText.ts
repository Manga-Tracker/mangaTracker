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

// the marks people and catalogs use for an apostrophe: ' ’ ‘ ʼ, and the
// marks some keyboards give instead: ` ´ ʹ
export const APOSTROPHES = /['’‘ʼ`´ʹ]/g;

// Latin accents only, so Japanese keeps its voiced marks (they're outside
// this range)
const withoutAccents = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFKC");

// what was typed, as a search wants it: full-width letters as plain ones
// (NFKC), "×" as " x " ("SPY×FAMILY" is "SPY x FAMILY" in every catalog) but
// "3×3" as "3x3", accents off, every apostrophe straight, spaces single. Case
// kept
export function searchBase(typed: string): string {
  return (
    // a giant paste is cut at 500 letters, so it's never slow. Apostrophes
    // first: NFKC turns "´" into a space and an accent
    withoutAccents(
      typed.slice(0, 500).replace(APOSTROPHES, "'").normalize("NFKC"),
    )
      // a tab or line break pasted along with a name: a space, so words stay
      // apart. An invisible mark inside a word (a zero-width space, a soft
      // hyphen) is dropped, so the word stays whole
      .replace(/\p{Cc}/gu, " ")
      .replace(/\p{Cf}/gu, "")
      .replace(/(\d)\s*×\s*(\d)/g, "$1x$2")
      .replace(/\s*×\s*/g, " x ")
      .replace(APOSTROPHES, "'")
      .replace(/\s+/g, " ")
      .trim()
  );
}

// What people type after a series' name. The volume ("vol 3", "volume 12",
// "v3", "#3", and all after it, as a shop's title has: "One Piece, Vol. 1:
// Romance Dawn"; a closing "(3)"; "vol" still being typed) is never part of
// a name: taken off. A number at the end ("naruto 3"), "manga" or "(manga)",
// "comic", "box set" or "complete series" usually aren't, but some names end
// in them ("Mob Psycho 100", "86", "Renai Manga", "Hamatora THE COMIC"): the
// search is sent both with and without them. Taken off as often as they're
// there ("demon slayer manga vol 3"), never down to nothing or only "The"
const VOLUME = [
  /[\s,(]+(?:vol(?:ume)?s?\.?|v\.?|#)\s*\d+\b.*$/i,
  /\s*\(\d+\)$/,
  /[\s,(]+(?:vol(?:ume)?s?\.?|v\.?)$/i,
];
const MAYBE_NAME = [
  /(?:\s+|\s*\()(?:manga|comics?|graphic novels?|paperback)\)?$/i,
  /\s+\d{1,4}$/,
  /\s+(?:(?:complete\s+)?box\s*set|boxset)(?:\s*\d+)?$/i,
  /\s+complete\s+(?:series|set|collection)$/i,
];
// what's left when words come off: no dangling comma, colon or "the"
const tidyEnd = (text: string) =>
  text
    .replace(/[\s,:;–—-]+$/, "")
    .replace(/[\s–—-]+the$/i, "")
    .replace(/[\s,:;–—-]+$/, "")
    .trim();
// letters of a name, not only "the", "a" or "an"
const aNameLeft = (text: string) =>
  /[\p{L}\p{N}]{2}/u.test(text.replace(/^(the|a|an)$/i, ""));
function offTheEnd(typed: string, words: RegExp[]): string {
  let text = typed.trim();
  for (let changed = true; changed;) {
    changed = false;
    for (const word of words) {
      const cut = text.replace(word, "");
      if (cut === text) continue;
      const shorter = tidyEnd(cut);
      if (aNameLeft(shorter)) {
        text = shorter;
        changed = true;
      }
    }
  }
  return text;
}
export const withoutVolume = (typed: string) => offTheEnd(typed, VOLUME);
export const withoutExtraWords = (typed: string) =>
  offTheEnd(typed, [...VOLUME, ...MAYBE_NAME]);

// what was typed, as one text: for a search with one try (MangaBaka) and for
// reading it (a light novel asked for). The volume off
export const searchText = (typed: string) => withoutVolume(searchBase(typed));

// the texts to send a search: without the extra words, and with them when
// they might be the name's; each also with ’ when it has an apostrophe
// (AniList keeps whichever the publisher used: "I’m in Love with the
// Villainess"). One text for most searches
export function searchForms(typed: string): string[] {
  const base = searchBase(typed);
  const texts = [...new Set([withoutExtraWords(base), withoutVolume(base)])];
  return texts.flatMap((text) =>
    text.includes("'") ? [text, text.replace(/'/g, "’")] : [text],
  );
}

// A name reduced to what identifies it: case, spacing and punctuation gone,
// "×" is "x", "&" is "and", a leading "The", "A" or "An" doesn't count, and
// long vowels spelt as AniList's romaji spells them ("Fushigi Yûgi" is
// "fushigiyuugi"). Two names are the same series' when their keys are equal
export const nameKey = (name: string) => keyOf(name, true);

// the key, with or without a leading "The", "A" or "An"
const keyOf = (name: string, dropArticle: boolean) =>
  name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ûū]/g, "uu")
    .replace(/[ôō]/g, "ou")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFKC")
    .replace(/×/g, "x")
    .replace(/&/g, " and ")
    .replace(dropArticle ? /^\s*(the|a|an)\s+/ : /^$/, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");

// Looser keys, for finding a name in what was typed: accents simply off
// ("Yugi" for "Yûgi", where the key spells it "yuugi"); one with "&" as
// "and" ("TheEarlandTheFairy"), one with "&" and the word "and" both left out
// ("Assassin Cinderella" for "Assassin & Cinderella")
const plainLetters = (name: string) =>
  withoutAccents(name.normalize("NFKC")).toLowerCase().replace(/×/g, "x");
const letters = (text: string) => text.replace(/[^\p{L}\p{N}]+/gu, "");
const LOOSE = [
  (text: string) => letters(plainLetters(text).replace(/&/g, "and")),
  (text: string) => letters(plainLetters(text).replace(/&|\band\b/g, " ")),
];
const exactKey = (text: string) => keyOf(text, false);

// where a name's words part: spaces, dashes, colons, slashes, brackets, dots
const WORD_GAP = /[\s\-–—:;,/~()[\]{}<>!?.]+/;

// whether `wanted` (a key) is in the name from the start of one of its words,
// maybe running on into the next ("bizarreadv" in "JoJo's Bizarre
// Adventure"), never from inside a word ("hero" isn't in "teacHER Onizuka")
function fromAWord(
  name: string,
  wanted: string,
  key: (word: string) => string,
): boolean {
  if (!wanted) return false;
  const words = name.split(WORD_GAP).map(key).filter(Boolean);
  const joined = words.join("");
  let at = 0;
  for (const word of words) {
    if (joined.startsWith(wanted, at)) return true;
    at += word.length;
  }
  return false;
}

// whether a name holds what was typed: as typed, or by their keys from the
// start of a word ("jojos" finds "JoJo's Bizarre Adventure", "pokemon"
// "Pokémon", "promised neverland" "The Promised Neverland"), or by the looser
// keys, each against its own kind
function holds(name: string, typed: string): boolean {
  const asTyped = typed.trim().toLowerCase();
  if (asTyped && name.toLowerCase().includes(asTyped)) return true;
  if (fromAWord(name, exactKey(typed), exactKey)) return true;
  // three letters at least: "and c", its "and" left out, isn't "c"
  return LOOSE.some((key) => {
    const wanted = key(typed);
    return wanted.length >= 3 && fromAWord(name, wanted, key);
  });
}

// what was typed without a leading "The", "A" or "An", when enough letters
// follow it to mean something ("the apothecary diaries" for a shelf's
// "Apothecary Diaries"; never "the g")
function withoutArticle(typed: string): string | null {
  const bare = typed.trim().replace(/^(the|a|an)\s+/i, "");
  return bare !== typed.trim() && exactKey(bare).length >= 4 ? bare : null;
}

// whether a name holds what was typed; also without the volume or "manga"
// after it ("frieren vol 3" finds "Frieren"), as a search leaves them out,
// and without a "The" the name doesn't have. A shelf search box takes any
// length: the first 100 letters count, so a giant paste is never slow
export function nameHas(name: string, typed: string): boolean {
  const asked = typed.slice(0, 100);
  return (
    nameHasAsTyped(name, asked) ||
    nameHasAsTyped(name, withoutExtraWords(searchBase(asked)))
  );
}

// whether a name holds the text as typed, without taking anything off the
// end: a list that has names holding it shows only those ("series 03" is
// "Series 03", not every "Series 0…" as "series" would be)
export function nameHasAsTyped(name: string, typed: string): boolean {
  const asked = typed.slice(0, 100);
  if (holds(name, asked)) return true;
  // from the start of a word only: "the rose" isn't in "Primrose"
  const bare = withoutArticle(asked);
  return bare !== null && fromAWord(name, exactKey(bare), exactKey);
}

// the item a name means: the one called exactly that (case aside) first,
// else the one with the same key ("I’m" for "I'm"), never by an empty key
// (a name that's only punctuation or emoji)
export function byName<T>(
  items: T[],
  name: string,
  nameOf: (item: T) => string,
): T | undefined {
  const wanted = name.trim().toLowerCase();
  const exact = items.find((item) => nameOf(item).toLowerCase() === wanted);
  if (exact) return exact;
  const key = nameKey(name);
  if (!key) return undefined;
  const sameKey = items.find((item) => nameKey(nameOf(item)) === key);
  if (sameKey) return sameKey;
  // "TheApothecaryDiaries", typed together: its "The" can't be told apart
  const whole = exactKey(name);
  return items.find((item) => exactKey(nameOf(item)) === whole);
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
  const start = nameKey(searchText(typed));
  if (!start) return once;
  const starts = (item: T) => nameKey(nameOf(item)).startsWith(start);
  return [...once.filter(starts), ...once.filter((item) => !starts(item))];
}
