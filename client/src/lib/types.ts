// The shapes the API sends back. Mirrors server/src (Prisma models and
// prices/service.ts); update both sides together.
// server/src/tests/contract/apiTypes.ts fails the typecheck when one it lists
// differs; a new shape the server sends should get a line there too.
import type { OtherLine } from "./pastTheEdition";
import type { ShelfSort } from "./shelf";

// ---------- the shelf ----------

import type { OwnedBook } from "./books";

export type Manga = {
  id: number;
  userId: number | null;
  name: string;
  genre: string | null;
  description: string | null;
  image: string | null;
  // true = finished reading
  status: boolean;
  // on their To read list: not started yet
  planned: boolean;
  // a light novel rather than a manga
  lightNovel?: boolean;
  // the chapter they're on
  bookmark: number | null;
  // the edition they collect: a line's key ("deluxe"), "singles", or not
  // chosen yet (lib/editions.ts)
  edition?: string | null;
  // the edition they own most of it in, for the stamp on its card
  // ("Definitive +2"); null when that's single volumes. From the server
  editionStamp?: { label: string; short: string; more: number } | null;
  // where they are in the edition they collect, for a card: the book their
  // read volume is in, and the books they own when it's whole books only
  // (the server's util/shelf/editionPlace.ts). Null for single volumes
  editionPlace?: {
    label: string;
    // the line's key ("vizbig"): its books are hidden as "vizbig:5"
    key?: string;
    read: number | null;
    owned: number[] | null;
    // for the New tab, in the edition's books: the next one, how many they
    // don't have, and the furthest they do
    next?: number | null;
    behind?: number;
    upTo?: number | null;
    // the day their next book came out or comes out, when a catalog says
    nextPublished?: string | null;
    // that book's ISBN and title, for its price page
    nextIsbn13?: string | null;
    nextTitle?: string | null;
    // the books out that they don't have, for the New tab's list
    toGet?: EditionBookToGet[];
    // the volumes in each of its books that are out, in order (the Volumes
    // tab's bar); missing from an older server
    books?: number[][];
    // each of those books' number, in the same order (lib/chapterShelf.ts)
    bookNumbers?: number[];
    // the last volume the edition has a book for, and the other editions'
    // books past it (lib/pastTheEdition.ts); missing from an older server
    endsAt?: number | null;
    others?: OtherLine[];
  } | null;
  // the series it's an entry of, edition or not: two entries with the same
  // key are one series ("Vagabond" and "Vagabond VIZBIG Edition"), and the
  // shelf offers to merge them. `plainName`: its name without the edition's
  // words, when it has any
  seriesKey?: string;
  plainName?: string | null;
  // their place kept by the volume instead of the chapter, and the last
  // volume read
  byVolume?: boolean;
  readVolume?: number | null;
  // the last volume they own; null when they don't say
  volumesOwned: number | null;
  // exactly which, when it isn't a run from 1 (lib/ownedVolumes.ts)
  ownedList?: number[];
  // ordered and on their way: Buy next goes past them. Owning one takes it
  // off (the server does)
  orderedList?: number[];
  rating: number | null;
  // when they last changed it: the shelf's "Last updated" order. ISO text;
  // missing on a shelf loaded before the server sent it
  updatedAt?: string;
  // the newest release they've hidden
  seenVolume?: number | null;
  seenChapter?: number | null;
  seenJapanVolume?: number | null;
  // volumes hidden one at a time, on top of everything up to seenVolume
  hiddenVolumes?: number[];
  // an edition's books hidden on New one at a time ("vizbig:5"): a book,
  // never the single volumes it holds
  hiddenBooks?: string[];
  // the latest chapter last found for this series
  latestChapter?: number | null;
  // its books, on a series just deleted: the undo puts them back
  books?: OwnedBook[];
};

// when the next chapter or volume is due. Dates are ISO, null if there isn't one
type ReleaseEstimate = {
  releaseDate: string | null;
  isEstimate: boolean;
};

// the release dates MangaDex gave us for a series
export type ReleaseData = {
  volume?: { volume: string | null; releaseDate: string | null }[];
  // where each volume starts, by chapter (lib/chapterVolumes.ts)
  volumeStarts?: { volume: number; firstChapter: number }[];
  // the series has ended (MangaUpdates): nothing more is coming
  seriesFinished?: boolean;
  newVolume?: ReleaseEstimate & { volume: string | null };
  chapter?: {
    latestReleased: {
      chapterNumber: string | null;
      releaseDate: string | null;
    };
    estimateRelease: ReleaseEstimate & { chapterNumber: string | null };
  };
};

