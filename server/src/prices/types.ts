// Shapes shared across the price checker.

// "set": a box set or run of volumes holding this one (eBay); "omnibus": one
// book holding several, this one among them. Both shown and labelled, never
// counted as this volume's price
export type Format = "print" | "ebook" | "set" | "omnibus";
export const isCollection = (offer: { format: string }) =>
  offer.format === "set" || offer.format === "omnibus";
// "marketplace" = a resale site (eBay sellers, Mercari, ...), mostly used
type Condition = "new" | "used" | "marketplace";

// one store's price for one volume, as a provider reports it
export type Offer = {
  store: string;
  format: Format | string;
  condition: Condition | string;
  priceCents: number;
  currency: string;
  inStock: boolean;
  url: string | null;
  // eBay's shipping on top of the price (prices/shipping.ts): 0 when free,
  // null or absent when unknown or another store
  shippingCents?: number | null;
};

// what providers get to know about the volume being priced
// held: the volumes its book holds, for one holding several under its own
// number (stores/match.ts Held)
type BookRef = {
  isbn13: string;
  title: string;
  held?: { from: number; to: number; book?: number; byRun?: boolean } | null;
  // a short manga sold whole in this one book, under its bare name
  // (stores/match.ts Whole)
  whole?: { authors: string | null } | null;
};

// a price source. Each switches itself on when its keys are in .env
export interface Provider {
  id: string;
  // the store name shown when this provider is live
  store: string;
  enabled(): boolean;
  fetchOffers(
    isbn13: string,
    signal: AbortSignal,
    book: BookRef,
    // told of another book's copies the same answer gave, with that book's
    // own ISBN: Amazon lists a paperback and a hardcover together, and each
    // is a book of its own (volumeService.ts saveOthers)
    noteOther?: (isbn13: string, offers: Offer[]) => void,
  ): Promise<Offer[]>;
}

// a volume as found in the catalog (Open Library)
export type CatalogBook = {
  isbn13: string;
  title: string;
  authors: string | null;
  publisher: string | null;
  year: number | null;
  volume: number | null;
  coverUrl: string;
  // how long the book is, when the catalog says: a light novel runs about 230
  // to 400 pages, a manga volume about 130 to 200 (see service.ts)
  pages?: number | null;
  // the record says it's a comic ("(comic)", "(manga)"): never a novel
  comic?: boolean;
  // the catalog files this ISBN as the digital edition (an eBook): the
  // printed book of the same volume is always listed in its place
  ebook?: true;
  // this volume comes inside a book holding several ("Vinland Saga, Book 9"
  // is vols 17 and 18): every volume it holds is listed with the book's ISBN
  inBook?: { book: number; from: number; to: number };
  // read from a title with no volume number of its own ("… Vols. 15-16", or
  // a short manga's one book): listed only when the series has no numbered
  // volume from anywhere (bookTitles.ts)
  standIn?: true;
  // such a book that is a whole short manga, sold under its bare name
  // ("Solanin"): no store names it by its volumes
  whole?: true;
  // the publisher's release date ("2027-03-30", or just "2014-05"), when the
  // catalog says: a later one is a preorder
  published?: string;
};

// a series as MangaBaka or AniList describes it, cached in series_info.info
// Whether a series has an anime, and where it's up to, as AniList lists it:
//   none      no anime
//   upcoming  announced, not started
//   airing    episodes still coming out
//   ended     every anime of it has finished
// `episodes` is how many the one airing is planned to run, when AniList says
// `banner` is the newest show's wide picture, for the After the anime page:
// AniList's, or Kitsu's when AniList has none. Null when neither has one;
// missing when it was saved before banners were looked for (asked again
// soon: anilist.ts lacksBanner)
export type AnimeState = {
  state: "none" | "upcoming" | "airing" | "ended";
  episodes: number | null;
  banner?: string | null;
  // which way of picking chose it (anilist.ts BANNER_RULE)
  bannerRule?: number;
  // AniList's own banner, kept beside Kitsu's picture so the switch can go
  // back to it at once (prices/animeBanners.ts)
  aniListBanner?: string | null;
  // its shows on AniList, best-known first (anilist.ts bannerShowIds): the
  // ones Kitsu is asked about for its picture, after the answer is saved
  showIds?: number[];
};

export type SeriesInfo = {
  // where the answer came from: MangaBaka (sources/mangabaka.ts), or AniList
  // when missing
  source?: "mangabaka";
  mangabakaId?: number;
  // its AniList id: MangaBaka knows it for most series, not all
  anilistId: number | null;
  // its MangaUpdates address code ("su6blie"), from MangaBaka
  mangaUpdatesId?: string | null;
  name: string;
  score: number | null;
  popularityRank: number | null;
  genres: string[];
  // the one genre it shows (util/shelf/pickGenre.ts). Missing from rows
  // saved before it was picked here
  genre?: string;
  description: string;
  coverUrl: string | null;
  siteUrl: string;
  status: string | null;
  volumes: number | null;
  altNames: string[];
  // its name in its own script ("ヴィンランド・サガ"): Open Library files some
  // US editions under it. Missing from rows saved before it was asked for
  nativeName?: string | null;
  // the country it's from, as AniList has it ("JP", "KR", "CN", "TW").
  // Missing from rows saved before it was asked for
  origin?: string | null;
  // who wrote and drew it, in English letters ("Eiichiro Oda"), for volumes
  // whose catalog record only names them in Japanese. Missing from older rows
  authors?: string[];
  // its anime, for a page with no answer to say why (afterAnime/). Missing
  // from rows saved before it was asked for
  anime?: AnimeState;
  // never saved: set as it's read, when the score shown is only the plain
  // mean of a few raters (scores.ts)
  fewRaters?: true;
};

// a series in search results and the trending row
export type SeriesHit = {
  name: string;
  slug: string;
  year?: number | null;
  score: number | null;
  volumes?: number | null;
  status?: string | null;
  coverUrl: string | null;
  thumbUrl?: string | null;
  // named "… Light Novel" (prices/lightNovel.ts)
  lightNovel?: boolean;
};
