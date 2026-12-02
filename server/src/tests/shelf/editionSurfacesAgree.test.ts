// Four places say what's new for someone collecting an edition, and they
// must never contradict each other:
//   New        the release check (util/releases/releaseStatus.ts) read in
//              their edition (client lib/editionNews.ts editionReleases)
//   Hide       on New (client pages/Home/shelfViews.ts hideOf)
//   the email  and phone alerts (digest/digestRules.ts releaseNews)
//   the bar    on the series page, and its x (client pages/Details/
//              releaseNews.ts)
// Each decides on its own whether a book is hidden or seen, and three
// reviews in a row found them disagreeing about it. So rather than one case
// at a time, this runs every one of them, the real code, over a few hundred
// reader states, and checks the rules hold in all of them:
//   1. what the email or the bar announces, New never shows as hidden
//   2. after Hide on New: New has no card, and the email and the bar don't
//      announce what the card said
//   3. after the bar's x: the bar, the email and New all leave it out
//   4. a hide silences the same books on all of them
//   5. Hide on an edition's book hides that book and nothing else
//
// The shelf: Vagabond as it's sold. Definitive 1-4 hold vols. 1-12 (a fifth,
// vols. 13-15, in some states), VIZBIG 1-12 hold vols. 1-36, vol. 37 only on
// its own.
import { jest } from "@jest/globals";
import { editionPlaceOf } from "../../util/shelf/editionPlace.js";
import { getReleaseStatus } from "../../util/releases/releaseStatus.js";
import { releaseNews as digestNews } from "../../digest/digestRules.js";
import {
  editionNews,
  editionReleases,
} from "../../../../client/src/lib/editionNews.js";
import { withGapFirst } from "../../../../client/src/lib/releaseMath.js";
import {
  hideOf,
  isHiddenAs,
} from "../../../../client/src/pages/Home/shelfViews.js";
import type { ReleaseStatus } from "../../../../client/src/lib/types.js";

// the page's price helpers read the browser build's settings: stand-ins
jest.unstable_mockModule("../../../../client/src/lib/prices.js", () => ({
  formatCents: (cents: number) => `$${(cents / 100).toFixed(2)}`,
  volumePath: (isbn13: string) => `/prices/${isbn13}`,
}));
const { releaseNews: pageNews } =
  await import("../../../../client/src/pages/Details/releaseNews.js");

const DAY = 24 * 60 * 60 * 1000;
const day = (offset: number) => {
  const d = new Date(Date.now() + offset * DAY);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
const TODAY = day(0);
const three = (n: number) => [n * 3 - 2, n * 3 - 1, n * 3];
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const without = (vols: number[], gone: number[]) =>
  vols.filter((v) => !gone.includes(v));

const lineOf = (
  key: string,
  kind: string,
  label: string,
  count: number,
  dayOf: (n: number) => string,
) => ({
  key,
  kind,
  label,
  books: Array.from({ length: count }, (_, i) => ({
    number: i + 1,
    volumes: three(i + 1),
    isbn13: `97800${key.length}${String(i + 1).padStart(6, "0")}`,
    title: null,
    listed: true,
    published: dayOf(i + 1),
  })),
});
const old = () => day(-900);

type State = {
  label: string;
  mine: ReturnType<typeof lineOf>;
  vizbig: ReturnType<typeof lineOf>;
  // vol. 37's day, or none listed
  vol37: string | null;
  owned: number[];
  readVolume: number | null;
  seenVolume: number | null;
  hiddenVolumes?: number[];
  // an edition's books hidden one at a time ("vizbig:5")
  hiddenBooks?: string[];
  nextFor: "after" | "gap";
  // they track the series by chapter: a "read up to" volume saved from
  // before is kept, and never counts as where they are
  byChapter?: boolean;
  // a coming book's notice closed on the bar (this device only)
  closedNotice?: number;
};

// "2027-03" or a day: still to come, as every release date is read
const notOut = (published: string | null) => {
  if (!published) return false;
  const [y, m, d] = published.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d || 1)) > new Date();
};

