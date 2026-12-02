// The New tab for someone collecting an edition
// (client/src/lib/editionNews.ts)
import {
  editionNews,
  editionReleases,
  forEdition,
} from "../../../../client/src/lib/editionNews.js";
import { hideOf } from "../../../../client/src/pages/Home/shelfViews.js";
import type { Manga, ReleaseStatus } from "../../../../client/src/lib/types.js";

const place = (next: number | null, behind: number, upTo: number | null) => ({
  key: "vizbig",
  label: "VIZBIG",
  read: null,
  owned: null,
  next,
  behind,
  upTo,
});
// vol. 13 is out and they don't have it, as a release check says it
const found = {
  hasNewVolume: true,
  volumeListed: true,
  hasNewChapter: true,
} as ReleaseStatus;

// what a card says, from the answer read in their edition's books
const cardFor = (editionPlace: ReturnType<typeof place> | null) =>
  editionNews({ editionPlace }, forEdition({ editionPlace }, found));

test("a card says the next book, and how many books to get", () => {
  expect(cardFor(place(5, 8, 4))).toEqual({
    text: "VIZBIG 5 next",
    behind: "8 books to get",
    yours: "You have up to VIZBIG 4",
    count: 8,
  });
  // one behind is the next one: news, never "behind"
  expect(cardFor(place(12, 1, 11))?.behind).toBeUndefined();
  // none yet
  expect(cardFor(place(1, 12, null))?.yours).toBeUndefined();
  // single volumes, and an edition with nothing next: nothing to say in books
  expect(cardFor(null)).toBeNull();
  expect(cardFor(place(null, 0, 12))).toBeNull();
});

test("a reader's within counts the books to get, never single volumes", () => {
  // Definitive 5 out, one book to get; the check, counting single volumes,
  // put them 24 behind vol. 36 and left it off the list
  const farInVolumes = { ...found, volumeListed: false, hasNewVolume: false };
  const read = (behind: number, within: number | null | undefined) =>
    forEdition(
      { editionPlace: place(5, behind, 4) },
      { ...farInVolumes, volumesWithin: within },
    );
  // within 1: the one book is news
  expect(read(1, 1)).toMatchObject({ volumeListed: true, hasNewVolume: true });
  // three books to get, within 2: held back, as a single volume reader is
  expect(read(3, 2)).toMatchObject({
    volumeListed: false,
    hasNewVolume: false,
  });
  // "next": listed however far behind
  expect(read(3, null)?.hasNewVolume).toBe(true);
  // a server too old to send it: its answer stands
  expect(read(1, undefined)?.hasNewVolume).toBe(false);

  // VIZBIG 11 out with singles 34-40 out past it: they wait for those as
  // VIZBIG, so within 2 they're one behind, as the email counts them; the
  // card still names all eight
  const singles = [34, 35, 36, 37, 38, 39, 40].map((volume) => ({ volume }));
  const ahead = forEdition(
    { editionPlace: { ...place(11, 1, 10), endsAt: 33 } },
    { ...farInVolumes, volumesWithin: 2, outVolumes: singles } as never,
  );
  expect(ahead).toMatchObject({ volumeListed: true, hasNewVolume: true });
  expect(ahead?.editionBooks?.behind).toBe(8);
});

test("a shelf saved before books had keys: hidden up to the book's last volume", () => {
  // kept on a phone from before the update, read offline: no key to hide
  // the book by, so never a made-up one; Hide goes by its last volume
  const saved = {
    ...place(5, 1, 4),
    key: undefined,
    bookNumbers: [5],
    books: [[13, 14, 15]],
  } as never;
  const read = forEdition({ editionPlace: saved }, found);
  expect(read?.editionBooks).toMatchObject({ bookKey: null, lastVolume: 15 });
  expect(hideOf({}, read, "volumes")).toEqual({ number: 15 });
  // and hidden that way, it stays hidden
  const after = forEdition({ editionPlace: saved, seenVolume: 15 }, found);
  expect(after?.hasNewVolume).toBe(false);
});

