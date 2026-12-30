// Stores and search APIs list volumes by title, not ISBN, so these helpers
// decide whether a listing is the same volume we're pricing:
// same series name and same volume number.
import {
  EDITION_NAMES,
  editionNameOf,
  withoutEdition,
} from "../../util/shelf/editionNames.js";

// accents and apostrophes go first, so "Café" is "cafe" and "Cat's" is
// "cats", however a listing writes them. And a multiplication sign is the
// letter x: Open Library files "Hunter × Hunter" and "SPY×FAMILY" that way,
// and dropped as punctuation they read "hunter hunter", which matched no
// series, so the publisher's own volumes were passed over for whatever
// else carried the number (a set, a library rebind, another book)
export const normalize = (s: string) =>
  s
    .replace(/×/g, " x ")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’‘`]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// the volume number in a title, NaN when there is none
export const volumeOf = (title: string): number =>
  Number(
    title.match(/\bvol(?:ume)?\.?\s*(\d+)/i)?.[1] ??
      title.match(/(\d+)\s*$/)?.[1] ??
      NaN,
  );

// a book holding several volumes, as its publisher numbers it: "Vinland Saga,
// Book 9" is vols 17 and 18 in one hardcover. Its number is the book's, never
// a volume's, though a store listing ("Vinland Saga 9") still matches on it
const BOOK = /,\s*book\s+(\d+)\s*$/i;
export const bookNumberOf = (title: string) => {
  const m = title.match(BOOK);
  return m ? Number(m[1]) : null;
};

// an omnibus holding several volumes, as a catalog titles it, and the
// volumes it holds. Either it says ("Includes vols. 10, 11 & 12", "Vols.
// 1-3"), or it lists each volume's own title in brackets: "One Piece, Vol. 1
// (Romance Dawn / Buggy the Clown / Don't Get Fooled Again)" is omnibus 1 of
// three volumes each, so vols 1 to 3. null: a single volume. An empty list:
// an omnibus whose volumes can't be told
//
// Words for what kind of book it is aren't volumes' titles: "Grandmaster of
// Demonic Cultivation (The Comic / Manhua) Vol. 6" is vol. 6 alone
const A_FORMAT =
  /^(the\s+)?(manga|manhwa|manhua|comics?|webtoon|graphic\s+novel|light\s+novel|novel|hard\s?cover|paperback)$/i;
export function omnibusVolumes(title: string): number[] | null {
  const said = title.match(
    /\b(?:includes\s+)?vols?\.?\s*(\d+)\s*(?:-|–|to)\s*(\d+)|\bincludes\s+vols?\.?\s*([\d,\s&and]+)/i,
  );
  if (said?.[1] && said[2]) {
    const from = Number(said[1]);
    const to = Number(said[2]);
    if (to > from && to - from <= 4)
      return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  }
  if (said?.[3]) {
    const listed = [...said[3].matchAll(/\d+/g)].map((m) => Number(m[0]));
    if (listed.length >= 2) return listed;
  }
  const titles = title.match(/\(([^()]*\s\/\s[^()]*)\)/);
  if (titles) {
    const parts = titles[1]!.split(/\s+\/\s+/).filter(Boolean);
    const count = parts.some((p) => A_FORMAT.test(p.trim())) ? 0 : parts.length;
    const n = volumeOf(title.replace(titles[0], ""));
    if (count >= 2 && count <= 4 && Number.isFinite(n) && n >= 1)
      return Array.from({ length: count }, (_, i) => count * (n - 1) + 1 + i);
  }
  // "Naruto #1-3", as Open Library titles some 3-in-1 books
  const bare = title.match(BARE_RANGE);
  if (bare) {
    const from = Number(bare[1]);
    const to = Number(bare[2]);
    if (to > from && to - from <= 4)
      return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  }
  return /\bomnibus\b/i.test(title) ? [] : null;
}

// what a set says it holds, after its name: "Tokyo Ghoul Complete Box Set:
// Includes vols. 1-14 with premium"
const WHAT_IT_HOLDS = /[:,]?\s*\bincludes\s+vol.*$/i;
// a book's own number left on the end of the name, and the colon or comma
// that joined them: "Bleach #1: (3-In-1 Edition) Vol. 1-3" is Bleach
const ITS_OWN_NUMBER = /(\s*#\s*\d{1,3})?\s*[:,]?\s*$/;
// a run of volumes ending a title in place of a number: "Naruto #1-3"
const BARE_RANGE = /\s*#\s*(\d{1,3})\s*[‐\-–]\s*(\d{1,3})\s*$/;

// A run too long for one omnibus, ending a title: "Naruto #28-48" is a box
// set of vols 28 to 48, "Death Note #1-13" the whole series in one book.
// The title says the volumes itself. null for anything shorter (an
// omnibus: omnibusVolumes) or no run at all
const MOST_IN_A_RUN = 200;
export function setRun(title: string): number[] | null {
  const bare = title.match(BARE_RANGE);
  if (!bare) return null;
  const from = Number(bare[1]);
  const to = Number(bare[2]);
  return from >= 1 && to - from > 4 && to - from < MOST_IN_A_RUN
    ? Array.from({ length: to - from + 1 }, (_, i) => from + i)
    : null;
}

// A set of books rather than a book: a box set by name, or a title that
// ends in a long run. One rule for the scan and the price page
const BOX_SET = /\bbox(ed)?[\s-]?set\b/i;
export const isSetOfBooks = (title: string) =>
  BOX_SET.test(title) || setRun(title) !== null;

// the normalized series part of a title, for comparing
export const seriesOf = (title: string) =>
  normalize(
    title
      .replace(BOOK, "")
      .replace(BARE_RANGE, "")
      .replace(/\(.*?\)/g, "")
      .replace(WHAT_IT_HOLDS, "")
      .replace(/,?\s*\bvol(?:ume)?\.?\s*\d+.*$/i, "")
      .replace(ITS_OWN_NUMBER, "")
      .replace(/\s\d+\s*$/, ""),
  );

// "Jujutsu Kaisen, Vol. 24 (Shonen Jump)" -> "Jujutsu Kaisen", case kept
export const seriesName = (title: string) =>
  title
    .replace(BOOK, "")
    .replace(BARE_RANGE, "")
    .replace(/\(.*?\)/g, " ")
    .replace(WHAT_IT_HOLDS, "")
    .replace(/,?\s*\bvol(?:ume)?\.?\s*\d+.*$/i, "")
    .replace(ITS_OWN_NUMBER, "")
    .replace(/\s+\d+\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();

// The same for a title that says "Vol. N", with a number that is the name's own
// kept: "Mob Psycho 100, Vol. 2" is Mob Psycho 100, and "Persona 4, Vol. 2" is
// never Persona 5. Only a title with no "Vol." ends in its volume ("Blue Lock
// 4"). For a scan, which says whose shelf entry a book is; the rest go by
// seriesName, which saved lists are kept under
export function numberedSeriesName(title: string) {
  const plain = seriesName(title);
  if (!/\bvol(?:ume)?\.?\s*\d/i.test(title)) return plain;
  const whole = title
    .replace(/\(.*?\)/g, " ")
    .replace(/,?\s*\bvol(?:ume)?\.?\s*\d+.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  const numbered = whole.match(/^(.*[^\s#])\s+\d+$/);
  const bare = (name: string) => name.replace(/[\s:,]+$/, "");
  return numbered &&
    bare(numbered[1]!) === bare(plain) &&
    // (an edition's number is the book's: "Blue Lock Omnibus 6 (Vol. 16-18)")
    withoutEdition(numbered[1]!) === numbered[1]!
    ? whole
    : plain;
}

// a special between two volumes, "Psyren, Vol. 10.5": the half is part of its
// number. null for a whole one
export const halfVolume = (title: string) => {
  const half = title.match(/\bvol(?:ume)?\.?\s*(\d{1,3}\.\d)(?!\d)/i)?.[1];
  return half === undefined || half.endsWith(".0") ? null : Number(half);
};

// The series a book is a book OF, whatever edition it is: "Vagabond VIZBIG
// Edition, Vol. 1" is Vagabond's (util/shelf/editionNames.ts has the one list
// of editions). For anything that asks about a book's series: its page, its
// preview, a To buy list. seriesName alone is the name as the title has it
export const seriesOfBook = (title: string) =>
  withoutEdition(seriesName(title));

// The edition a BOOK is, read from its title: "Berserk Deluxe Volume 2" is a
// Deluxe, "One Piece (Omnibus Edition), Vol. 1" an Omnibus. Not when the word
// is part of the series' own name, in the middle of it ("Magical Deluxe
// Girl, Vol. 1" is a plain volume): an edition's words end the series' name,
// or sit outside it
export function editionOfTitle(title: string) {
  // a box set is a set of books, not a book of an edition, whatever edition
  // its books are ("Battle Angel Alita Deluxe Complete Series Box Set")
  if (/\bbox(ed)?\s*set\b/i.test(title)) return null;
  const edition = editionNameOf(title);
  // no edition named, but a book that says it holds two or three volumes
  // ("Naruto #1-3", "One Piece, Vol. 1 (Romance Dawn / … / …)"): a 2-in-1 or
  // a 3-in-1, which is what its publisher calls it
  if (!edition) {
    const held = omnibusVolumes(title)?.length;
    return held === 2 || held === 3
      ? (EDITION_NAMES.find((e) => e.key === `${held}in1`) ?? null)
      : null;
  }
  const name = seriesName(title);
  const endsTheName = withoutEdition(name) !== name;
  const outsideTheName = !editionNameOf(name);
  return endsTheName || outsideTheName ? edition : null;
}

// a light novel's volumes are named "Overlord Light Novel, Vol. 3" (see
// prices/lightNovel.ts); a store lists it as "Overlord, Vol. 3 (light novel)"
// or plain "Overlord, Vol. 3". So the series is compared by its own name, and
// the format on its own
// "Light novel", "(LN)", "LN Vol. 3" or a bare "Novel", but not "Graphic novel"
const SAYS_NOVEL = /\blight\s*novels?\b|\bln\b|(?<!graphic\s)\bnovels?\b/gi;
const SAYS_MANGA = /\b(manga|comics?|graphic novels?)\b/i;
export const isNovelBook = (bookTitle: string) =>
  /\blight novel$/i.test(seriesName(bookTitle));

// what a shopping search is asked: "manga" steers it off novels and art books
// of the same name, so a light novel's own title ("… Light Novel, Vol. 3")
// goes without it
// A book its publisher names by its volumes is asked for that way ("… Vol.
// 3-4"): no store calls it "Book 2"
export const shoppingQuery = (
  bookTitle: string,
  held?: { from: number; to: number; byRun?: boolean } | null,
  whole?: Whole | null,
) => {
  if (held?.byRun)
    return `${searchName(bookTitle)} Vol. ${held.from}-${held.to} manga`;
  if (isNovelBook(bookTitle)) return bookTitle;
  // (a whole manga in one book goes by its name alone)
  return whole ? `${searchName(bookTitle)} manga` : `${bookTitle} manga`;
};
// the series as matching compares it. With "Vol. N" in the title, a number
// before it is part of the name ("Kaiju No. 8, Vol. 3", "Mob Psycho 100,
// Vol. 2"); only without one is a trailing number the volume ("Blue Lock 4")
const HAS_VOL = /\bvol(?:ume)?\.?\s*\d/i;
const seriesWords = (title: string) => {
  const t = title.replace(SAYS_NOVEL, " ");
  if (!HAS_VOL.test(t)) return seriesOf(t);
  return normalize(
    t
      .replace(BOOK, "")
      .replace(/\(.*?\)/g, "")
      .replace(/,?\s*\bvol(?:ume)?\.?\s*\d+.*$/i, ""),
  );
};
// the same, case kept, for a search ("Kaiju No. 8 vol 3")
export const searchName = (title: string) =>
  HAS_VOL.test(title)
    ? title
        .replace(BOOK, "")
        .replace(/\(.*?\)/g, " ")
        .replace(/,?\s*\bvol(?:ume)?\.?\s*\d+.*$/i, "")
        .replace(/\s+/g, " ")
        .trim()
    : seriesName(title);
// a listing that names the other format: "(manga)" for a novel's volume, or
// "(light novel)" for a manga's
const otherFormat = (listingTitle: string, bookTitle: string) => {
  const saysNovel = (text: string) =>
    new RegExp(SAYS_NOVEL.source, "i").test(text);
  const novel = saysNovel(listingTitle);
  if (isNovelBook(bookTitle)) return !novel && SAYS_MANGA.test(listingTitle);
  // "The Novel's Extra" is a manga: its own name can't count against it
  return novel && !saysNovel(seriesName(bookTitle));
};

// exact series match, for clean catalog titles (Google Books)
export const sameVolume = (a: string, b: string) =>
  !otherFormat(a, b) &&
  seriesWords(a) === seriesWords(b) &&
  (volumeOf(a) === volumeOf(b) || (isNaN(volumeOf(a)) && isNaN(volumeOf(b))));

// box sets, bundles and "vols 1-3" never count as a single volume
const MULTI_VOLUME =
  /\b(box(ed)?\s*set|set of|collection|bundle|lots?|omnibus|complete\s+(set|series|run|collection)|full\s+(set|run|series)|all\s+volumes|vol(ume)?s)\b|(?<!\d)\d{1,3}\s*[-–~]\s*(vol(ume)?\.?\s*)?\d{1,3}(?!\d|\s*(st|nd|rd|th)\b)|(?<!\d)\d{1,3}\s*(?:and|&)\s*(vol(ume)?\.?\s*)?\d{1,3}(?!\d)|\bvol(ume)?s?\.?\s*\d{1,3}\s*,\s*&?\s*\d{1,3}(?!\d|\s*(st|nd|rd|th|pages?|pgs?|books?|print\w*|ed(ition)?s?)\b)/i;
export const isSingleVolume = (listingTitle: string) =>
  !MULTI_VOLUME.test(listingTitle);

// Japanese-language imports show up for popular series
export const JAPANESE_EDITION =
  /\bjapanese\b|[぀-ヿ一-龯]|japanzon|kanji hunter/i;
// other languages and their imprints, and books sent from Japan. Read on a
// normalized listing with the series' own words taken out (accents gone)
export const FOREIGN_EDITION =
  /\b(espanol|spanish|en espanol|french edition|in french|francais|italian|italiano|german|deutsch|portugues|portuguese|brasil|chinese|korean|panini|pika|glenat|planeta|norma editorial|carlsen|ivrea|from japan|japan version|original version|japan (book|comic|manga|edition|import)|(manga|comic) japan)\b/;
// a different edition of the volume, named in a listing; a title search
// keeps a listing only when the catalog's title names the same edition.
// Rebinds ("[Royal Edition]", "leather bound") are a third party's, never
// the publisher's book
const EDITIONS =
  /\b(vizbig|omnibus|\d in 1|deluxe|ultimate|collectors?|black edition|cine manga|perfect edition|fullmetal edition|master edition|special edition|limited edition|hardcover edition)\b/g;
export const REBOUND =
  /\b(royal\s*edition|leather\s*bound|rebound|rebind|re bound)\b/;
// any "<word> edition" too ("Definitive Edition"), except words that don't
// make it another book
const ANY_EDITION = /\b([a-z]+) edition\b/g;
const PLAIN_EDITION =
  /^(1st|first|2nd|second|english|us|usa|american|paperback|standard|regular|original|print|printing|book|manga|new|this)$/;
export const editionsOf = (title: string) => {
  const t = normalize(title);
  const found = new Set(t.match(EDITIONS) ?? []);
  for (const [, word] of t.matchAll(ANY_EDITION))
    if (!PLAIN_EDITION.test(word!)) found.add(`${word} edition`);
  return found;
};
export const otherEdition = (listingTitle: string, bookTitle: string) => {
  const own = editionsOf(bookTitle);
  return [...editionsOf(listingTitle)].some((e) => !own.has(e));
};

// the volume number a listing spells out, undefined when it doesn't:
// "Vol. 9", "#9", or "Book 9" (a book holding several volumes, numbered as
// its publisher does: see bookNumberOf)
// "Vol. 7" wins over "#9" when a title has both ("Musashi #9 Volume 7")
const statedVolume = (listingTitle: string) =>
  listingTitle.match(/\bvol(?:ume)?\.?\s*(\d+)/i)?.[1] ??
  listingTitle.match(/(?:#|\bbook)\s*(\d+)/i)?.[1];

// for a search by ISBN, where a title can be worded any way at all: only a
// title saying it's a different volume counts against it
export const namesOtherVolume = (listingTitle: string, bookTitle: string) => {
  const wanted = volumeOf(bookTitle);
  const stated = statedVolume(listingTitle);
  return !isNaN(wanted) && stated !== undefined && Number(stated) !== wanted;
};

// The volumes a page's book holds, when it holds several under a number of
// its own ("…, Book 2" is vols 3 and 4: CatalogBook.inBook). Stores name
// such a book either way: by its number ("Vinland Saga Book 2") or by its
// volumes ("Booty Royale … Vols. 3-4", the only name Seven Seas gives it).
// Every rule below drops a listing naming several volumes as a set, so a
// page knowing its book's volumes passes them along, and a listing naming
// exactly those, as one book, is the page's own.
//   book: its own number
//   byRun: its publisher names it by its volumes alone. Only then is such a
//     listing taken from a search by title or a shop's results: where a
//     series' books go by their numbers, "Vol 1-2" from a search is as
//     likely two of them. Found by the book's ISBN, either kind is trusted
export type Held = { from: number; to: number; book?: number; byRun?: boolean };
const SAYS_OMNIBUS = /\(?\bomnibus\b\)?/gi;
export const withoutOmnibusWord = (title: string) =>
  title.replace(SAYS_OMNIBUS, " ");
// a distributor's code ("(C: 0-1-0)") and hyphens a keyboard hasn't got
// would read as other volumes, or as none
const asRead = (title: string) =>
  withoutOmnibusWord(title)
    .replace(/\(\s*c\s*:\s*[\d-]+\s*\)/gi, " ")
    .replace(/[‐‑‒—−]/g, "-");
// two books sold together, or one of them: "Books 1-2", "Book 1 & 2",
// "both", "pair", "x2"
const TWO_BOOKS =
  /\bbooks\s*\d|\bbook\s*\d+\s*(?:-|–|&|and)\s*\d|\b(both|pair|x\s?2|(2|two)\s*(books|copies|volumes))\b/i;
// "Omnibus 2" then its volumes ("- Vol 3-4", ": Vols. 3-4"); not "Omnibus
// 3-4", whose numbers are the volumes
const OMNIBUS_NUMBER = /\bomnibus\s*#?0*(\d{1,3})\s*[-–:,(]\s*(?=vol)/i;
export const isBookOfRun = (listingTitle: string, held: Held) => {
  // its own number before its volumes ("Omnibus 2 - Vol 3-4") isn't the
  // start of a run, and has to be this book's
  const numbered = listingTitle.match(OMNIBUS_NUMBER);
  if (numbered && held.book !== undefined && Number(numbered[1]) !== held.book)
    return false;
  const own = numbered
    ? listingTitle.replace(OMNIBUS_NUMBER, " ")
    : listingTitle;
  const bare = asRead(own);
  if (SEVERAL_BOOKS.test(bare) || PICK_ONE.test(bare)) return false;
  if (TWO_BOOKS.test(bare) || ONE_OF_RUN.test(bare)) return false;
  const runs = mergedRuns(bare);
  if (runs.length !== 1 || runs[0]![0] !== held.from || runs[0]![1] !== held.to)
    return false;
  // a number it gives as its own is the book's ("Book 2, Vols. 3-4") or the
  // run's first ("Vol. 3-4"): "Vol 7, ships in 3-4 days" is volume 7
  const stated = statedVolume(bare);
  return (
    stated === undefined ||
    Number(stated) === held.from ||
    Number(stated) === held.book
  );
};
// found by this book's ISBN, where a title can be worded any way: dropped
// only for saying it's something else (a set, another volume). With the
// page's volumes known, naming exactly those is naming this book, and
// "Omnibus Volume 2" is its number, not a collection
export const fitsFoundByIsbn = (
  listingTitle: string,
  bookTitle: string,
  held?: Held | null,
) => {
  if (!held)
    return (
      (isSingleVolume(listingTitle) &&
        !namesOtherVolume(listingTitle, bookTitle)) ||
      isThisOmnibus(listingTitle, bookTitle, "isbn")
    );
  if (isBookOfRun(listingTitle, held)) return true;
  const bare = withoutOmnibusWord(listingTitle);
  return isSingleVolume(bare) && !namesOtherVolume(bare, bookTitle);
};
// the series opens the listing (after a seller's few words): not another
// book ending in its name, or a spin-off
export const opensWithSeries = (listingTitle: string, bookTitle: string) => {
  const series = seriesWords(bookTitle);
  return (
    Boolean(series) &&
    new RegExp(`^${LEADING}${seriesPattern(series)}( |$)`).test(
      normalize(listingTitle),
    )
  );
};
// a shop's listing for a book its publisher names by its volumes: of this
// series, format and edition, and naming either those volumes or (with none
// named) the book's own number
const heldListingMatches = (
  listingTitle: string,
  bookTitle: string,
  held: Held,
) => {
  if (otherFormat(listingTitle, bookTitle)) return false;
  // ("omnibus" is what stores call such a book, not another edition of it)
  const bare = withoutOmnibusWord(listingTitle);
  if (otherEdition(bare, bookTitle)) return false;
  if (!opensWithSeries(listingTitle, bookTitle)) return false;
  if (isBookOfRun(listingTitle, held)) return true;
  if (MULTI_VOLUME.test(bare)) return false;
  return Number(statedVolume(bare)) === bookNumberOf(bookTitle);
};

// A short manga sold whole in one book ("Look Back", "Solanin": the page is
// "Look Back, Vol. 1", bookTitles.ts) is listed under its bare name, with no
// number for the rules below to hold it to, and other books share such names
// ("Look Back in Anger"). So its listing has to be the name and nothing
// more: only words for what kind of book it is, a "Vol. 1", and its author,
// who then has to be this manga's
export type Whole = { authors: string | null };
const KIND_OF_BOOK =
  /\b(manga|paperback|hardcover|softcover|graphic novel|gn|tp|tpb|english|eng|new|book|books|comics?|one shot|complete|edition|viz|media|llc|signature|kodansha|seven seas|yen press|vertical|dark horse|tokyopop|vol(ume)? 1|used|like|brand|sealed|very|good|acceptable|condition|97[89]\d{10})\b/g;
const tidy = (text: string) =>
  text.replace(KIND_OF_BOOK, " ").replace(/\s+/g, " ").trim();
export const isWholeBook = (
  listingTitle: string,
  bookTitle: string,
  whole: Whole,
) => {
  if (otherFormat(listingTitle, bookTitle)) return false;
  if (SEVERAL_BOOKS.test(listingTitle)) return false;
  // (its Japanese book: the script is gone once a title is tidied)
  if (JAPANESE_EDITION.test(listingTitle)) return false;
  // One of its authors (a record can credit several: "Tatsuki Fujimoto,
  // Judit Moreno"), whichever name comes first, and nobody and nothing else
  const authors = (whole.authors ?? "")
    .split(/,|&|\band\b/)
    .map((one) => normalize(one).split(" ").filter(Boolean))
    .filter((words) => words.length > 0);
  const theirs = new Set(authors.flat());
  const isAnAuthor = (text: string) => {
    const said = text.split(" ").filter(Boolean);
    return (
      authors.some((words) => words.every((word) => said.includes(word))) &&
      said.every((word) => theirs.has(word))
    );
  };
  // (what a bracket holds is read too: "(Blu-ray)", "(Spanish Edition)")
  const flat = ` ${normalize(listingTitle)} `;
  const series = seriesWords(bookTitle);
  const at = flat.indexOf(` ${series} `);
  if (!series || at < 0) return false;
  const [after = "", ...by] = flat.slice(at + series.length + 1).split(/ by /);
  // around the name: only words for what kind of book it is, or its author
  // ("Look Back - Tatsuki Fujimoto - Paperback"); after "by", its author
  const around = [tidy(flat.slice(0, at)), tidy(after)];
  if (!around.every((part) => part === "" || isAnAuthor(part))) return false;
  return !by.length || isAnAuthor(tidy(by.join(" ")));
};

// A page that is itself an omnibus ("Attack on Titan Omnibus 9 (Vol.
// 25-27)", "One Piece (Omnibus Edition), Vol. 1"): its own listings say
// "omnibus" or the volumes inside, which the rules below take for a set, so
// even its publisher's exact title was dropped. One naming this omnibus (its
// kind, its number, volumes that fit the page's) is the page's own. Only
// ever adds to what the rules below accept
const ITS_CONTENTS =
  /[:,]?\s*\bincludes\s+vol.*$|\(\s*(?:vols?|volumes?)\.?\s*[\d\s,&–-]+\)|(?<![\d-])\d{1,3}(?:\s*-\s*\d{1,3}){2,}(?![\d-])/gi;
const ITS_NUMBER =
  /\b(?:omnibus|vizbig|in\s*-?\s*1|edition)\)?\s*,?\s*(?:vol(?:ume)?\.?\s*)?#?0*(\d{1,3})\b(?!\s*-?\s*in\s*-?\s*1\b)/i;
// several of them, by their own numbers: "Omnibus 1-2", "Omnibus 9 + 10"
const SEVERAL_NUMBERED =
  /\b(?:omnibus|vizbig|in\s*-?\s*1|edition)\)?\s*,?\s*(?:vol(?:ume)?s?\.?\s*)?#?\d{1,3}(?:\s*(?:-|–|&|\+|\/|,|\band\b|\bthru\b|\bto\b)\s*|\s+)(?:(?:omnibus|vol(?:ume)?\.?)\s*)?#?\d{1,3}\b(?!\s*-?\s*in\s*-?\s*1\b)/i;
// two numbers joined: never one book's own number
const A_RUN =
  /\d{1,3}\s*(?:-|–|&|,|\+|\/|\band\b|\bthru\b|\bto\b)\s*(?:(?:omnibus|vol(?:ume)?\.?)\s*)?#?\d{1,3}(?!\d|\s*(?:st|nd|rd|th)\b)/gi;
const omnibusNumber = (title: string, runsAreNumbers = false) => {
  const kept = title.replace(ITS_CONTENTS, " ");
  const bare = runsAreNumbers ? kept.replace(A_RUN, " ") : kept;
  const said = statedVolume(bare);
  const own = bare.match(ITS_NUMBER)?.[1];
  // two numbers that disagree ("Omnibus 3 Vol. 9") name no one book
  if (said !== undefined && own !== undefined && Number(said) !== Number(own))
    return NaN;
  const n = said ?? own;
  return n === undefined ? null : Number(n);
};
export const isThisOmnibus = (
  asListed: string,
  bookTitle: string,
  by: "isbn" | "title",
) => {
  if (!isOmnibusBook(bookTitle)) return false;
  return isOmnibusOf(
    // (a distributor's code reads as volumes: "(C: 0-1-1)")
    asListed.replace(/\(\s*c\s*:\s*[\d-]+\s*\)/gi, " "),
    bookTitle,
    by,
  );
};
const isOmnibusOf = (
  listingTitle: string,
  bookTitle: string,
  by: "isbn" | "title",
) => {
  if (otherFormat(listingTitle, bookTitle)) return false;
  if (SEVERAL_BOOKS.test(listingTitle) || PICK_ONE.test(listingTitle))
    return false;
  if (SEVERAL_NUMBERED.test(listingTitle.replace(ITS_CONTENTS, " ")))
    return false;
  if (TWO_BOOKS.test(listingTitle) || ONE_OF_RUN.test(listingTitle))
    return false;
  if (/\b[2-9]\s*(books|copies)\b/i.test(listingTitle)) return false;
  // (a page whose volumes can't be told: any one short run, however it's
  // written out, "Includes vols. 1, 2 & 3")
  const runs = mergedRuns(listingTitle);
  const oneShortRun =
    pageVolumes(bookTitle) === null &&
    runs.length === 1 &&
    runs[0]![1] - runs[0]![0] < 4;
  if (!fitsOmnibusPage(listingTitle, bookTitle) && !oneShortRun) return false;
  // (its volumes unknown: "Vol. 1 & 2" with no word for one book is two)
  if (
    pageVolumes(bookTitle) === null &&
    runs.length &&
    !OMNIBUS.test(listingTitle)
  )
    return false;
  const wanted = omnibusNumber(bookTitle);
  const stated = omnibusNumber(listingTitle);
  // (its volumes unknown, but an omnibus holds two to four: omnibus 1 never
  // "includes vols. 4, 5 & 6")
  if (oneShortRun && wanted !== null && !isNaN(wanted)) {
    const from = runs[0]![0];
    if (from < 2 * (wanted - 1) + 1 || from > 4 * (wanted - 1) + 1)
      return false;
  }
  if (by === "isbn") return stated === null || stated === wanted;
  return (
    wanted !== null &&
    stated === wanted &&
    // (its volumes unknown, a run may be several books' numbers)
    (pageVolumes(bookTitle) !== null ||
      omnibusNumber(listingTitle, true) === wanted) &&
    OMNIBUS.test(listingTitle) &&
    !otherEdition(listingTitle, bookTitle) &&
    opensWithSeries(listingTitle, bookTitle.replace(ITS_CONTENTS, " ")) &&
    !moreNameFollows(listingTitle, bookTitle.replace(ITS_CONTENTS, " "))
  );
};
// the series' name goes on after it: a spin-off's ("One Piece Party Omnibus
// 1" for One Piece's). A word for the book itself may follow, or its number
const ABOUT_THE_BOOK =
  /^(omnibus|vizbig|black|ultimate|perfect|deluxe|edition|manga|comics?|graphic|vols?|volumes?|v|books?|paperback|hardcover|english|eng|the|by|\d+)$/;
const moreNameFollows = (listingTitle: string, bookTitle: string) => {
  const series = seriesWords(bookTitle);
  const listing = ` ${normalize(listingTitle)} `;
  const at = listing.indexOf(` ${series} `);
  if (!series || at < 0) return false;
  const next = listing
    .slice(at + series.length + 2)
    .trim()
    .split(" ")[0];
  return Boolean(next) && !ABOUT_THE_BOOK.test(next!);
};

// looser match for shop listings, which pad titles ("Jujutsu Kaisen, Vol. 24
// (24) Paperback - by Gege Akutami"): the series words must all appear and
// the volume number must match
export const listingMatches = (
  listingTitle: string,
  bookTitle: string,
  held?: Held | null,
  whole?: Whole | null,
) => {
  if (held?.byRun) return heldListingMatches(listingTitle, bookTitle, held);
  if (whole && isWholeBook(listingTitle, bookTitle, whole)) return true;
  if (isThisOmnibus(listingTitle, bookTitle, "title")) return true;
  if (MULTI_VOLUME.test(listingTitle)) return false;
  if (otherFormat(listingTitle, bookTitle)) return false;
  const series = seriesWords(bookTitle);
  const words = series.split(" ").filter((w) => w.length > 1);
  const listing = normalize(listingTitle);
  if (!words.every((w) => listing.includes(w))) return false;

  const wanted = volumeOf(bookTitle);
  if (isNaN(wanted)) return true;
  return Number(statedVolume(listingTitle)) === wanted;
};

// A 979 book has no ISBN-10, so Amazon files it under a code of its own and
// only the title says it's this one. Amazon titles such books its publisher's
// way ("Gachiakuta 11", "Dai Dark Deluxe Edition 1 (Vol. 1-3 Hardcover
// Omnibus)"), with no "Vol." for listingMatches to read. So the whole name has
// to be the same, not only its words: the series, its number and its edition,
// and what a bracket adds has to be known to change nothing
// (not brackets that open a title: "[Oshi no Ko]" is its name)
const BRACKETS = /(?<=\S\s*)(?:\([^()]*\)|\[[^[\]]*\])/g;
const outsideBrackets = (title: string) => title.replace(BRACKETS, " ").trim();
const EDITION_WORD = /\s*\bedition\b/gi;
const straightQuotes = (title: string) => title.replace(/[’‘]/g, "'");
const SAYS_NOTHING_NEW =
  /\b(manga|comics?|graphic novels?|light novels?|novels?|paperback|softcover|book|english)\b/g;
// another script's letters, which normalize() drops: "(한국어판)"
const NOT_LATIN = /(?!\p{Script=Latin})\p{L}/u;
// "(11)", "(Paperback)", "(Vol. 11)"; and for an edition's book, the volumes
// it holds: "(Vol. 1-3 Hardcover Omnibus)" is book 1's, never book 2's
const bracketFits = (bracket: string, number: number, isEdition: boolean) => {
  let left = normalize(bracket.replace(/[‐‑‒–—]/g, "-").replace(/-/g, " to "))
    .replace(SAYS_NOTHING_NEW, " ")
    .replace(/\bvol(ume)?s?\b/g, " ");
  if (isEdition) {
    left = left.replace(/\b(omnibus|deluxe|edition|hardcover)\b/g, " ");
    const run = left.match(/(\d+) to (\d+)/);
    if (run) {
      const [from, to] = [Number(run[1]), Number(run[2])];
      const before = number - 1;
      if (to <= from || to - from > 4) return false;
      if (from < 2 * before + 1 || from > 5 * before + 1) return false;
      left = left.replace(run[0], " ");
    }
  }
  left = left.trim();
  return left === "" || (/^\d+$/.test(left) && Number(left) === number);
};
export const isTitledAs = (asListed: string, asTitled: string) => {
  const tidied = (title: string) => straightQuotes(title.replace(/\s+/g, " "));
  const listingTitle = tidied(asListed);
  const bookTitle = tidied(asTitled);
  if (NOT_LATIN.test(listingTitle)) return false;
  const listing = outsideBrackets(listingTitle);
  const book = outsideBrackets(bookTitle);
  const number = volumeOf(book);
  if (isNaN(number)) return false;
  if (SEVERAL_BOOKS.test(listingTitle) || MULTI_VOLUME.test(listing))
    return false;
  if (otherFormat(listingTitle, bookTitle)) return false;
  // (a manga and its novel can share a name: a novel's has to say so)
  if (isNovelBook(bookTitle) && !saysNovel(listingTitle)) return false;
  if (JAPANESE_EDITION.test(listingTitle)) return false;
  if (FOREIGN_EDITION.test(withoutSeriesWords(listingTitle, bookTitle)))
    return false;
  const edition = editionNameOf(bookTitle);
  if (editionNameOf(listingTitle)?.key !== edition?.key) return false;
  const brackets = listingTitle.match(BRACKETS) ?? [];
  const series = seriesWords(book);
  const fits = (one: string) =>
    normalize(one) === series || bracketFits(one, number, edition !== null);
  if (!brackets.every(fits)) return false;
  const plain = (title: string) =>
    title.replace(EDITION_WORD, "").replace(/&/g, " and ");
  return sameVolume(plain(listing), plain(book));
};

// Amazon files a deluxe hardcover as the "Hardcover" of another edition's
// listing: Vagabond Definitive 2 is under "Vagabond, Vol. 2 (VIZBIG
// Edition)". Whether a row is such a listing for this page's book: the same
// series and number, as an omnibus edition, and the page's an edition only
// made in hardcover (a Collector's or an Anniversary one may be paperback)
const HARDCOVER_EDITIONS = new Set([
  "deluxe",
  "definitive",
  "fullmetal",
  "hardcover",
  "grimoire",
]);
export const isOmnibusTwin = (listingTitle: string, bookTitle: string) => {
  if (!HARDCOVER_EDITIONS.has(editionOfTitle(bookTitle)?.key ?? ""))
    return false;
  if (editionOfTitle(listingTitle)?.kind !== "omnibus") return false;
  if (SEVERAL_BOOKS.test(listingTitle)) return false;
  if (otherFormat(listingTitle, bookTitle)) return false;
  if (JAPANESE_EDITION.test(listingTitle)) return false;
  if (FOREIGN_EDITION.test(withoutSeriesWords(listingTitle, bookTitle)))
    return false;
  return (
    volumeOf(outsideBrackets(listingTitle)) ===
      volumeOf(outsideBrackets(bookTitle)) &&
    normalize(seriesOfBook(listingTitle)) === normalize(seriesOfBook(bookTitle))
  );
};

// for a search by title (eBay, when the ISBN isn't enough), where the other
// format turns up easily. A light novel's listing must say it's a novel. A
// manga's must not, and when the other format is around (the series has
// both, like Overlord) it must say it's manga (or a comic), since a novel's
// listing doesn't always say so. "Light nov…" cut short still counts
// "(Light nov…", or cut before that: "(Lig..." / "(Light" at the very end
const CUT_NOVEL = /\blight\s*nov|\(\s*lig(h|ht)?\s*(\.{2,}|…)?\s*$/i;
export const saysNovel = (title: string) =>
  new RegExp(SAYS_NOVEL.source, "i").test(title) || CUT_NOVEL.test(title);
export const formatFits = (
  listingTitle: string,
  bookTitle: string,
  bothFormatsAround = true,
) => {
  if (otherFormat(listingTitle, bookTitle)) return false;
  if (isNovelBook(bookTitle)) return saysNovel(listingTitle);
  if (CUT_NOVEL.test(listingTitle)) return false;
  return !bothFormatsAround || SAYS_MANGA.test(listingTitle);
};

// the series name right before this volume's number ("Overlord, Vol. 16",
// "Overlord #16"), so other books sharing a word ("Primordial Overlord: A
// Cultivation Saga, Volume 16") don't pass
// The series has to open the listing, after at most a few words sellers put
// first ("NEW", "Sealed", "English", a publisher), so another book ending in
// the name ("Kenka Bancho Otome: Love's Battle Royale, Vol. 1") or a spin-off
// ("Wolf and Parchment: New Theory Spice and Wolf") doesn't pass. A listing
// opening with the author is still found by the ISBN search
const LEADING =
  "((new|brand|sealed|english|eng|manga|used|like|very|good|book|books|lot|viz|media|yen|press|kodansha|tokyopop|seven|seas|dark|horse|square|enix|vertical|comics|denpa|ghost|ship|udon|paperback|hardcover|the) )*";
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// the series as a pattern: a leading "the" may be left out ("Promised
// Neverland Vol 3" for "The Promised Neverland")
const seriesPattern = (series: string) =>
  escapeRe(series).replace(/^the /, "(the )?");
export const seriesThenVolume = (listingTitle: string, bookTitle: string) => {
  const n = volumeOf(bookTitle);
  const series = seriesWords(bookTitle);
  if (isNaN(n) || !series) return false;
  return new RegExp(
    `^${LEADING}${seriesPattern(series)} ((omnibus|vizbig|\\d in 1|manga|comic|comics|light novel|novel|edition|english|eng|graphic|paperback|the|[a-z]+ edition) )*(vol(ume)? |v ?|no |book )?0*${n}( |$)`,
  ).test(normalize(listingTitle.replace(/#/g, " ")));
};

// merchandise that shares a series' name: figures, cards, posters and such
export const NOT_A_BOOK =
  /\b(figures?|figurines?|statues?|trading\s*cards?|tcg|foil|union\s*arena|weiss|poster|plush|keychains?|key\s*chain|stickers?|acrylic|stand(ee)?|funko|nendoroid|cosplay|costume|shirt|hoodie|dvd|blu-?ray|vinyl|puzzle|pins?|badge|wall\s*scroll|mug|lamp|games?|toys?|dub(bed)?|sub(bed|titled)?|episodes?|ost|soundtrack|cd|discs?|ccg|tin|charms?|art\s*prints?|model\s*kit|gashapon)\b/i;
// a set from a title search must say it's books, so "Box Set" means volumes
const SAYS_BOOKS =
  /\b(manga|novels?|books?|vol(ume)?s?|paperbacks?|hardcovers?|english)\b|\bv\.?\s*\d/i;
export const setOfBooks = (listingTitle: string) =>
  SAYS_BOOKS.test(listingTitle) && !NOT_A_BOOK.test(listingTitle);

// A listing with the series' own name taken out, for tests that a word in
// that name would trip: "Is It Wrong to Try to Pick Up Girls in a Dungeon?"
// isn't a "pick your volume" listing, "No Game No Life" isn't a game, and
// "Musashi #9 Vol. 7" is volume 7.
// - withoutSeriesWords: every word of the name, wherever it is (titles get
//   cut short: "Is It Wrong to Try to Pick Up Girls i..."), for keywords
// - withoutSeriesName: the name as a whole, so a number in it goes but the
//   volume's own number stays, for reading volumes
export const withoutSeriesWords = (listingTitle: string, bookTitle: string) => {
  const words = new Set(seriesWords(bookTitle).split(" "));
  return normalize(listingTitle)
    .split(" ")
    .filter((w) => !words.has(w))
    .join(" ");
};
export const withoutSeriesName = (listingTitle: string, bookTitle: string) => {
  const words = seriesWords(bookTitle).split(" ").filter(Boolean);
  if (!words.length) return listingTitle;
  const name = new RegExp(
    words
      .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("[^a-z0-9]+"),
    "i",
  );
  return listingTitle.replace(name, " ");
};

// the series' words all appear in a listing's title
export const namesSeries = (listingTitle: string, bookTitle: string) => {
  const listing = normalize(listingTitle);
  return seriesWords(bookTitle)
    .split(" ")
    .filter((w) => w.length > 1)
    .every((w) => listing.includes(w));
};

// one book holding several volumes, as a listing names it: an omnibus, a
// "3-in-1", a VIZBIG edition, or volumes joined in its own name ("One Piece:
// East Blue 1-2-3"). Not a set of books (a box, a lot, a bundle)
const OMNIBUS =
  /\b(omnibus|vizbig|\d\s*-?\s*in\s*-?\s*1|black\s+edition|ultimate\s+edition)\b/i;
// "1-2-3": three volumes in a row, from 1 up. A longer run ("1-6-7-8-10", a
// lot) or a code ("C: 0-1-2") isn't one book
const JOINED = /(?<![\d-])(\d{1,3})-(\d{1,3})-(\d{1,3})(?![\d-])/;
const joinedVolumes = (title: string) => {
  const m = title.match(JOINED);
  if (!m) return false;
  const [a, b, c] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return a >= 1 && b === a + 1 && c === b + 1;
};
const SEVERAL_BOOKS = /\b(box(ed)?\s*set|set|lot|bundle|collection)\b/i;
export const severalBooks = (listingTitle: string) =>
  SEVERAL_BOOKS.test(listingTitle);
export const isOmnibusListing = (listingTitle: string) =>
  (OMNIBUS.test(listingTitle) || joinedVolumes(listingTitle)) &&
  !SEVERAL_BOOKS.test(listingTitle);
// a volume page that is itself such a book: its own listings are this book,
// not a collection holding it
export const isOmnibusBook = (bookTitle: string) =>
  omnibusVolumes(bookTitle) !== null ||
  OMNIBUS.test(bookTitle) ||
  joinedVolumes(bookTitle);

// what a listing must call itself to be shown as a box set, read on top of
// its range: a seller's lot of whatever volumes they had ("Bleach Vol. 8-10
// & 22 ... Book Lot") holds a range too, but isn't one. Read with the
// series' own words taken out (withoutSeriesWords), so a name can't say it
const SAYS_BOX_SET = /\bbox(ed)?\b|\bcompleted?\b/i;
const SAYS_LOT =
  /\b(lot|lots|bundle|loose|mixed|assorted|random|singles?|used\s+books)\b/i;
// "Box" says it; "complete" alone only for a whole run from volume 1 (or
// one naming no range), so "Manga Set - Complete - Vol 1-5, 8 & 20" isn't
// one. A set's volumes are also one unbroken run: gaps make it a lot
export const saysBoxSet = (bareListing: string, listingTitle: string) => {
  if (!SAYS_BOX_SET.test(bareListing) || SAYS_LOT.test(bareListing))
    return false;
  const runs = mergedRuns(listingTitle);
  if (runs.length > 1) return false;
  if (/\bbox(ed)?\b/i.test(bareListing)) return true;
  return !runs.length || runs[0]![0] <= 1;
};

// a set is this series' own, not a sequel's or a spin-off's ("Tokyo Ghoul:re
// Complete Box Set" on Tokyo Ghoul's page): right after the series name
// comes a word about the set itself, not more name
const AFTER_NAME =
  /^(box(ed)?|complete(d)?|season|part|the|manga|comics?|graphic|light|novels?|vols?|volumes?|v|by|english|eng|set|series|collection|deluxe|edition|books?|paperbacks?|hardcovers?|hardback|official|viz|kodansha|yen|\d+)$/;
export const ownSeriesSet = (listingTitle: string, bookTitle: string) => {
  const series = seriesWords(bookTitle);
  const listing = ` ${normalize(listingTitle)} `;
  const at = listing.indexOf(` ${series} `);
  if (!series || at < 0) return false;
  // and it opens the title, as a single copy's must ("The Complete Chi's
  // Sweet Home Box Set" too)
  if (
    !new RegExp(`^${LEADING}((the|complete|completed|official) )*$`).test(
      `${listing.slice(1, at + 1).trimStart()}`,
    )
  )
    return false;
  const next = listing
    .slice(at + series.length + 2)
    .trim()
    .split(" ")[0];
  return !next || AFTER_NAME.test(next);
};

// a box set, or a run of volumes sold together, that holds this volume: a
// range that covers it ("Vols. 1-16", "1 to 16"), or a box or complete set
// with no range. A mixed lot ("lot of 5") with no range isn't one
const RANGE =
  /(?<!\d)(\d+)\s*(?:-|–|~|to|thru)\s*(?:vol(?:ume)?\.?\s*)?(\d+)(?!\d|\s*(?:st|nd|rd|th)\b)/gi;
// with no range, only a complete set surely holds this volume: "Box Set 3:
// Thriller Bark to New World" doesn't say which volumes it has
const COMPLETE_SET =
  /\bcomplete\b.*\b(box(ed)?\s*set|set|series|collection)\b/i;
// a listing that sells one volume of many ("Vol 1-26, pick your volume",
// "price for 1 volume only"): its range isn't what's for sale
export const PICK_ONE =
  /\b(pick|choose|select|variations?|you\s*pick|your\s*choice)\b/i;
// on a listing naming a run, these mean one volume of it is for sale; on a
// single copy ("Manga Single Volume", "sold each") they mean nothing
const ONE_OF_RUN =
  /\b(each|individual(ly)?|price\s*for\s*(1|one)|single\s*volumes?|singles)\b/i;
// the volumes a listing names, as ranges: "1-16" and "1 to 16"; a chain
// ("7-8-9", "1-6-7-8-10") is its own numbers; "Vols. 10, 11 & 12" too
const CHAIN = /(?<![\d-])\d{1,3}(?:\s*-\s*\d{1,3}){2,}(?![\d-])/g;
const LISTED = /\bvol(?:ume)?s?\.?\s*(\d{1,3}(?:\s*(?:,|&|and)\s*\d{1,3})+)/gi;
const SEQUENCE =
  /(?<![\d-])\d{1,3}(?:\s*[-–]\s*\d{1,3})?(?:\s*(?:,|&|\band\b)\s*\d{1,3}(?:\s*[-–]\s*\d{1,3})?(?![\d-]|\s*(?:st|nd|rd|th|pages?|pgs?|books?|print\w*|ed(?:ition)?s?)\b))+/gi;
const rangesOf = (listingTitle: string) => {
  const ranges: (readonly [number, number])[] = [];
  let rest = listingTitle.replace(CHAIN, (chain) => {
    for (const n of chain.split("-")) ranges.push([Number(n), Number(n)]);
    return " ";
  });
  rest = rest.replace(LISTED, (_, list: string) => {
    for (const n of list.match(/\d+/g) ?? [])
      ranges.push([Number(n), Number(n)]);
    return " ";
  });
  // a list mixing runs and single volumes: "Vol 1-5, 8 & 20"
  rest = rest.replace(SEQUENCE, (list) => {
    for (const part of list.split(/\s*(?:,|&|\band\b)\s*/)) {
      const [a, b] = part.split(/\s*[-–]\s*/).map(Number);
      if (a === undefined || isNaN(a)) continue;
      const to = b === undefined || isNaN(b) ? a : b;
      if (to >= a && to <= 200) ranges.push([a, to]);
    }
    return " ";
  });
  for (const m of rest.matchAll(RANGE)) {
    const [from, to] = [Number(m[1]), Number(m[2])];
    if (from >= 0 && to > from && to <= 200) ranges.push([from, to]);
  }
  return ranges;
};
// a listing that can be this omnibus page's own book: the volumes it names
// fit inside the page's, or (when the page's can't be told) are few enough
// for one book. "Vagabond VizBig Edition (Vol. 1-12)" isn't VIZBIG 11
export const fitsOmnibusPage = (listingTitle: string, bookTitle: string) => {
  const named = rangesOf(listingTitle);
  if (!named.length) return true;
  const held = pageVolumes(bookTitle);
  // the volumes it names are exactly the page's: "Contains Volumes 9 & 10"
  // for Black Edition 5, not "Vol. 1 & 2" (two books) for a 3-in-1's first.
  // Contents a title gives ("Includes Vols. 1, 2", cut short) may be part
  if (held?.length) {
    if (/\b(includes|contains)\b/i.test(listingTitle))
      return named.every(
        ([from, to]) => from >= Math.min(...held) && to <= Math.max(...held),
      );
    const runs = mergedRuns(listingTitle);
    return (
      runs.length === 1 &&
      runs[0]![0] === Math.min(...held) &&
      runs[0]![1] === Math.max(...held)
    );
  }
  // the page's volumes unknown: one short run at most ("Vol. 1 & 2" of a
  // 3-in-1 is two books)
  return named.length === 1 && named[0]![1] - named[0]![0] < 4;
};

// the volumes a listing names as unbroken runs: "Vol. 7-11, Vol. 12-29" is
// one (7-29); "Vol 1-5, 8 & 20" is three
const mergedRuns = (listingTitle: string) => {
  const runs: [number, number][] = [];
  for (const [from, to] of [...rangesOf(listingTitle)].sort(
    (a, b) => a[0] - b[0],
  )) {
    const last = runs.at(-1);
    if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to);
    else runs.push([from, to]);
  }
  return runs;
};
// how many volumes a set's ranges hold ("Vol. 7-11, Vol. 12-29": 23), 0 when
// it names none
export const setSize = (listingTitle: string) =>
  rangesOf(listingTitle).reduce((n, [from, to]) => n + to - from + 1, 0);
// the volumes a volume page is for: its own number, or an omnibus's volumes.
// null: an omnibus or "Book N" whose volumes can't be told
// how many volumes one book of an edition holds: "3-in-1" 3, VIZBIG 3,
// Black Edition and Ultimate Edition 2
const perBook = (title: string) => {
  const n = title.match(/\b(\d)\s*-?\s*in\s*-?\s*1\b/i)?.[1];
  if (n) return Number(n);
  if (/\bvizbig\b/i.test(title)) return 3;
  if (/\b(black|ultimate)\s+edition\b/i.test(title)) return 2;
  return null;
};
const pageVolumes = (bookTitle: string): number[] | null => {
  const held = omnibusVolumes(bookTitle);
  if (held?.length) return held;
  // "Death Note Black Edition, Vol. 5" holds vols 9 and 10
  const each = perBook(bookTitle);
  const n = volumeOf(bookTitle);
  if (each && !isNaN(n))
    return Array.from({ length: each }, (_, i) => (n - 1) * each + 1 + i);
  if (held) return null;
  if (bookNumberOf(bookTitle) !== null || isOmnibusBook(bookTitle)) return null;
  return isNaN(n) ? [] : [n];
};
export const setHolds = (listingTitle: string, bookTitle: string) => {
  if (PICK_ONE.test(listingTitle) || ONE_OF_RUN.test(listingTitle))
    return false;
  // a set of the page's own edition counts in that edition's numbers: "Death
  // Note Black Edition Complete Set Vol 1-6" holds Black Edition 5. Not
  // another single book of it ("2-in-1 Edition, Vol. 5: Includes Volumes 9
  // & 10" on 2-in-1 Vol. 9's page), which counts in volumes
  const ownEdition =
    perBook(bookTitle) !== null &&
    !isOmnibusListing(listingTitle) &&
    [...editionsOf(listingTitle)].some((e) => editionsOf(bookTitle).has(e));
  const wanted = ownEdition ? [volumeOf(bookTitle)] : pageVolumes(bookTitle);
  // ISBN-like runs ("978-1-9753...") aren't ranges: only small numbers count
  const ranges = rangesOf(listingTitle);
  if (ranges.length)
    return (
      !!wanted?.length &&
      wanted.some((v) => ranges.some(([from, to]) => v >= from && v <= to))
    );
  return COMPLETE_SET.test(listingTitle);
};

// "Frieren: Beyond Journey's End" -> "frieren-beyond-journey-s-end"
export const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    // cut to 80, then no dash left at the cut ("...aristocrat-")
    .slice(0, 80)
    .replace(/-+$/, "");

// Google Shopping mixes in things that share a book's title: the anime on
// disc ("Motto To Love Ru Vol. 2 Blu-ray CD Limited Edition"), figures and
// posters. A listing whose own title says it's one of these isn't the book.
// Its description isn't read: a story about figure skating (Medalist) or
// cosplay (My Dress-Up Darling) says those words. A word in the series' own
// name doesn't count. A small extra packed with the book (a poster, a
// sticker) doesn't count either when the listing says it comes with it:
// "with Exclusive Poster", "+ Poster", "w/ Sticker", "Poster Included",
// "with Bonus Postcard and Poster", "Vol. 1 | Free Sticker". A disc,
// figure or plush is never one: those are other products
const NOT_THE_BOOK =
  /\b(blu-?ray|dvd|cds?|soundtrack|ost|figures?(?! skat)|figurines?|posters?|postcards?|keychains?|plush|acrylic|nendoroid|cosplay|t-?shirt|art ?book|tapestry|standee|stickers?|puzzle|funko|vinyl|audio ?books?|audible)\b/gi;
const EXTRAS =
  /^(posters?|stickers?|keychains?|acrylic|art ?book|postcards?)$/i;
const COMES_WITH = /\b(with|bonus|includes?|including|plus|free)\b|\+|\bw\//i;
// after the volume's number, "and", "exclusive", "&", "|" or "," join an
// extra too ("Vol. 1 and Poster", "Vol. 1 Exclusive Poster"); before it
// they're part of a name ("Spice and Wolf"), or merch ("Exclusive Poster")
const JOINS_EXTRA = /\b(and|exclusive)\b|[&|,]/i;
const AFTER_VOLUME = /^.*(\bvol(ume)?\.?\s*\d+|#\s*\d+)/i;
const INCLUDED_AFTER = /^\s*(included|inside|insert)\b/i;
const comesWithBook = (before: string, after: string) => {
  if (INCLUDED_AFTER.test(after)) return true;
  const volume = before.match(AFTER_VOLUME);
  const tail = volume ? before.slice(volume[0].length) : before;
  return COMES_WITH.test(tail) || (volume !== null && JOINS_EXTRA.test(tail));
};
// a special edition the book itself isn't. The book's own title may name
// it without "Edition" ("Berserk Deluxe Volume 1")
const SPECIAL_EDITION =
  /\b(limited|special|collector[’']?s|deluxe|first press) edition\b/i;
// stores that sell from Japan, whose copies are the Japanese edition:
// "Solaris Japan", "Mercari Japan" (the listing seldom says "Japanese")
const SELLS_FROM_JAPAN =
  /japan\b|\bamiami\b|\bplay-?asia\b|\bmandarake\b|\bsuruga-?ya\b|\bbuyee\b|\byesasia\b|\btokyo otaku mode\b/i;
export const notThisBook = (
  item: { title?: string; snippet?: string; source?: string },
  bookTitle: string,
) => {
  const title = item.title ?? "";
  const own = new Set(normalize(bookTitle).split(" "));
  for (const m of title.matchAll(NOT_THE_BOOK)) {
    const word = normalize(m[0]);
    // the series' own whole word ("Figure Skating Club"), never part of one
    if (word.split(" ").every((w) => own.has(w))) continue;
    const before = title.slice(0, m.index);
    const after = title.slice(m.index + m[0].length);
    if (EXTRAS.test(m[0]) && comesWithBook(before, after)) continue;
    return true;
  }
  const special = title.match(SPECIAL_EDITION);
  if (special) {
    // its first word: "deluxe", "limited", "collectors"…
    const kind = normalize(special[1]!).split(" ")[0]!;
    if (!own.has(kind)) return true;
  }
  return SELLS_FROM_JAPAN.test(item.source ?? "");
};