// every surface, for one state
function surfaces(s: State) {
  const owned = [...s.owned].sort((a, b) => a - b);
  const volumes = [...upTo(36), ...(s.vol37 ? [37] : [])].map((volume) => ({
    volume,
    isbn13: `97811${String(volume).padStart(8, "0")}`,
    title: `Vagabond, Vol. ${volume}`,
    published: volume === 37 ? s.vol37! : old(),
  }));
  // how far they've read by the volume, as every surface is given it
  // (util/releases/releaseStatus.ts placeFor, digest/digestData.ts,
  // controllers/manga/shelf.ts readByVolume, the page's tracksVolumes)
  const readByVolume = s.byChapter ? null : s.readVolume;
  const place = editionPlaceOf(s.mine, readByVolume, owned, TODAY, {
    others: [s.vizbig],
  });
  const runFromOne = owned.every((v, i) => v === i + 1);
  const manga = {
    id: 1,
    name: "Vagabond",
    byVolume: !s.byChapter,
    bookmark: null,
    readVolume: s.readVolume,
    seenVolume: s.seenVolume,
    hiddenVolumes: s.hiddenVolumes ?? [],
    hiddenBooks: s.hiddenBooks ?? [],
    volumesOwned: owned.length ? Math.max(...owned) : null,
    ownedList: runFromOne ? [] : owned,
    editionPlace: place,
  };
  const status = getReleaseStatus(
    { ...manga, readVolume: readByVolume } as never,
    {
      dates: null,
      englishVolumes: volumes.filter((v) => !notOut(v.published)),
    },
  );
  // New: the answer read in their edition, as the shelf has it
  const found = editionReleases(
    [manga as never],
    { 1: status as unknown as ReleaseStatus },
    s.nextFor,
  )[1]!;
  const shown = withGapFirst(found, s.nextFor);
  const card = editionNews(manga as never, shown);
  const mail = digestNews(
    [
      {
        mangaId: 1,
        name: "Vagabond",
        readVolume: readByVolume,
        owned,
        volumes: volumes.map((v) => ({ ...v, coverUrl: null })),
        line: s.mine as never,
        others: [s.vizbig] as never,
        recorded: [],
        seenVolume: s.seenVolume,
        hiddenVolumes: s.hiddenVolumes ?? [],
        hiddenBooks: s.hiddenBooks ?? [],
      },
    ],
    TODAY,
  );
  const bar = pageNews({
    manga: manga as never,
    releaseStatus: status as never,
    releaseData: null,
    buyOptions: {
      volumes: volumes.map((v) => ({ ...v, knownPriceCents: null })),
      gaps: [],
      latest: null,
      next: null,
    } as never,
    collectsEdition: true,
    edition: { line: s.mine as never, owned, place },
    checksOn: true,
    planned: false,
    tracksChapters: Boolean(s.byChapter),
    tracksVolumes: !s.byChapter,
    highestOwned: owned.length ? Math.max(...owned) : 0,
    upcomingClosed: (kind, number) =>
      kind === "volume" && number === s.closedNotice,
  }).release;
  return {
    found,
    // New's card: shown, and what it names
    newShows: found.hasNewVolume,
    newHides: isHiddenAs(found, "volumes"),
    newNames: card?.text.replace(/ next$/, "") ?? null,
    hide: hideOf(manga as never, found, "volumes"),
    mailed: mail.out.map((i) => i.book),
    barNames:
      bar?.headline.replace(/ is out!$/, "").replace(/ comes out .*$/, "") ??
      null,
    barSaves: bar?.seen.number ?? null,
    // an edition's book: its x hides that book (seen.book)
    barBook: bar?.seen.book ?? null,
    // a single volume past the edition: its x hides it on its own
    barAlone: bar?.seen.alone ?? false,
    // a coming book's notice: its x only closes the notice
    barIsComing: bar?.seen.upcoming ?? false,
  };
}

// ---------- the states ----------
const DEF4 = lineOf("definitive", "deluxe", "Definitive", 4, old);
// a fifth Definitive (vols. 13-15): just out, or still to come
const DEF5 = (fifth: string) =>
  lineOf("definitive", "deluxe", "Definitive", 5, (n) =>
    n === 5 ? fifth : old(),
  );
const VIZBIG = (twelfth: string) =>
  lineOf("vizbig", "omnibus", "VIZBIG", 12, (n) =>
    n === 12 ? twelfth : old(),
  );
const monthToCome = new Date(Date.now() + 60 * DAY).toISOString().slice(0, 7);

