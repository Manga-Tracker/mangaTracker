// When the edition someone collects runs out before the series does, the
// New tab, the weekly email and the phone alerts go on with what comes
// after: another edition's books, then single volumes (util/shelf/
// pastTheEdition.ts, client lib/pastTheEdition.ts, editionPlace.ts
// otherEditionsAfter, client lib/editionNews.ts forEdition).
//
// Vagabond, shaped as it's sold: Definitive 1–4 hold vols. 1–12, VIZBIG
// 1–12 hold vols. 1–36, and vol. 37 is only sold on its own
import { editionPlaceOf } from "../../util/shelf/editionPlace.js";
import { pastTheEdition } from "../../util/shelf/pastTheEdition.js";
import {
  editionNews,
  forEdition,
  nextCoverOf,
} from "../../../../client/src/lib/editionNews.js";
import {
  buyLinkFor,
  stampFor,
} from "../../../../client/src/pages/Home/newTabLinks.js";
import { hideOf } from "../../../../client/src/pages/Home/shelfViews.js";
import type { ReleaseStatus } from "../../../../client/src/lib/types.js";

const TODAY = "2026-12-01";
const three = (n: number) => [n * 3 - 2, n * 3 - 1, n * 3];
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const from = (a: number, b: number) =>
  Array.from({ length: b - a + 1 }, (_, i) => a + i);

const line = (
  key: string,
  kind: string,
  label: string,
  count: number,
  extra: (n: number) => object = () => ({}),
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
    published: "2020-01-01",
    ...extra(i + 1),
  })),
});
const DEFINITIVE = line("definitive", "deluxe", "Definitive", 4);
const VIZBIG = line("vizbig", "omnibus", "VIZBIG", 12);
// a 3-in-1 of the same size, to choose between
const OMNIBUS = line("3in1", "omnibus", "3-in-1", 12);

// the single volumes out, as a release check lists them past where they are
const singles = (vols: number[]) =>
  vols.map((volume) => ({
    volume,
    isbn13: `97811${String(volume).padStart(8, "0")}`,
  }));
const found = (owned: number[], latest = 37): ReleaseStatus =>
  ({
    hasNewVolume: true,
    volumeListed: true,
    hasNewChapter: false,
    currentVolume: Math.max(...owned),
    latestVolume: latest,
    nextVolume: Math.max(...owned) + 1,
    outVolumes: singles(from(Math.max(...owned) + 1, latest)),
    gapVolumes: singles(
      upTo(latest).filter((v) => v < Math.max(...owned) && !owned.includes(v)),
    ),
    outJapanVolumes: [],
  }) as unknown as ReleaseStatus;

// the New tab for someone collecting Definitive who owns these volumes
function newTab(
  owned: number[],
  {
    lines = [VIZBIG],
    recorded = [] as { edition: string; volumes: number[] }[],
    mine = DEFINITIVE,
    nextFor = "after" as "after" | "gap",
    read = null as number | null,
    seen = null as number | null,
  } = {},
) {
  const editionPlace = editionPlaceOf(mine, read, owned, TODAY, {
    others: lines,
    recorded,
  });
  const answer = forEdition(
    { editionPlace, seenVolume: seen },
    found(owned),
    nextFor,
  );
  return {
    answer,
    card: editionNews({ editionPlace }, answer),
    list: answer?.editionBooks?.toGet?.map(
      (b) => b.name ?? `Definitive ${b.number}`,
    ),
  };
}

test("all of Definitive and VIZBIG 5–12 owned: vol. 37 is next", () => {
  const { answer, card } = newTab(upTo(36));
  expect(card?.text).toBe("Vol. 37 next");
  expect(answer?.hasNewVolume).toBe(true);
  // its own cover and price page, and the stamp names the volume
  expect(nextCoverOf(answer)).toBe(
    `/api/prices/cover/${singles([37])[0]!.isbn13}`,
  );
  expect(buyLinkFor(answer, "volumes")).toContain(singles([37])[0]!.isbn13);
  expect(stampFor(answer, "volumes")).toBe("Vol. 37");
  // they own more than Definitive's books: said in volumes, not "up to 4"
  expect(card?.yours).toBeUndefined();
  // a single volume, said so (Prices' Next for you offers only those)
  expect(answer?.editionBooks?.single).toBe(37);
});

