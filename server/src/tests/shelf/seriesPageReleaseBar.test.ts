// The series page's release bar for someone collecting an edition that has
// run out (client pages/Details/releaseNews.ts pastEditionNews): it goes on
// with what comes after, as New and the email do, and says only news.
//
// Vagabond as it's sold: Definitive 1-4 hold vols. 1-12, VIZBIG 1-12 hold
// vols. 1-36, vol. 37 only on its own
import { jest } from "@jest/globals";
import { editionPlaceOf } from "../../util/shelf/editionPlace.js";

// the page's price helpers read the browser build's settings (Turnstile),
// which a test has none of: these two stand in for them
jest.unstable_mockModule("../../../../client/src/lib/prices.js", () => ({
  formatCents: (cents: number) => `$${(cents / 100).toFixed(2)}`,
  volumePath: (isbn13: string) => `/prices/${isbn13}`,
}));
const { releaseNews } =
  await import("../../../../client/src/pages/Details/releaseNews.js");
import type { Manga } from "../../../../client/src/lib/types.js";

const DAY = 24 * 60 * 60 * 1000;
// a day so many days from today, as the catalogs write it
const day = (offset: number) => {
  const d = new Date(Date.now() + offset * DAY);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
const three = (n: number) => [n * 3 - 2, n * 3 - 1, n * 3];
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

const line = (
  key: string,
  kind: string,
  label: string,
  count: number,
  last = day(-900),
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
    published: i + 1 === count ? last : day(-900),
  })),
});
const DEFINITIVE = line("definitive", "deluxe", "Definitive", 4);

// the single volumes, as the series page lists them: 37 out on `vol37`
const volumes = (vol37: string) =>
  upTo(37).map((volume) => ({
    volume,
    isbn13: `97811${String(volume).padStart(8, "0")}`,
    title: `Vagabond, Vol. ${volume}`,
    published: volume === 37 ? vol37 : day(-900),
  }));

function bar(
  owned: number[],
  {
    vizbig12 = day(-900),
    vol37 = day(-3),
    withPlace = true,
    hidden = {} as Partial<Manga>,
  } = {},
) {
  const VIZBIG = line("vizbig", "omnibus", "VIZBIG", 12, vizbig12);
  const place = editionPlaceOf(DEFINITIVE, null, owned, day(0), {
    others: [VIZBIG],
  });
  const manga = {
    id: 1,
    name: "Vagabond",
    byVolume: true,
    readVolume: null,
    seenVolume: null,
    bookmark: null,
    ...hidden,
  } as unknown as Manga;
  return releaseNews({
    manga,
    releaseStatus: { latestVolume: 37 } as never,
    releaseData: null,
    buyOptions: {
      volumes: volumes(vol37),
      gaps: [],
      latest: null,
      next: null,
    } as never,
    collectsEdition: true,
    edition: {
      line: DEFINITIVE as never,
      owned,
      place: withPlace ? place : undefined,
    },
    checksOn: true,
    planned: false,
    tracksChapters: false,
    highestOwned: Math.max(...owned),
    upcomingClosed: () => false,
  }).release;
}

test("every Definitive and VIZBIG theirs: vol. 37, just out, is news", () => {
  const got = bar(upTo(36));
  expect(got?.headline).toBe("Vol. 37 is out!");
  // its x hides vol. 37 on its own, as New's Hide does
  expect(got?.seen).toEqual({
    kind: "volume",
    number: 37,
    upcoming: false,
    alone: true,
  });
  expect(bar(upTo(36), { hidden: { hiddenVolumes: [37] } })).toBeNull();
});

test("the one book past their edition they lack, just out: that book", () => {
  // VIZBIG 5-11 theirs, VIZBIG 12 out four days ago, vol. 37 still a month off
  const got = bar(upTo(33), { vizbig12: day(-4), vol37: day(30) });
  expect(got?.headline).toBe("VIZBIG 12 is out!");
  // what its x silences: that book, as New's Hide
  expect(got?.seen).toEqual({
    kind: "volume",
    number: 36,
    upcoming: false,
    book: "vizbig:12",
  });
  // closed already: as that book, or seen up to its first volume (how a
  // book was hidden before books had keys); a single vol. 36 hidden on its
  // own doesn't close it
  const soon = { vizbig12: day(-4), vol37: day(30) };
  for (const hidden of [{ hiddenBooks: ["vizbig:12"] }, { seenVolume: 34 }])
    expect(bar(upTo(33), { ...soon, hidden })).toBeNull();
  expect(
    bar(upTo(33), { ...soon, hidden: { hiddenVolumes: [36] } })?.headline,
  ).toBe("VIZBIG 12 is out!");
});

test("more than one thing to get, or their own edition unfinished: nothing", () => {
  // VIZBIG 12 and vol. 37 both out: behind, not news
  expect(bar(upTo(33), { vizbig12: day(-4) })).toBeNull();
  // Definitive 2 missing
  expect(bar([...three(1), ...upTo(36).filter((v) => v > 6)])).toBeNull();
});

test("a page without the server's place keeps to the edition, as before", () => {
  expect(bar(upTo(36), { withPlace: false })).toBeNull();
});