const states: State[] = [];
for (const [mineLabel, mine] of [
  ["Def 1-4", DEF4],
  ["Def 5 just out", DEF5(day(-4))],
  ["Def 5 to come", DEF5(day(30))],
] as const)
  for (const [vizLabel, vizbig] of [
    ["VIZBIG 12 just out", VIZBIG(day(-4))],
    ["VIZBIG 12 long out", VIZBIG(old())],
  ] as const)
    for (const vol37 of [day(-3), day(30), monthToCome, old(), null])
      for (const owned of [
        upTo(3),
        upTo(6),
        upTo(12),
        upTo(15),
        upTo(33),
        upTo(36),
        upTo(37),
        without(upTo(12), three(2)),
        without(upTo(36), three(2)),
        without(upTo(36), three(6)),
        [...upTo(12), 13],
      ])
        for (const readVolume of [null, 6, 15])
          for (const seenVolume of [null, 6, 13, 33, 36])
            for (const nextFor of ["after", "gap"] as const)
              states.push({
                label: `${mineLabel}, ${vizLabel}, vol. 37 ${vol37 ?? "none"}, owns ${owned.length}, read ${readVolume}, seen ${seenVolume}, ${nextFor}`,
                mine,
                vizbig,
                vol37,
                owned,
                readVolume,
                seenVolume,
                nextFor,
              });

// the state after a Hide that saved this
const hidden = (
  s: State,
  change: {
    number: number | null;
    hiddenVolumes?: number[];
    hiddenBooks?: string[];
  },
): State => ({
  ...s,
  seenVolume: change.number,
  hiddenVolumes: change.hiddenVolumes ?? s.hiddenVolumes,
  hiddenBooks: change.hiddenBooks ?? s.hiddenBooks,
});

// the state after the bar's x on what's out: a book hidden as that book, a
// single volume past the edition on its own, anything else seen up to it
// (Details.tsx hideRelease)
const closedOnBar = (
  s: State,
  at: { barSaves: number | null; barBook: string | null; barAlone: boolean },
): State => {
  if (at.barBook)
    return {
      ...s,
      hiddenBooks: [...new Set([...(s.hiddenBooks ?? []), at.barBook])],
    };
  if (at.barAlone && at.barSaves != null)
    return {
      ...s,
      hiddenVolumes: [...new Set([...(s.hiddenVolumes ?? []), at.barSaves])],
    };
  return { ...s, seenVolume: at.barSaves };
};

// the volumes a card's name stands for: "Definitive 2", "VIZBIG 5" (three
// each, on this shelf), "Vol. 37"
const volumesNamed = (name: string) => {
  const single = name.match(/^Vol\. (\d+)$/);
  if (single) return [Number(single[1])];
  const book = name.match(/ (\d+)$/);
  return book ? three(Number(book[1])) : [];
};

// things already hidden one at a time: a book, another edition's book, a
// single volume whose number a book holds
for (const s of [...states])
  if (s.seenVolume == null && s.readVolume == null)
    for (const [hiddenBooks, hiddenVolumes, what] of [
      [["definitive:3"], [], "Def 3 hidden"],
      [["vizbig:5"], [], "VIZBIG 5 hidden"],
      [[], [15], "vol. 15 hidden"],
    ] as const)
      states.push({
        ...s,
        hiddenBooks: [...hiddenBooks],
        hiddenVolumes: [...hiddenVolumes],
        label: `${s.label}, ${what}`,
      });

// chapter readers with an old "read up to vol. 15" still saved
for (const s of [...states])
  if (s.readVolume === 15)
    states.push({ ...s, byChapter: true, label: `${s.label}, by chapter` });

// ---------- the rules ----------
test(`what the email or the bar announces, New never hides (${states.length} states)`, () => {
  const broken: string[] = [];
  for (const s of states) {
    const at = surfaces(s);
    const announced = [...at.mailed, ...(at.barNames ? [at.barNames] : [])];
    for (const name of announced)
      if (at.newHides && at.newNames === name)
        broken.push(`${s.label}: "${name}" announced, hidden on New`);
  }
  expect(broken).toEqual([]);
});

test("after Hide on New: no card, and nothing announces what it said", () => {
  const broken: string[] = [];
  for (const s of states) {
    const before = surfaces(s);
    if (!before.newShows || !before.hide) continue;
    const after = surfaces(hidden(s, before.hide));
    const named = before.newNames;
    if (after.newShows)
      broken.push(`${s.label}: New still shows "${after.newNames}"`);
    if (named && after.mailed.includes(named))
      broken.push(`${s.label}: "${named}" still mailed`);
    if (named && after.barNames === named)
      broken.push(`${s.label}: "${named}" still on the bar`);
  }
  expect(broken).toEqual([]);
});

test("after the bar's x on a book out: the bar, the email and New leave it out", () => {
  const broken: string[] = [];
  for (const s of states) {
    const before = surfaces(s);
    if (!before.barNames || before.barSaves == null || before.barIsComing)
      continue;
    const after = surfaces(closedOnBar(s, before));
    const named = before.barNames;
    if (after.barNames === named)
      broken.push(`${s.label}: "${named}" still on the bar`);
    if (after.mailed.includes(named))
      broken.push(`${s.label}: "${named}" still mailed`);
    if (after.newShows && after.newNames === named)
      broken.push(`${s.label}: New still shows "${named}"`);
  }
  expect(broken).toEqual([]);
});