// what's new in English for this reader
export type ReleaseStatus = {
  // Never sent by the server: put on by lib/editionNews.ts for a series
  // collected as an edition that has a book still to get. The New tab then
  // counts and names in that edition's books ("VIZBIG 5", 8 to get)
  editionBooks?: {
    label: string;
    next: number;
    // what's next, in full: "Definitive 3", or past their edition another
    // edition's book or a single volume ("VIZBIG 5", "Vol. 37"); and its
    // stamp on a cover ("Book 3", "Vol. 37")
    nextName: string;
    stamp: string;
    // past their edition, what's next can be a single volume: its number
    // (Prices' Next for you offers single volumes only); null for a book
    single: number | null;
    // the book's key ("vizbig:5") when what's next is an edition's book:
    // it's hidden as that book (Manga.hiddenBooks); null for a single volume
    bookKey?: string | null;
    // the last volume of what's next, when known: Hide on New hides up to
    // it (pages/Home/shelfViews.ts newestOf), as the series page closes a
    // book by its last volume, and the email and alerts go by it. The next
    // single volume can be far before it (a reader who has read past what
    // they own)
    lastVolume?: number | null;
    behind: number;
    // the next book's ISBN and title: its price page is where the card goes
    isbn13?: string | null;
    title?: string | null;
    // every book out that they don't have, in order (the list a card opens)
    toGet?: EditionBookToGet[];
  };
  hasNewVolume: boolean;
  hasNewChapter: boolean;
  // out in Japan past what they own and what's in English; a blank on the shelf
  // counts as owning nothing
  hasNewJapaneseVolume: boolean;
  // on the New tab but for "Hide": listed and not new means they've hidden it
  volumeListed: boolean;
  // their "within" for volumes (Settings), null for "next"; missing from a
  // server older than it. An edition is counted in books (editionNews.ts)
  volumesWithin?: number | null;
  chapterListed: boolean;
  japanListed: boolean;
  // the panel on the details page: they're on the volume right before the newest
  isNextVolumeOut: boolean;
  // how far they've got: what they own, or else the volume their chapter is in
  currentVolume: number | null;
  latestVolume: number | null;
  // the chapter after theirs, up to the latest
  nextChapter: number | null;
  // the volume that chapter is in, when known (server releaseStatus.ts)
  nextChapterVolume?: number | null;
  // for someone reading by the chapter with no books: the chapters in the
  // next volume ("to" null for the newest, whose end isn't known yet)
  nextVolumeChapters?: { from: number; to: number | null } | null;
  // the next English volume after where they are, and its price page
  nextVolume: number | null;
  nextVolumeBook?: { isbn13: string; title: string } | null;
  // the book of two or three that volume is sold in, when it isn't sold on
  // its own (Vinland Saga's Book 8 holds vols. 15 and 16)
  nextVolumeInBook?: InBook | null;
  // English volumes out below their furthest that they don't own (a gap
  // at 12): counted in "N to get", listed first. Saved answers from before
  // have none
  gapVolumes?: { volume: number; isbn13?: string; title?: string }[];
  // set only on the copy shown to a reader who fills gaps first (Settings):
  // nextVolume is then their first gap (lib/releaseMath.ts withGapFirst)
  nextIsGap?: boolean;
  // every English volume past where they are: how far behind they are, and
  // the list a card opens
  outVolumes: { volume: number; isbn13?: string; title?: string }[];
  // the same for what's only out in Japan
  outJapanVolumes: number[];
  // the cover of the Japanese volume an In Japan card is about (MangaDex's,
  // server releaseStatus.ts japanCoverOf); missing from older answers
  japanCover?: string | null;
  latestChapter: number | null;
  latestJapaneseVolume: number | null;
  // for the Chapters list (server releaseStatus.ts), when the chapter list
  // is sure: the volume their chapter is in; the English books holding
  // their next chapter and on; the chapters out past the newest English
  // volume. Saved answers from before have none
  readingVolume?: number | null;
  chapterBooks?: {
    volume: number;
    label: string;
    isbn13?: string;
    title?: string;
    chapters: { from: number; to: number | null } | null;
  }[];
  // the chapters in each volume around theirs, for an edition's books
  // (lib/chapterShelf.ts)
  chapterRanges?: { volume: number; from: number; to: number | null }[];
  chaptersPastEnglish?: {
    volume: number;
    endsAt: number;
    from: number;
    to: number;
  } | null;
};