test("only Definitive owned: VIZBIG takes over, then vol. 37", () => {
  const { answer, card, list } = newTab(upTo(12));
  expect(card?.text).toBe("VIZBIG 5 next");
  expect(card?.behind).toBe("9 books to get");
  expect(list).toEqual([...from(5, 12).map((n) => `VIZBIG ${n}`), "Vol. 37"]);
  expect(nextCoverOf(answer)).toBe(
    `/api/prices/cover/${VIZBIG.books[4]!.isbn13}`,
  );
  expect(stampFor(answer, "volumes")).toBe("Book 5");
  // a book, not a single volume
  expect(answer?.editionBooks?.single).toBeNull();
});

test("Definitive books still to get come first, what's past them after", () => {
  const { card, list } = newTab(upTo(6));
  expect(card?.text).toBe("Definitive 3 next");
  expect(card?.behind).toBe("11 books to get");
  expect(list?.slice(0, 3)).toEqual([
    "Definitive 3",
    "Definitive 4",
    "VIZBIG 5",
  ]);
  expect(list?.at(-1)).toBe("Vol. 37");
});

test("a book that would repeat a volume they own is never suggested", () => {
  // vol. 13 bought on its own: VIZBIG 5 holds 13–15, so 14 and 15 are
  // singles, and VIZBIG goes on from 6
  const { card, list } = newTab([...upTo(12), 13]);
  expect(card?.text).toBe("Vol. 14 next");
  expect(list?.slice(0, 3)).toEqual(["Vol. 14", "Vol. 15", "VIZBIG 6"]);
});

test("two editions go on: the one they've bought first, else the biggest", () => {
  // nothing recorded: VIZBIG and the 3-in-1 are the same size, so the
  // order they're listed in. A bigger one wins
  const big = line("perfect", "deluxe", "Perfect", 6, (n) => ({
    volumes: from(13 + (n - 1) * 4, 12 + n * 4),
  }));
  expect(newTab(upTo(12), { lines: [VIZBIG, big] }).card?.text).toBe(
    "Perfect 1 next",
  );
  // a 3-in-1 book they've recorded: that edition goes on, even with a
  // bigger one there
  const recorded = [{ edition: "omnibus", volumes: three(4) }];
  expect(newTab(upTo(12), { lines: [big, OMNIBUS], recorded }).card?.text).toBe(
    "3-in-1 Book 5 next",
  );
});

test("books missing inside their edition are still theirs to get", () => {
  // Definitive 1 and 4 owned, 2 and 3 not: the edition isn't done with them
  const owned = [...three(1), ...three(4)];
  const { card, list } = newTab(owned);
  expect(card?.text).toBe("VIZBIG 5 next");
  expect(card?.behind).toBe("11 books to get");
  expect(list?.slice(0, 3)).toEqual([
    "Definitive 2",
    "Definitive 3",
    "VIZBIG 5",
  ]);
  expect(list?.at(-1)).toBe("Vol. 37");
  // a reader who fills gaps first: their edition's first missing book
  expect(newTab(owned, { nextFor: "gap" }).card?.text).toBe(
    "Definitive 2 next",
  );
});

test("their own next book still to come: they wait for it", () => {
  const coming = {
    ...DEFINITIVE,
    books: [
      ...DEFINITIVE.books,
      {
        ...DEFINITIVE.books[3]!,
        number: 5,
        volumes: three(5),
        published: "2027-03-04",
      },
    ],
  };
  const { answer, card } = newTab(upTo(12), { mine: coming });
  expect(answer?.hasNewVolume).toBe(false);
  expect(card).toBeNull();
});

test("a reader who fills gaps first is told about the gap past their edition", () => {
  // VIZBIG 6 (16–18) missing, everything else to 36
  const owned = upTo(36).filter((v) => v < 16 || v > 18);
  expect(newTab(owned).card?.text).toBe("Vol. 37 next");
  expect(newTab(owned, { nextFor: "gap" }).card?.text).toBe("VIZBIG 6 next");
  expect(newTab(owned).card?.behind).toBe("2 books to get");
});

test("nothing past their edition, and nothing to get: no news", () => {
  const { answer } = newTab(upTo(37));
  expect(answer?.hasNewVolume).toBe(false);
});

test("the walk itself: a book only where it starts at the next volume", () => {
  const others = [
    {
      key: "vizbig",
      label: "VIZBIG",
      books: [{ number: 5, volumes: [13, 14, 15], isbn13: "a", title: null }],
    },
  ];
  expect(
    pastTheEdition(singles([13, 14, 15, 16]), others).map((b) => b.name),
  ).toEqual(["VIZBIG 5", "Vol. 16"]);
  // a book out with its single volumes not listed still counts
  expect(pastTheEdition([], others).map((b) => b.name)).toEqual(["VIZBIG 5"]);
  // nothing at all
  expect(pastTheEdition([], [])).toEqual([]);
});