test("the bar's x on a coming book closes that notice, and only that", () => {
  // it's news again the day it's out, on the bar and everywhere else: the
  // notice is only closed on this device
  const broken: string[] = [];
  for (const s of states) {
    const before = surfaces(s);
    if (!before.barIsComing || before.barSaves == null) continue;
    const after = surfaces({ ...s, closedNotice: before.barSaves });
    if (after.barNames === before.barNames)
      broken.push(`${s.label}: "${before.barNames}" notice still on the bar`);
    if (after.newShows !== before.newShows)
      broken.push(`${s.label}: New changed`);
    if (after.mailed.join() !== before.mailed.join())
      broken.push(`${s.label}: the email changed`);
  }
  expect(broken).toEqual([]);
});

test("a hide silences the same books everywhere: New, the email and the bar", () => {
  // what a hide takes away: the same state with nothing hidden, against
  // the state as it is. A book the email or the bar dropped for it must be
  // one New hides too, and a book New hides for it must be one they drop
  const broken: string[] = [];
  for (const s of states) {
    const hides =
      s.seenVolume != null ||
      Boolean(s.hiddenVolumes?.length) ||
      Boolean(s.hiddenBooks?.length);
    if (!hides) continue;
    const open = surfaces({
      ...s,
      seenVolume: null,
      hiddenVolumes: [],
      hiddenBooks: [],
    });
    const now = surfaces(s);
    const dropped = [
      ...open.mailed.filter((name) => !now.mailed.includes(name)),
      ...(open.barNames && open.barNames !== now.barNames
        ? [open.barNames]
        : []),
    ];
    for (const name of dropped)
      if (now.newShows && now.newNames === name)
        broken.push(`${s.label}: "${name}" silenced, but New shows it`);
    // New's card hidden by it: nowhere still announces that book
    if (open.newShows && now.newHides && open.newNames === now.newNames) {
      const name = now.newNames!;
      if (now.mailed.includes(name) || now.barNames === name)
        broken.push(`${s.label}: "${name}" hidden on New, still announced`);
    }
  }
  expect(broken).toEqual([]);
});

test("Hide on an edition's book hides that book, and only it", () => {
  // hide what the card names, then buy it: everything then says what it
  // would have said without the hide (it hid nothing else)
  const broken: string[] = [];
  let tried = 0;
  for (const s of states) {
    const before = surfaces(s);
    const onItsOwn = before.hide?.hiddenVolumes || before.hide?.hiddenBooks;
    if (!before.newShows || !onItsOwn || !before.newNames) continue;
    // then they buy all of it, or all but its last volume on its own (a
    // single volume with a number the book holds is never hidden with it)
    const named = volumesNamed(before.newNames);
    const buys = [named, ...(named.length > 1 ? [named.slice(0, -1)] : [])];
    for (const buy of buys) {
      const bought = [...new Set([...s.owned, ...buy])];
      const withHide = surfaces({ ...hidden(s, before.hide!), owned: bought });
      const without = surfaces({ ...s, owned: bought });
      // still the same book next (one of their own, part of it bought):
      // it's what they hid, so hidden it rightly stays
      if (without.newNames === before.newNames) {
        if (withHide.newShows)
          broken.push(`${s.label}: hid "${before.newNames}", still shown`);
        continue;
      }
      tried++;
      const said = (at: typeof withHide) =>
        `${at.newShows ? at.newNames : "-"} | ${at.mailed.join()} | ${at.barNames ?? "-"}`;
      if (said(withHide) !== said(without))
        broken.push(
          `${s.label}: hid "${before.newNames}", bought ${buy.join(",")}: ${said(withHide)} instead of ${said(without)}`,
        );
    }
  }
  expect(tried).toBeGreaterThan(50);
  expect(broken).toEqual([]);
});

test("the states really reach every surface", () => {
  // a check on the check: enough states where each surface says something
  let mailed = 0;
  let barred = 0;
  let shown = 0;
  let hidden = 0;
  for (const s of states) {
    const at = surfaces(s);
    if (at.mailed.length) mailed++;
    if (at.barNames) barred++;
    if (at.newShows) shown++;
    if (at.newHides) hidden++;
  }
  expect(mailed).toBeGreaterThan(20);
  expect(barred).toBeGreaterThan(20);
  expect(shown).toBeGreaterThan(100);
  expect(hidden).toBeGreaterThan(20);
});