// what the add / edit forms send
export type MangaForm = {
  name: string;
  genre?: string;
  description?: string;
  image?: string;
  status: boolean;
  planned?: boolean;
  lightNovel?: boolean;
  bookmark?: string | number;
  byVolume?: boolean;
  readVolume?: string | number;
  volumesOwned?: string | number;
  ownedList?: number[];
  // 1 to 5 stars, given on adding it
  rating?: number;
  // the edition they collect, picked on adding it (pages/AddManga/
  // useFormEdition.ts says what goes with it)
  edition?: string;
  today?: string;
  named?: number[];
};

// a scanned barcode's book: GET /api/prices/scan/:isbn
export type ScannedBook = {
  isbn13: string;
  title: string;
  // the first volume it holds; null only when `unsure` and its title names
  // no number
  volume: number | null;
  // The app can't tell which volumes this book holds (an edition whose
  // books vary, with nothing saying): `volumes` is then empty, nothing goes
  // on the shelf, and the scan asks. `edition` and `bookNumber` say which
  // book it is ("Deluxe", 2)
  unsure?: boolean;
  edition?: string | null;
  bookNumber?: number | null;
  // every volume it holds: one, or several for a book like "Vinland Saga,
  // Book 9" (vols 17 and 18)
  volumes: number[];
  // the price checker's name ("Overlord Light Novel"), for /api/manga/match
  series: string;
  // the name a shelf keeps it under
  shelfName: string;
  lightNovel: boolean;
  coverUrl: string | null;
};

export type ShelfMatch = {
  id: number;
  name: string;
  bookmark: number | null;
  byVolume?: boolean;
  readVolume?: number | null;
  status: boolean;
  planned?: boolean;
  volumesOwned: number | null;
  ownedList?: number[];
  orderedList?: number[];
} | null;

// what the New tab lists; see server/src/util/releaseStatus.ts
export type RangeMode = "next" | "within";
export type ReleaseRange = { mode: RangeMode; within: number };
export type ReleaseSettings = { volumes: ReleaseRange; chapters: ReleaseRange };

export type ShelfTab = "all" | "ongoing" | "finished" | "new";
export type Prefs = {
  background?: Background;
  // "system" follows the device
  theme?: Theme | "system";
  hideEbooks?: "yes" | "no";
  // what the shelf opens on
  shelfTab?: ShelfTab;
  // "" is last updated (SORT_OPTIONS in lib/shelf.ts)
  shelfSort?: ShelfSort;
  // how the shelf lists manga: big covers, or compact rows
  shelfView?: "covers" | "rows";
  // "off": never look up new volumes and chapters
  releaseChecks?: "on" | "off";
  releases?: ReleaseSettings;
  // how they keep their place (lib/reading.ts); "series" unless chosen
  trackBy?: "series" | "chapters" | "volumes" | "both";
  // where they buy: Canada gets Canadian store links beside the US prices
  country?: "us" | "ca";
  // what "Next for you" names when there are gaps: the volume after their
  // furthest ("after", unless chosen) or their first gap
  nextFor?: "after" | "gap";
  // To buy offers to add a series not on the shelf; "off": never asks
  offerAdd?: "on" | "off";
  // which alerts their devices get: new and coming volumes, and price
  // drops (never chosen means on). The server's pushRules.ts reads them
  alertReleases?: "on" | "off";
  alertPrices?: "on" | "off";
  // shelf-only mode: no prices, deals, store links or price alerts (for a
  // reader who doesn't shop in the US or Canada); and whether Kenji has asked
  shelfOnly?: "on" | "off";
  shelfOnlyAsked?: "yes";
  // told once that their weekly email is on (lib/weeklyAsk.ts)
  weeklyTold?: "yes";
  // their device's time zone, so alerts and the weekly email come in their
  // daytime (sent on sign-in: syncPrefs)
  timeZone?: string;
};
export type Background = "sfx" | "ink" | "pages" | "panels";
export type Theme = "light" | "dark";

// express-validator errors and our own errors share this shape
export type ApiError = { error: { msg: string; path?: string }[] };

// ---------- the price checker ----------

