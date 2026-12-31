import { useEffect, useState } from "react";
import { getJson } from "./api";
import { isDemo } from "./demo";
// A reader's year in manga, as the server adds it up
// (server/src/history/yearRules.ts YearInManga)
export type YearInManga = {
  year: number;
  // who the year says they are (server yearRules.ts titleOf), and the
  // series its line names, for the cover art over it
  title: {
    name: string;
    line: string;
    art?: { name: string; image: string | null }[];
  };
  biggestDay: { day: string; chapters: number; series: string } | null;
  longestStreak: number;
  firstVolume: { series: string; volume: number; day: string } | null;
  lastFinished: { series: string; day: string } | null;
  since: string | null;
  volumesAdded: number;
  seriesAdded: number;
  chaptersRead: number;
  volumesRead: number;
  seriesFinished: number;
  booksBought: number;
  spentCents: number;
  reviews: number;
  topSeries: {
    name: string;
    chapters: number;
    volumes: number;
    image: string | null;
  }[];
  busiestMonth: number | null;
  // the shelf now: series with a volume owned
  shelf: {
    series: number;
    volumes: number;
    // of those, light novels (thicker books)
    novelVolumes?: number;
    topGenre: string | null;
    fiveStars: { name: string; image: string | null }[];
    // its biggest series, most volumes first, for the strip
    biggest?: { name: string; image: string | null }[];
  };
  // the collector's cards (server history/yearCollector.ts)
  collector?: YearCollector;
};

// a volume (its number known) or a series added with some at once
export type JoinedBook = {
  series: string;
  volume: number | null;
  // a big book: its edition and number ("Deluxe", 1), for its tab
  edition?: { label: string; number: number | null };
  // a book the series is only sold as: the volumes it holds ("Vols. 1–2")
  holds?: { from: number; to: number };
  amount: number;
  image: string | null;
  isbn13: string | null;
};

export type YearCollector = {
  // the day ("2026-11-21") or month (1 to 12) the most volumes joined
  haul: { when: string; count: number; books: JoinedBook[] } | null;
  busiestMonth: { when: number; count: number; books: JoinedBook[] } | null;
  milestone: {
    number: number;
    series: string;
    volume: number | null;
    day: string;
    image: string | null;
    isbn13: string | null;
  } | null;
  // big books that joined, one line's books as a stack, biggest first
  editions: {
    series: string;
    label: string;
    from: number | null;
    to: number | null;
    books: number;
    firstVolume: number | null;
    lastVolume: number | null;
    inside: number;
    isbn13: string | null;
    // box sets, drawn as boxes (missing from a server before them)
    box?: boolean;
    image?: string | null;
    // every book's own cover, in order (the stack behind the front book)
    covers?: (string | null)[];
  }[];
  // series they own every volume of: ended, or still coming out
  fullSets: {
    series: string;
    image: string | null;
    volumes: number;
    ongoing: boolean;
  }[];
  joinedSeries: { name: string; volumes: number }[];
  newSeries: string[];
  firstVolume: {
    series: string;
    volume: number | null;
    day: string;
    image: string | null;
    isbn13: string | null;
    // the book itself a light novel (missing from a server before it)
    lightNovel?: boolean;
  } | null;
};

// "1,204"
export const counted = (n: number) => n.toLocaleString("en-US");
// "1 volume", "12 volumes"
export const many = (n: number, one: string, more = `${one}s`) =>
  `${counted(n)} ${n === 1 ? one : more}`;

export const monthName = (month: number) =>
  new Date(Date.UTC(2026, month - 1, 1)).toLocaleString("en-US", {
    month: "long",
    timeZone: "UTC",
  });

// it began after January: the recap says since when ("Since Nov 19")
export function sinceText(year: YearInManga) {
  if (!year.since || year.since.endsWith("-01-01")) return null;
  const day = new Date(`${year.since}T12:00:00Z`);
  if (day.getUTCMonth() === 0) return null;
  return `Since ${day.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`;
}

// nothing to show yet: no history, nothing bought
export const emptyYear = (y: YearInManga) =>
  !y.volumesAdded &&
  !y.chaptersRead &&
  !y.volumesRead &&
  !y.seriesFinished &&
  !y.booksBought;

// Year in manga is a season: from Nov 25 to Feb 15, by the reader's own
// date. Until Dec 31 it's this year's; from Jan 1 to Feb 15 the year that
// just ended (in January 2027 they see their 2026). null: out of season, the
// menu row is gone and /year says when it's back
export function yearSeason(now = new Date()): number | null {
  const month = now.getMonth(); // 0 is January
  const day = now.getDate();
  const year = now.getFullYear();
  if ((month === 10 && day >= 25) || month === 11) return year;
  if (month === 0 || (month === 1 && day <= 15)) return year - 1;
  return null;
}

// whether this season's year has anything to show, asked once a visit (the
// menu shows "Your year in manga" only then). Never out of season, nor on
// the tour's practice shelf
let asked: Promise<boolean> | null = null;
export function useHasYear(signedIn: boolean) {
  const [has, setHas] = useState(false);
  useEffect(() => {
    const season = yearSeason();
    if (!signedIn || isDemo() || season === null) return;
    asked ??= getJson<YearInManga>(`/api/history/year?year=${season}`)
      .then((y) => !emptyYear(y))
      .catch(() => {
        asked = null;
        return false;
      });
    let live = true;
    void asked.then((yes) => live && setHas(yes));
    return () => {
      live = false;
    };
  }, [signedIn]);
  return has;
}

// "Mar 3"
export const dayText = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