test("someone with every book of their edition has no volume news", () => {
  const all = forEdition({ editionPlace: place(null, 0, 12) }, found);
  expect(all?.hasNewVolume).toBe(false);
  expect(all?.volumeListed).toBe(false);
  // chapters are theirs to hear about still
  expect(all?.hasNewChapter).toBe(true);
  // a book still to get: the news stands, counted and named in books
  const some = forEdition({ editionPlace: place(5, 8, 4) }, found);
  expect(some?.hasNewVolume).toBe(true);
  expect(some?.editionBooks).toEqual({
    label: "VIZBIG",
    next: 5,
    nextName: "VIZBIG 5",
    stamp: "Book 5",
    single: null,
    // the shelf sent no book's volumes: not known
    lastVolume: null,
    bookKey: "vizbig:5",
    behind: 8,
    isbn13: null,
    title: null,
    toGet: [],
  });
  // single volumes, and a place sent before books were counted: untouched
  expect(forEdition({ editionPlace: null }, found)).toBe(found);
  const old = { label: "VIZBIG", read: 4, owned: [1] };
  expect(forEdition({ editionPlace: old }, found)).toBe(found);
  expect(forEdition({ editionPlace: place(null, 0, 12) }, null)).toBeNull();
});

test("a whole shelf's answers, only the collected ones read in books", () => {
  const manga = [
    { id: 1, editionPlace: place(null, 0, 12) },
    { id: 2, editionPlace: null },
    { id: 3, editionPlace: place(null, 0, 12) },
  ] as Manga[];
  const releases = { 1: found, 2: found };
  const read = editionReleases(manga, releases);
  expect(read[1]?.hasNewVolume).toBe(false);
  expect(read[2]).toBe(found);
  // not checked yet: still not there
  expect(3 in read).toBe(false);
  // nobody collects an edition: the very same answers
  expect(editionReleases([manga[1]!], releases)).toBe(releases);
});

test("the New tab counts and names an edition's books", async () => {
  const { behindOf, nextVolumeName } =
    await import("../../../../client/src/lib/releaseMath.js");
  // by the volume: owns up to vol. 12 of 37, with two gaps behind
  const byVolume = {
    ...found,
    currentVolume: 12,
    latestVolume: 37,
    nextVolume: 13,
    gapVolumes: [{ volume: 2 }, { volume: 3 }],
    outVolumes: [],
    outJapanVolumes: [],
  } as unknown as ReleaseStatus;
  expect(behindOf(byVolume, "volumes")).toBe(27);
  expect(nextVolumeName(byVolume)).toBe("Vol. 13");
  // the same series collected as VIZBIG
  const inBooks = forEdition({ editionPlace: place(5, 8, 4) }, byVolume);
  expect(behindOf(inBooks, "volumes")).toBe(8);
  expect(nextVolumeName(inBooks)).toBe("VIZBIG 5");
});

// ---------- the day an edition's next book comes out ----------
test("an edition's next book is news when it's just out, or has a day", async () => {
  const { editionRelease } =
    await import("../../../../client/src/lib/editionNews.js");
  const { fullDayOf } =
    await import("../../../../client/src/lib/editionShelf.js");
  const three = (book: number) => [book * 3 - 2, book * 3 - 1, book * 3];
  // four VIZBIGs: three out, the fourth with a day
  const lineOf = (days: (string | null)[]) => ({
    key: "vizbig",
    kind: "omnibus" as const,
    label: "VIZBIG",
    books: days.map((published, i) => ({
      number: i + 1,
      volumes: three(i + 1),
      isbn13: `978142150000${i}`,
      title: null,
      listed: true,
      published,
    })),
  });
  const today = "2026-11-19";
  const line = lineOf(["2020-01-07", "2020-04-07", "2026-11-10", "2027-03-04"]);
  const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

  // owns books 1 and 2: the third is the newest out
  expect(editionRelease(line, upTo(6), null, today)).toMatchObject({
    isOut: true,
    day: "2026-11-10",
    book: { number: 3 },
  });
  // owns all three: the fourth has a day
  expect(editionRelease(line, upTo(9), null, today)).toMatchObject({
    isOut: false,
    day: "2027-03-04",
    book: { number: 4 },
  });
  // reads them without owning any: read up to vol. 6 is the same place
  expect(editionRelease(line, [], 6, today)?.book.number).toBe(3);
  // only book 1: two are out past it, which is being behind, not news
  expect(editionRelease(line, upTo(3), null, today)).toBeNull();
  // a gap behind their furthest: not news either
  expect(editionRelease(line, [4, 5, 6], null, today)).toBeNull();
  // none of the edition yet, and all of it
  expect(editionRelease(line, [], null, today)).toBeNull();
  expect(editionRelease(line, upTo(12), null, today)).toBeNull();

  // the book after next dated with a month still to come ("2027-01"): still
  // coming, as the server reads it, so the newest out is news; a month
  // already begun is not
  const byMonth = (after: string) =>
    lineOf(["2020-01-07", "2020-04-07", "2026-11-10", after]);
  expect(
    editionRelease(byMonth("2027-01"), upTo(6), null, today),
  ).toMatchObject({ isOut: true, book: { number: 3 } });
  expect(editionRelease(byMonth("2026-11"), upTo(6), null, today)).toBeNull();

  // a year alone is never said
  const vague = lineOf(["2020-01-07", "2020-04-07", "2026", null]);
  expect(editionRelease(vague, upTo(6), null, today)).toBeNull();
  expect(fullDayOf("2026")).toBeNull();
  expect(fullDayOf("2026-03")).toBeNull();
  expect(fullDayOf("2026-03-04")).toBe("2026-03-04");
  // a book after it with no day: it may be out too, so nothing is claimed
  const unknownAfter = lineOf(["2020-01-07", "2026-11-10", null]);
  expect(editionRelease(unknownAfter, upTo(3), null, today)).toBeNull();
});