export type SeriesInfo = {
  // where the answer came from (server prices/sources/mangabaka.ts):
  // MangaBaka, or AniList when missing
  source?: "mangabaka";
  anilistId: number | null;
  name: string;
  score: number | null;
  popularityRank: number | null;
  genres: string[];
  // the one genre it shows (server util/shelf/pickGenre.ts). Missing from
  // an older server, or a row saved before it was picked
  genre?: string;
  description: string;
  coverUrl: string | null;
  siteUrl: string;
  status: string | null;
  volumes: number | null;
  altNames: string[];
  // the country it's from, as AniList has it ("JP", "KR", "CN", "TW");
  // missing when the server hasn't been told yet
  origin?: string | null;
};

export type SeriesHit = {
  name: string;
  slug: string;
  year?: number | null;
  score: number | null;
  volumes?: number | null;
  status?: string | null;
  coverUrl: string | null;
  thumbUrl?: string | null;
  // a light novel, named "… Light Novel" (see novelParts in lib/prices)
  lightNovel?: boolean;
};

export type CatalogBook = {
  isbn13: string;
  title: string;
  authors: string | null;
  publisher: string | null;
  year: number | null;
  volume: number | null;
  coverUrl: string;
};

// a volume on a series page; the server only lists numbered ones
// a book holding several volumes, as its publisher numbers it: Book 9 is
// vols 17 to 18
export type InBook = { book: number; from: number; to: number };

export type SeriesVolume = {
  isbn13: string;
  title: string;
  volume: number;
  coverUrl: string;
  knownPriceCents: number | null;
  // when that price was checked: up to 90 days ago, when nothing is newer
  // (server cardPrices.ts)
  knownCheckedAt?: string | null;
  // what it has usually sold for new, from every price recorded: for
  // estimates, when no store has it right now (lib/finishCost.ts)
  recordedCents?: number | null;
  // its cheapest used copy in stock now, when one is known, and its day
  usedCents?: number | null;
  usedCheckedAt?: string | null;
  // no store we check has had it new for a while (the server's
  // prices/hardToFind.ts), and when one last did (null: never seen new)
  hardToFindNew?: boolean;
  lastNewAt?: string | null;
  // readers' average rating of it (1 to 5), when any have rated it
  rating?: number | null;
  // sold inside a book with others: its ISBN is that book's
  inBook?: InBook;
  // the publisher's release date ("2027-03-30" or "2014-05"), when known
  published?: string;
};

export type Series = {
  name: string;
  slug: string;
  info: SeriesInfo | null;
  incomplete: boolean;
  volumes: SeriesVolume[];
  // box sets and omnibuses found while pricing its volumes, cheapest first,
  // and searches for more; missing from an older API
  boxSets?: BoxSet[];
  boxSetLinks?: StoreLink[];
  // "after the anime" has a page for this series
  hasAnimeAnswer?: boolean;
  // its last volume in English, when a trusted source marks it and the list
  // ends there too: "Complete in English, 17 volumes"
  completeInEnglish?: number | null;
  // its Anime News Network entry, once matched: linked as the source of its
  // release data (ANN's terms)
  annUrl?: string | null;
};

export type VolumeAbout = {
  published: string | null;
  pages: number | null;
  description: string | null;
  listCents: number | null;
};

export type BoxSet = {
  store: string;
  priceCents: number;
  // eBay's shipping beside its price: 0 free, null at checkout (lib/shipping.ts)
  shippingCents?: number | null;
  format: string;
  condition: string;
  url: string | null;
  affiliate: boolean;
};

export type Offer = {
  store: string;
  format: string;
  condition: string;
  priceCents: number;
  currency: string;
  inStock: boolean;
  url: string | null;
  affiliate: boolean;
  fetchedAt: string;
  // eBay's shipping beside its price: 0 free, null at checkout (lib/shipping.ts)
  shippingCents?: number | null;
  // a store readers know by name (Walmart, eBay, Books-A-Million), not some
  // Google Shopping seller. Missing from an older API and Canada's prices
  knownStore?: boolean;
};
// a box set or an omnibus holding the volume among others: listed and
// stamped, never counted as the volume's own price
export const isCollection = (offer: { format: string }) =>
  offer.format === "set" || offer.format === "omnibus";

// one kind of copy's history: every in-stock price we've stored for it.
// "marketplace" covers used copies too
export type KindHistory = {
  kind: "new" | "marketplace" | "ebook";
  listings: number;
  lowCents: number;
  lowAt: string;
  lowStore: string;
  highCents: number;
  highAt: string;
  highStore: string;
  medianCents: number;
};

