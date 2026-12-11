// Where to buy a volume that's out in Japan: the stores an In Japan card
// lists (Home/JapanStoreRows.tsx, the app's JapanVolumeRows). With the volume's
// Japanese ISBN (the API's /prices/japan-volume, from the National Diet
// Library) each link opens that very book; without one (the newest volumes
// reach the catalogue a few months late) it searches the store for the
// Japanese name and number, "呪術廻戦 30", or the English name when the
// Japanese one isn't known. Pure: no state, no requests.

export type JapanVolume = {
  // the series' name on the shelf, and its Japanese one when known
  name: string;
  nativeName: string | null;
  volume: number;
  isbn13: string | null;
};

export type JapanStore = {
  store: string;
  url: string;
  // true: the link opens this volume; false: a search for it
  exact: boolean;
  // an affiliate link: a purchase through it pays Manga Tracker
  affiliate: boolean;
};

// an ISBN-13 starting 978 as the ISBN-10 Amazon files a book under
export function isbn10Of(isbn13: string): string | null {
  if (!/^978\d{10}$/.test(isbn13)) return null;
  const body = isbn13.slice(3, 12);
  const sum = [...body].reduce((n, d, i) => n + Number(d) * (10 - i), 0);
  const check = (11 - (sum % 11)) % 11;
  return body + (check === 10 ? "X" : String(check));
}

// what a store is searched for when there's no ISBN
const searchWords = (v: JapanVolume) => `${v.nativeName ?? v.name} ${v.volume}`;

// CDJapan's own advice: its products page opens a book by its ISBN. Every
// CDJapan link is made here, through Manga Tracker's affiliate link
// (CDJapan's Affiliate Menu): the page to open goes after it, encoded
const CDJAPAN_AFFILIATE =
  "https://www.cdjapan.co.jp/aff/click.cgi/e86NDzbdSLQ/8066/A143585/";
const cdJapanLink = (q: string) =>
  CDJAPAN_AFFILIATE + encodeURIComponent(`products?q=${encodeURIComponent(q)}`);

export function japanStores(v: JapanVolume): JapanStore[] {
  const isbn = v.isbn13;
  const isbn10 = isbn ? isbn10Of(isbn) : null;
  const words = encodeURIComponent(searchWords(v));
  return [
    {
      store: "CDJapan",
      url: cdJapanLink(isbn ?? searchWords(v)),
      exact: Boolean(isbn),
      affiliate: true,
    },
    {
      store: "Amazon Japan",
      url: isbn10
        ? `https://www.amazon.co.jp/dp/${isbn10}`
        : `https://www.amazon.co.jp/s?k=${words}&i=stripbooks`,
      exact: Boolean(isbn10),
      affiliate: false,
    },
    {
      store: "Rakuten Books",
      url: `https://books.rakuten.co.jp/search?sitem=${isbn ?? words}&g=001`,
      exact: Boolean(isbn),
      affiliate: false,
    },
  ];
}