// a longer Definitive, to have books left past a gap: six books, vols. 1-18
const SIX = line("definitive", "deluxe", "Definitive", 6);

test("filling gaps first picks their own missing book, books left or not", () => {
  // books 1 and 3 of six: book 2 is the gap, book 4 the next past it
  const owned = [...three(1), ...three(3)];
  expect(newTab(owned, { mine: SIX }).card?.text).toBe("Definitive 4 next");
  expect(newTab(owned, { mine: SIX, nextFor: "gap" }).card?.text).toBe(
    "Definitive 2 next",
  );
  // and with nothing left of the edition, the same gap is next
  const done = [...three(1), ...three(3), ...three(4)];
  expect(newTab(done, { nextFor: "gap" }).card?.text).toBe("Definitive 2 next");
});

test("Hide on an edition card hides the book it names, and only it", () => {
  // Definitive 1 owned (vols. 1-3), read to vol. 6: the card names
  // Definitive 3 (vols. 7-9), while the next single volume is vol. 4
  const { answer, card } = newTab(three(1), { read: 6 });
  expect(card?.text).toBe("Definitive 3 next");
  expect(answer?.nextVolume).toBe(4);
  // that book joins the ones hidden one at a time; how far they've seen
  // stays as it was
  expect(hideOf({ seenVolume: null } as never, answer, "volumes")).toEqual({
    number: null,
    hiddenBooks: ["definitive:3"],
  });
  // past the edition, a single volume: that volume on its own
  expect(
    hideOf({ seenVolume: 20 } as never, newTab(upTo(36)).answer, "volumes"),
  ).toEqual({ number: 20, hiddenVolumes: [37] });
});

test("New hides an edition book as that book, as the email does", () => {
  // Definitive 5 (vols. 13-15) just out; all four before it theirs
  const FIVE = line("definitive", "deluxe", "Definitive", 5);
  const editionPlace = editionPlaceOf(FIVE, null, upTo(12), TODAY, {
    others: [],
  });
  // the release check judged vol. 13 and said "not new" (hidden on its own,
  // say): the book is judged by its own rule, not by that answer
  const checked = {
    ...found(upTo(12), 15),
    hasNewVolume: false,
    volumeListed: true,
  } as ReleaseStatus;
  const shown = (over: object) =>
    forEdition({ editionPlace, ...over }, checked)?.hasNewVolume;
  expect(shown({ seenVolume: 12 })).toBe(true);
  // a single volume hidden with a number the book holds: still shown
  expect(shown({ hiddenVolumes: [13] })).toBe(true);
  expect(shown({ hiddenVolumes: [15] })).toBe(true);
  // the book itself hidden: not
  expect(shown({ hiddenBooks: ["definitive:5"] })).toBe(false);
  // nor seen up to its first volume: how a book was hidden before books had
  // keys (Hide saved "seen up to" vol. 13 for Definitive 5)
  expect(shown({ seenVolume: 13 })).toBe(false);
  expect(shown({ seenVolume: 15 })).toBe(false);
});

test("a half volume past the edition is never one of the things to get", () => {
  const others = [
    {
      key: "vizbig",
      label: "VIZBIG",
      books: [{ number: 12, volumes: [34, 35, 36], isbn13: "b", title: null }],
    },
  ];
  expect(
    pastTheEdition(singles([20.5, 34, 35, 36]), others).map((b) => b.name),
  ).toEqual(["VIZBIG 12"]);
});

test("a hide from before book keys holds for the book after, never a gap", () => {
  // Definitive 1 and 3 theirs (vols. 1-3, 7-9): Definitive 2 is a gap,
  // Definitive 4 (vols. 10-12) the book after their furthest. Hide saved
  // "seen up to" vol. 10 for it, as before books had keys
  const owned = [...three(1), ...three(3)];
  const after = newTab(owned, { seen: 10 });
  expect(after.card?.text).toBe("Definitive 4 next");
  expect(after.answer?.hasNewVolume).toBe(false);
  // filling gaps first, the card is Definitive 2, never hidden: it was
  // never dismissed
  const gap = newTab(owned, { seen: 10, nextFor: "gap" });
  expect(gap.card?.text).toBe("Definitive 2 next");
  expect(gap.answer?.hasNewVolume).toBe(true);
});