test("a book that isn't out yet stays off the New tab", () => {
  const coming = {
    ...place(13, 1, 12),
    nextPublished: "2999-01-01",
  };
  const read = forEdition({ editionPlace: coming }, found);
  expect(read?.hasNewVolume).toBe(false);
  // out already, or with no day known: it's theirs to hear about
  const out = { ...place(13, 1, 12), nextPublished: "2020-01-01" };
  expect(forEdition({ editionPlace: out }, found)?.editionBooks?.next).toBe(13);
  const undated = { ...place(13, 1, 12), nextPublished: null };
  expect(forEdition({ editionPlace: undated }, found)?.hasNewVolume).toBe(true);
});

test("a New card for an edition opens its next book's price page", async () => {
  const { buyLinkFor, stampFor } =
    await import("../../../../client/src/pages/Home/newTabLinks.js");
  // the single volume the catalog would point to: never where it goes
  const onSingles = {
    ...found,
    nextVolume: 7,
    currentVolume: 6,
    latestVolume: 37,
    nextVolumeBook: { isbn13: "9781591160731", title: "Vagabond, Vol. 7" },
  };
  const definitive = {
    label: "Definitive",
    read: null,
    owned: null,
    next: 3,
    behind: 4,
    upTo: 2,
    nextPublished: "2025-11-11",
    nextIsbn13: "9781974752669",
    nextTitle: "Vagabond Definitive Edition, Vol. 3",
    toGet: [3, 4, 5, 6].map((number) => ({
      number,
      isbn13: `97819747526${60 + number}`,
      title: null,
    })),
  };
  const read = forEdition({ editionPlace: definitive }, onSingles as never);
  expect(buyLinkFor(read, "volumes")).toBe(
    "/prices/9781974752669/vagabond-definitive-edition-vol-3",
  );
  // the stamp on its cover: the book, never a cut name ("Def. 3")
  expect(stampFor(read, "volumes")).toBe("Book 3");
  // and its card's words, the edition named in full (never "Def.")
  const news = editionNews({ editionPlace: definitive }, read);
  expect(news).toMatchObject({ text: "Definitive 3 next" });
  expect(news).not.toHaveProperty("short");
  // four books behind: the card opens their list, not a page
  const { opensAList } =
    await import("../../../../client/src/pages/Home/shelfViews.js");
  expect(opensAList(read, "volumes")).toBe(true);
  expect(read?.editionBooks?.toGet?.map((b) => b.number)).toEqual([3, 4, 5, 6]);
  // just the one: straight to its price page
  const justOne = forEdition(
    { editionPlace: { ...definitive, toGet: definitive.toGet.slice(0, 1) } },
    onSingles as never,
  );
  expect(opensAList(justOne, "volumes")).toBe(false);
  // no catalog lists the book: the series' own page (undefined) instead
  const unlisted = forEdition(
    { editionPlace: { ...definitive, nextIsbn13: null } },
    onSingles as never,
  );
  expect(buyLinkFor(unlisted, "volumes")).toBeUndefined();
});

test("the card says the books they own, never up to one with gaps before it", () => {
  const base = { label: "Definitive", read: null, next: 5, behind: 4, upTo: 4 };
  const yours = (owned: number[] | null) => {
    const editionPlace = { ...base, owned };
    return editionNews({ editionPlace }, forEdition({ editionPlace }, found))
      ?.yours;
  };
  // books 3 and 4 only
  expect(yours([3, 4])).toBe("You have Definitive 3–4");
  // 1 to 4: a run, said as one
  expect(yours([1, 2, 3, 4])).toBe("You have Definitive 1–4");
  // some volumes outside the books: as far as they've got
  expect(yours(null)).toBe("You have up to Definitive 4");
});