// How tall the shelf stands, its books stacked: a manga about 1.7 cm thick,
// a light novel about 2.2 cm. Said with something everyone can picture,
// growing with the shelf; null for one under 100 volumes
const MANGA_M = 0.017;
const NOVEL_M = 0.022;
export function shelfHeight(volumes: number, novelVolumes = 0) {
  if (volumes < 100) return null;
  const metres = Math.round(
    (volumes - novelVolumes) * MANGA_M + novelVolumes * NOVEL_M,
  );
  return { metres, picture: stackedUp(metres) };
}
export function stackedUp(metres: number) {
  if (metres < 4) return "Taller than a door";
  if (metres < 6) return "Taller than a giraffe";
  if (metres < 9) return "As tall as a 2-story house";
  return `As tall as a ${Math.floor(metres / 3)}-story building`;
}

// "a new one every 1.7 days": only for a big year, where it brags
export function paceText(volumes: number, year: number, now = new Date()) {
  if (volumes < 50) return null;
  const start = Date.UTC(year, 0, 1);
  const end = Math.min(now.getTime(), Date.UTC(year + 1, 0, 1));
  const days = (end - start) / 86_400_000;
  const every = days / volumes;
  return every >= 1
    ? `a new one every ${every.toFixed(1).replace(/\.0$/, "")} days`
    : `about ${Math.round(volumes / days)} a day`;
}

// "about 3 a day": chapters read, only when it's at least one a day
export function readPace(chapters: number, year: number, now = new Date()) {
  const start = Date.UTC(year, 0, 1);
  const end = Math.min(now.getTime(), Date.UTC(year + 1, 0, 1));
  const perDay = chapters / Math.max(1, (end - start) / 86_400_000);
  return perDay >= 1 ? `about ${Math.round(perDay)} a day` : null;
}

// A series' name for a card: the subtitle off ("Kaguya-sama: Love is War"
// is "Kaguya-sama"), as the server's lines say it (yearCollector.ts)
export const shortSeries = (name: string) => name.split(":")[0]!.trim() || name;

// "Berserk Deluxe 1–4", "Vagabond VIZBIG 3"
export function stackName(e: YearCollector["editions"][number]) {
  const numbers =
    e.from === null
      ? ""
      : e.to !== null && e.to !== e.from
        ? ` ${e.from}–${e.to}`
        : ` ${e.from}`;
  return `${shortSeries(e.series)} ${e.label}${numbers}`;
}

// The display case's pages: one a series, its editions side by side on one
// ledge (Vagabond Definitive and VIZBIG together), in the order the server
// sends them (collector's editions first)
export function showcasePages(stacks: YearCollector["editions"]) {
  const pages: YearCollector["editions"][] = [];
  for (const stack of stacks) {
    const page = pages.find((p) => p[0]!.series === stack.series);
    if (page) page.push(stack);
    else pages.push([stack]);
  }
  return pages;
}

// a page's caption: "Vagabond Definitive 1–4 + VIZBIG 5–9"
export const pageName = (page: YearCollector["editions"]) =>
  [
    stackName(page[0]!),
    ...page
      .slice(1)
      .map((s) => stackName(s).replace(`${shortSeries(s.series)} `, "")),
  ].join(" + ");

// "vols. 1–27 in 8 books"
export function pageInside(page: YearCollector["editions"]) {
  if (page.length === 1) return stackInside(page[0]!);
  const firsts = page.flatMap((s) =>
    s.firstVolume === null ? [] : [s.firstVolume],
  );
  const lasts = page.flatMap((s) =>
    s.lastVolume === null ? [] : [s.lastVolume],
  );
  const books = page.reduce((n, s) => n + s.books, 0);
  const range = firsts.length
    ? `vols. ${Math.min(...firsts)}–${Math.max(...lasts)}`
    : `${page.reduce((n, s) => n + s.inside, 0)} volumes`;
  return `${range} in ${books} books`;
}

// "vols. 1–12 in 4 books"
export function stackInside(e: YearCollector["editions"][number]) {
  const range =
    e.firstVolume === null
      ? `${e.inside} volumes`
      : e.lastVolume !== e.firstVolume
        ? `vols. ${e.firstVolume}–${e.lastVolume}`
        : `vol. ${e.firstVolume}`;
  // a box set is a box, not a book
  if (e.box)
    return `${range} in ${e.books === 1 ? "one box" : `${e.books} boxes`}`;
  return `${range} in ${e.books === 1 ? "one book" : `${e.books} books`}`;
}

// The heavyweights card's count: its big books, and its box sets said as
// box sets ("10 big books and 1 box set, 71 volumes inside"); one rule for
// the web's card and the app's
export function heavyweightsCount(editions: YearCollector["editions"]) {
  const books = editions.filter((e) => !e.box).reduce((n, e) => n + e.books, 0);
  const boxes = editions.filter((e) => e.box).reduce((n, e) => n + e.books, 0);
  const inside = editions.reduce((n, e) => n + e.inside, 0);
  const bookWord = books === 1 ? "big book" : "big books";
  const boxWord = boxes === 1 ? "box set" : "box sets";
  const what = !boxes
    ? bookWord
    : !books
      ? boxWord
      : `${bookWord} and ${boxes} ${boxWord}`;
  return { value: books || boxes, what, inside };
}

// What Kenji says on a card, by how big the number is
export const kenjiSays = {
  volumes: (n: number) =>
    n >= 40
      ? "Where do you even keep them all?!"
      : n >= 10
        ? "That's a proper haul."
        : "Good picks, all of them.",
  chapters: (n: number) =>
    n >= 300
      ? "Sleep is optional, I see."
      : n >= 100
        ? "You really kept turning pages."
        : "Savoring every page.",
  finished: (n: number) =>
    n >= 3 ? "Finishing things? Show-off." : "The last page always stings.",
  spent: () => "Worth every yen.",
  month: () => "Something good came out that month.",
  shelf: () => "Look at it. Just look at it.",
};