// only sent when there's at least one stored price (history is null
// otherwise), so `since` and `lastSeen` are always filled in
export type PriceHistory = {
  checks: number;
  since: string;
  lastSeen: string;
  kinds: KindHistory[];
};

export type StoreLink = { store: string; url: string; affiliate: boolean };

export type VolumePrices = {
  // a live check would look again (prices old or missing, a volume we know):
  // the page shows these stored prices first, then asks for one
  refreshable?: boolean;
  // with no prices from the last 90 days and a check about to run: its last
  // ones from up to a year ago, shown faded while today's come in
  // (OlderPrices); missing from an older server
  olderOffers?: Offer[];
  // the one price its series card shows ("$8.99 new"): the cheapest new copy,
  // else the cheapest used one, as what a reader pays (eBay's shipping
  // counted); null when the card has none. Missing from an older server
  cardPrice?: {
    kind: "new" | "used";
    cents: number;
    store: string;
    checkedAt: string;
  } | null;
  // no store we check has had it new for a while: when one last did (null,
  // never seen new); null when it isn't hard to find (prices/hardToFind.ts)
  hardToFindNew?: { lastNewAt: string | null } | null;
  // what the page is called: the title, or "Series, Vol. N" when the title
  // has no number. The address stays on book.title
  heading?: string;
  series: { name: string; slug: string; info: SeriesInfo | null };
  volume: number | null;
  // a book holding several volumes, in place of a volume number
  inBook: InBook | null;
  // its release date ("2027-03-30") when it isn't out yet: no prices are
  // checked, the page offers preorder links
  preorder: string | null;
  // what's known of the book itself (a collector's list first, then Google
  // Books): its English release date once out, pages, the publisher's
  // description and its list price. Missing or null when nothing is
  about?: VolumeAbout | null;
  siblings: SeriesVolume[];
  // a book of an edition ("VIZBIG"): which, and the series' volumes it
  // holds when its line says. Its siblings are then that edition's books
  edition?: { label: string; volumes: number[] | null } | null;
  book: {
    isbn13: string;
    title: string;
    authors: string | null;
    publisher: string | null;
    coverUrl: string | null;
    year: number | null;
  };
  offers: Offer[];
  history: PriceHistory | null;
  checkedAt: string | null;
  liveSources: string[];
  storeLinks: StoreLink[];
};

export type PriceCard = {
  isbn13: string;
  title: string;
  volume: number | null;
  coverUrl: string | null;
  seriesCoverUrl: string | null;
  priceCents: number;
  avgCents: number;
  checkedAt: string;
};

// a deal on the /deals page: a card with its series (for the genre filter
// and "On my shelf") and that series' genres, as far as they're known
export type DealCard = PriceCard & {
  series: string;
  genres: string[];
  // the store with that price and its link: the card opens it. Missing from
  // an older server, null when no link is known
  store?: string | null;
  url?: string | null;
  affiliate?: boolean;
  // the eBay shipping counted in its price (0: free); null at other stores,
  // missing from an older server (lib/shipping.ts)
  shippingCents?: number | null;
};

// a card that opens a store's listing in place of the volume's page
export type CardStoreLink = { store: string; url: string; affiliate: boolean };

// a deal's store link, when the server knows it
export const storeLinkOf = (d: {
  store?: string | null;
  url?: string | null;
  affiliate?: boolean;
}): CardStoreLink | null =>
  d.url && d.store
    ? { store: d.store, url: d.url, affiliate: Boolean(d.affiliate) }
    : null;

export type Highlights = {
  trending: SeriesHit[];
  // the top of the deals page, each with its store and link
  deals: DealCard[];
  // the next deals down, to fill the places of ones a reader owns
  // (lib/dealsShown.ts); missing from an older server
  moreDeals?: DealCard[];
  recent: PriceCard[];
};

export type SeriesIndexEntry = {
  name: string;
  coverUrl: string | null;
  score: number | null;
  // the score is only the mean of a few raters (server prices/scores.ts)
  fewRaters?: true;
  popularityRank: number | null;
  genres: string[];
  // the one genre it shows (server util/shelf/pickGenre.ts); missing from
  // an older server
  genre?: string;
  status: string | null;
  volumes: number | null;
  knownVolumes: number;
};

// a book of the edition they collect that's out and not theirs yet
export type EditionBookToGet = {
  number: number;
  isbn13: string | null;
  title: string | null;
  // its name when it isn't a book of their edition: past its end, another
  // edition's ("VIZBIG 5") or a single volume ("Vol. 37")
  name?: string;
};
