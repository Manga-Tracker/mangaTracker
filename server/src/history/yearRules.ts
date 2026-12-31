// A reader's year in manga, added up from what the database keeps: the
// shelf's dated history (shelf_events), the books they said they bought and
// when, their reviews, and the shelf as it is now. Pure, so it can be tested
// on its own (yearOf.ts reads the rows).
//
// What counts:
//   volumes added    volumes ticked that year, and the ones a series came
//                    with when it was added by hand, less any taken off
//                    again (never an import: a library brought over
//                    wasn't bought that year)
//   chapters read,   what the place moved that year; going back to fix a
//   volumes read     slip takes it off again
//   series finished  marked finished that year, less any taken back

import {
  joinedOf,
  namesOf,
  tierOf,
  type EditionStack,
  type FullSet,
  type JoinedRun,
  type Milestone,
} from "./yearCollector.js";

export type YearEvent = {
  series: string;
  kind: string;
  amount: number;
  at: Date;
  volume?: number | null;
  // its shelf entry (null once deleted): ties a volume to its big book
  mangaId?: number | null;
};
export type YearBook = { paidCents: number | null; boughtOn: Date | null };
export type ShelfNow = {
  name: string;
  genre: string | null;
  owned: number;
  rating: number | null;
  // its cover, for the cards
  image: string | null;
  // a light novel series: thicker books, and "volumes read"
  lightNovel?: boolean;
};

// who the year says they are, with a line for it (titleOf)
export type CollectorTitle = {
  name: string;
  line: string;
  // the series the line names, for the cover art over it
  art: { name: string; image: string | null }[];
};

// what the collector's cards show (yearCollector.ts): worked out by the
// route from the shelf's history and the catalog
export type YearCollector = {
  haul: JoinedRun | null;
  busiestMonth: JoinedRun | null;
  milestone: Milestone | null;
  editions: EditionStack[];
  fullSets: FullSet[];
  // the series that joined the shelf that year, most volumes first
  joinedSeries: { name: string; volumes: number }[];
  // series added by hand that year (not imported), first first
  newSeries: string[];
  // the books that joined that year, a big book as one (null: count them
  // from the history, each volume as one)
  joined: number | null;
  // the first volume that joined, with its cover
  firstVolume: {
    series: string;
    volume: number | null;
    day: string;
    image: string | null;
    isbn13: string | null;
    // whether its shelf entry is a light novel's
    lightNovel?: boolean;
  } | null;
};

const NO_COLLECTOR: YearCollector = {
  haul: null,
  busiestMonth: null,
  milestone: null,
  editions: [],
  fullSets: [],
  joinedSeries: [],
  newSeries: [],
  joined: null,
  firstVolume: null,
};

export type YearInManga = {
  year: number;
  title: CollectorTitle;
  // the first day this year has history for: a year that began before the
  // history did says "since" it (null: nothing recorded that year)
  since: string | null;
  volumesAdded: number;
  seriesAdded: number;
  chaptersRead: number;
  volumesRead: number;
  seriesFinished: number;
  booksBought: number;
  spentCents: number;
  reviews: number;
  // the series read most that year, most first (chapters, then volumes)
  topSeries: {
    name: string;
    chapters: number;
    volumes: number;
    image: string | null;
  }[];
  // the month with the most going on, 1 to 12; null with nothing that year
  busiestMonth: number | null;
  // the day with the most chapters read, and what was read most that day
  biggestDay: { day: string; chapters: number; series: string } | null;
  // the most days in a row with any reading
  longestStreak: number;
  // the first volume ticked that year, and the last series finished
  firstVolume: { series: string; volume: number; day: string } | null;
  lastFinished: { series: string; day: string } | null;
  // the shelf as it is now: series with a volume owned
  shelf: {
    series: number;
    volumes: number;
    // of those, in light novels (thicker books, for how tall it stands)
    novelVolumes: number;
    topGenre: string | null;
    fiveStars: { name: string; image: string | null }[];
    // the biggest series on it, most volumes first, for the strip
    biggest: { name: string; image: string | null }[];
  };
  collector: YearCollector;
};

const MOST_TOP = 3;
const MOST_FIVE_STARS = 3;
const MOST_BIGGEST = 30;
const atLeast0 = (n: number) => Math.max(0, n);
const inYear = (date: Date, year: number) => date.getUTCFullYear() === year;

export function yearInManga(
  year: number,
  events: YearEvent[],
  books: YearBook[],
  reviewDates: Date[],
  shelf: ShelfNow[],
  // what the collector's cards show (the route works it out)
  collector: YearCollector = NO_COLLECTOR,
): YearInManga {
  const theYear = events.filter((e) => inYear(e.at, year));
  // A series since deleted is named nowhere: it's off their shelf, so it
  // isn't under Read most, in the title or on the cover. What was read of it
  // still counts in the totals (unless it's back on the shelf by its name:
  // then it's that series)
  const names = new Set(shelf.map((s) => s.name));
  const isGone = (e: YearEvent) => e.mangaId === null && !names.has(e.series);
  // still listed, with every volume taken off: not new to the shelf
  const emptied = new Set(
    shelf.filter((s) => s.owned === 0).map((s) => s.name),
  );
  const sum = (kind: string) =>
    theYear.filter((e) => e.kind === kind).reduce((n, e) => n + e.amount, 0);

  // read most: chapters and volumes moved, per series
  const read = new Map<string, { chapters: number; volumes: number }>();
  for (const e of theYear) {
    if (e.kind !== "chapters" && e.kind !== "volumes") continue;
    if (isGone(e)) continue;
    const had = read.get(e.series) ?? { chapters: 0, volumes: 0 };
    had[e.kind] += e.amount;
    read.set(e.series, had);
  }
  const coverOf = new Map(shelf.map((s) => [s.name, s.image]));
  const topSeries = [...read.entries()]
    .map(([name, r]) => ({
      name,
      chapters: atLeast0(r.chapters),
      volumes: atLeast0(r.volumes),
      image: coverOf.get(name) ?? null,
    }))
    .filter((s) => s.chapters + s.volumes > 0)
    .sort((a, b) => b.chapters - a.chapters || b.volumes - a.volumes)
    .slice(0, MOST_TOP);

  // the month with the most rows (an import is one busy day, not a month)
  const perMonth = new Array<number>(12).fill(0);
  for (const e of theYear)
    if (e.kind !== "imported") perMonth[e.at.getUTCMonth()]!++;
  const most = Math.max(...perMonth);

  const bought = books.filter((b) => b.boughtOn && inYear(b.boughtOn, year));
  // the shelf: only series with a volume owned (one only on a list isn't on it)
  const owned = shelf.filter((s) => s.owned > 0);
  const genres = new Map<string, number>();
  for (const s of owned)
    if (s.genre) genres.set(s.genre, (genres.get(s.genre) ?? 0) + 1);
  const topGenre =
    [...genres.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const first = theYear.reduce<Date | null>(
    (min, e) => (!min || e.at < min ? e.at : min),
    null,
  );

  // read per day: the biggest day, and the longest run of days
  const dayOf = (d: Date) => d.toISOString().slice(0, 10);
  const perDay = new Map<string, Map<string, number>>();
  const readDays = new Set<string>();
  for (const e of theYear) {
    if ((e.kind === "chapters" || e.kind === "volumes") && e.amount > 0)
      readDays.add(dayOf(e.at));
    if (e.kind !== "chapters" || isGone(e)) continue;
    const day = perDay.get(dayOf(e.at)) ?? new Map<string, number>();
    day.set(e.series, (day.get(e.series) ?? 0) + e.amount);
    perDay.set(dayOf(e.at), day);
  }
  let biggestDay: YearInManga["biggestDay"] = null;
  for (const [day, bySeries] of perDay) {
    const chapters = [...bySeries.values()].reduce((n, c) => n + c, 0);
    if (chapters > (biggestDay?.chapters ?? 0)) {
      const series = [...bySeries.entries()].sort((x, y) => y[1] - x[1])[0]![0];
      biggestDay = { day, chapters, series };
    }
  }
  const days = [...readDays].sort();
  let longestStreak = days.length ? 1 : 0;
  for (let i = 1, run = 1; i < days.length; i++) {
    const gap = (Date.parse(days[i]!) - Date.parse(days[i - 1]!)) / 86_400_000;
    run = gap === 1 ? run + 1 : 1;
    longestStreak = Math.max(longestStreak, run);
  }
  const inOrder = [...theYear].sort((x, y) => x.at.getTime() - y.at.getTime());
  const joined = joinedOf(theYear);
  // (one ticked and taken off again didn't join)
  const firstOwned = joinedOf(theYear.filter((e) => e.kind === "owned"))[0];
  const finished = inOrder.filter(
    (e) => e.kind === "finished" && e.amount > 0 && !isGone(e),
  );
  const last = finished.at(-1);

  const summary = {
    year,
    since: first ? first.toISOString().slice(0, 10) : null,
    // what joined the shelf (yearCollector.ts joinedOf): the same count the
    // haul and the busiest month are taken from
    volumesAdded: collector.joined ?? joined.reduce((n, j) => n + j.amount, 0),
    // with a volume owned: one only on a list isn't new to the shelf
    seriesAdded: theYear.filter(
      (e) => e.kind === "added" && e.amount > 0 && !emptied.has(e.series),
    ).length,
    chaptersRead: atLeast0(sum("chapters")),
    volumesRead: atLeast0(sum("volumes")),
    seriesFinished: atLeast0(sum("finished")),
    booksBought: bought.length,
    spentCents: bought.reduce((n, b) => n + (b.paidCents ?? 0), 0),
    reviews: reviewDates.filter((d) => inYear(d, year)).length,
    topSeries,
    busiestMonth: most > 0 ? perMonth.indexOf(most) + 1 : null,
    shelf: {
      series: owned.length,
      volumes: owned.reduce((n, s) => n + s.owned, 0),
      novelVolumes: owned
        .filter((s) => s.lightNovel)
        .reduce((n, s) => n + s.owned, 0),
      topGenre,
      fiveStars: owned
        .filter((s) => s.rating === 5)
        .map((s) => ({ name: s.name, image: s.image }))
        .slice(0, MOST_FIVE_STARS),
      biggest: [...owned]
        .sort((a, b) => b.owned - a.owned)
        .slice(0, MOST_BIGGEST)
        .map((s) => ({ name: s.name, image: s.image })),
    },
    collector,
    biggestDay,
    longestStreak,
    firstVolume: firstOwned
      ? {
          series: firstOwned.series,
          volume: firstOwned.volume ?? 0,
          day: dayOf(firstOwned.at),
        }
      : null,
    lastFinished: last ? { series: last.series, day: dayOf(last.at) } : null,
  };
  return { ...summary, title: titleOf(summary, shelf) };
}

// "Nov 21"
const dayName = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

// The title, the first that fits, in this order (the rarer and more
// particular first, so a big year doesn't always land on the same one);
// everyone has one. Each line names their own series, the ones its cover
// art shows. A small year is told about its taste, never its size
export function titleOf(
  y: Omit<YearInManga, "title">,
  shelf: ShelfNow[] = [],
): CollectorTitle {
  const c = y.collector;
  const imageOf = new Map(shelf.map((s) => [s.name, s.image]));
  const novels = new Set(shelf.filter((s) => s.lightNovel).map((s) => s.name));
  // their biggest series as the shelf is now: the art for a year that
  // names none of its own (The Curator, nothing read or added)
  const biggest = [...shelf]
    .filter((s) => s.owned > 0)
    .sort((a, b) => b.owned - a.owned)
    .map((s) => s.name);
  const titled = (name: string, line: string, series: string[]) => ({
    name,
    line,
    art: [...new Set(series.length ? series : biggest)]
      .slice(0, 3)
      .map((n) => ({ name: n, image: imageOf.get(n) ?? null })),
  });
  // the series of the year: read most, or else the most that joined
  const read = y.topSeries.map((t) => t.name);
  const joined = c.joinedSeries.map((j) => j.name);
  const theirs = (read.length ? read : joined).slice(0, 3);
  const say = (series: string[]) => namesOf(series.slice(0, 3));
  // the big books that earn an edition hunter's title: a box set is single
  // volumes in a box, so it never makes them a Deluxe or Omnibus hunter
  // (it's still drawn among the heavyweights)
  const bigBooks = c.editions.filter((e) => !e.box);
  const editionBooks = bigBooks.reduce((n, e) => n + e.books, 0);
  const joinedVolumes = c.joinedSeries.reduce((n, j) => n + j.volumes, 0);
  const novelVolumes = c.joinedSeries
    .filter((j) => novels.has(j.name))
    .reduce((n, j) => n + j.volumes, 0);
  const novelRead = y.topSeries.filter((t) => novels.has(t.name));
  // the genre most of what joined is in
  const genreOf = new Map(shelf.map((s) => [s.name, s.genre]));
  const byGenre = new Map<string, number>();
  for (const j of c.joinedSeries) {
    const genre = genreOf.get(j.name);
    if (genre) byGenre.set(genre, (byGenre.get(genre) ?? 0) + j.volumes);
  }
  const [genre, inGenre] = [...byGenre.entries()].sort(
    (a, b) => b[1] - a[1],
  )[0] ?? [null, 0];
  const top = y.topSeries[0];
  const topJoined = c.joinedSeries[0];

  if (editionBooks >= 3) {
    // collector's editions (Deluxe, Definitive...) at least half of them: a
    // deluxe hunter; mostly VIZBIGs, 3-in-1s and omnibuses: an omnibus one
    const isDeluxe = (e: (typeof c.editions)[number]) => tierOf(e.label) === 0;
    const deluxeBooks = bigBooks
      .filter(isDeluxe)
      .reduce((n, e) => n + e.books, 0);
    const deluxe = deluxeBooks * 2 >= editionBooks;
    // the books that earned the title lead, and the card wears their
    // covers: a VIZBIG's for the omnibus hunter, never the Definitive the
    // same series also came in
    const stacks = [
      ...bigBooks.filter((e) => isDeluxe(e) === deluxe),
      ...bigBooks.filter((e) => isDeluxe(e) !== deluxe),
    ];
    const series = [...new Set(stacks.map((e) => e.series))];
    const art = series.slice(0, 3).map((name) => {
      const stack = stacks.find((e) => e.series === name)!;
      const own = stack.covers.find(Boolean) ?? null;
      return { name, image: own ?? imageOf.get(name) ?? null };
    });
    if (deluxe)
      return {
        ...titled(
          "The Deluxe Hunter",
          `This year, ${say(series)} came home in the big books.`,
          series,
        ),
        art,
      };
    const inside = bigBooks.reduce((n, e) => n + e.inside, 0);
    const each = Math.round(inside / editionBooks);
    return {
      ...titled(
        "The Omnibus Hunter",
        `This year, ${say(series)} came home ${each === 1 ? "a volume" : `${each} volumes`} at a time.`,
        series,
      ),
      art,
    };
  }
  if (c.fullSets.length >= 2) {
    const series = c.fullSets.map((f) => f.series);
    return titled(
      "The Completionist",
      `This year, ${say(series)}: every volume, on your shelf.`,
      series,
    );
  }
  if (y.chaptersRead >= 300 || (y.biggestDay?.chapters ?? 0) >= 30)
    return titled(
      "The Binge Reader",
      // (what was read may all be off the shelf since: none to name)
      theirs.length
        ? `This year, ${say(theirs)} owe you some sleep.`
        : "You owe yourself some sleep.",
      theirs,
    );
  if (
    (joinedVolumes >= 5 && novelVolumes * 2 > joinedVolumes) ||
    (novelRead.length > 0 && novelRead.length * 2 > y.topSeries.length)
  ) {
    const series = [
      ...novelRead.map((t) => t.name),
      ...c.joinedSeries.filter((j) => novels.has(j.name)).map((j) => j.name),
    ];
    return titled(
      "The Page Turner",
      `This year, ${say([...new Set(series)])} had more words than pictures.`,
      series,
    );
  }
  if (c.haul && c.haul.count >= 10) {
    const series = [...new Set(c.haul.books.map((b) => b.series))];
    return titled(
      "The Haul Champion",
      `${dayName(String(c.haul.when))}: ${say(series)}, all at once.`,
      series,
    );
  }
  if (top && y.chaptersRead >= 50 && top.chapters * 2 >= y.chaptersRead)
    return titled(
      "The Loyalist",
      `One series had your heart this year: ${namesOf([top.name])}.`,
      [top.name],
    );
  if (
    topJoined &&
    joinedVolumes >= 10 &&
    topJoined.volumes * 2 >= joinedVolumes
  )
    return titled(
      "The Loyalist",
      `One series had your heart this year: ${namesOf([topJoined.name])}.`,
      [topJoined.name],
    );
  if (c.newSeries.length >= 8)
    return titled(
      "The Explorer",
      `${namesOf(c.newSeries)}, all new to your shelf this year.`,
      c.newSeries,
    );
  if (y.longestStreak >= 14 && top)
    return titled(
      "The Streak Keeper",
      `${namesOf([top.name])}, ${y.longestStreak} days in a row this year.`,
      [top.name],
    );
  if (genre && joinedVolumes >= 10 && inGenre * 10 >= joinedVolumes * 7) {
    const series = c.joinedSeries
      .filter((j) => genreOf.get(j.name) === genre)
      .map((j) => j.name);
    return titled(
      `The ${genre} Devotee`,
      `This year was all ${genre.toLowerCase()}: ${say(series)}.`,
      series,
    );
  }
  if (y.volumesAdded >= 30)
    return titled(
      "The Shelf Builder",
      `${say(theirs)} moved in this year.`,
      theirs,
    );
  if (y.volumesAdded > 0 && y.volumesAdded <= 5 && joined.length)
    return titled(
      "The Hand-Picker",
      `${say(joined)}. Every pick a keeper this year.`,
      joined,
    );
  return titled(
    "The Curator",
    theirs.length
      ? `${say(theirs)} made the cut this year.`
      : "Your shelf, your rules.",
    theirs,
  );
}
