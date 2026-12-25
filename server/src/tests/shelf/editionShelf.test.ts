// A series' shelf seen through an edition (client/src/lib/editionShelf.ts):
// Vagabond's 37 volumes as 12 VIZBIG books and one volume left over.
import {
  recordedAgain,
  type OwnedBook,
} from "../../../../client/src/lib/books.js";
import {
  boxSetsTakenOff,
  hasBigBooks,
  hasBooksOfTheirOwn,
  isBoxSlot,
  isSingleSlot,
  booksOnlyCaption,
  ownedCaption,
  ownsEveryBook,
  placeInSlots,
  readPastTheBooks,
  runOf,
  shareOwned,
  slotName,
  slotOfVolume,
  slotsIn,
  SINGLES_LINE,
  slotsOf,
  slotsRead,
  spineOf,
  stateOf,
  toggleSlot,
  volumeReadAfter,
  volumesAfterPaint,
} from "../../../../client/src/lib/editionShelf.js";
import {
  mostlyInEditionBooks,
  type EditionLine,
} from "../../../../client/src/lib/editions.js";

const three = (book: number) => [book * 3 - 2, book * 3 - 1, book * 3];
const lineOf = (books: number, label = "VIZBIG"): EditionLine => ({
  key: label.toLowerCase(),
  kind: "omnibus",
  label,
  books: Array.from({ length: books }, (_, i) => ({
    number: i + 1,
    volumes: three(i + 1),
    isbn13: null,
    title: null,
    listed: true,
  })),
});
const VIZBIG = lineOf(12);
const slots = slotsOf(VIZBIG, 37);
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

test("37 volumes as VIZBIG: twelve books, then vol. 37 on its own", () => {
  expect(slots).toHaveLength(13);
  expect(slots[0]!.volumes).toEqual([1, 2, 3]);
  expect(slots[11]!.volumes).toEqual([34, 35, 36]);
  expect(slots[12]).toEqual({ volumes: [37], book: null });
  expect(slots.map(spineOf).slice(-2)).toEqual(["12", "37"]);
});

test("a book the line only worked out, past the last one listed, isn't one", () => {
  // as Vagabond's line is saved: twelve listed, and a 13th worked out for
  // vol. 37 that was never printed
  const saved = lineOf(12);
  saved.books.push({
    number: 13,
    volumes: [37],
    isbn13: null,
    title: null,
    listed: false,
  });
  const shelf = slotsOf(saved, 37);
  expect(shelf).toHaveLength(13);
  expect(shelf[12]).toEqual({ volumes: [37], book: null });
  // one worked out between listed books is real: the catalog just lacks it
  const hole = lineOf(12);
  hole.books[5]!.listed = false;
  expect(slotsOf(hole, 36).every((slot) => slot.book)).toBe(true);
});

test("a book that isn't out yet is left off", () => {
  // 13 books worked out for a series with 30 volumes out: 10 are real
  expect(slotsOf(lineOf(13), 30)).toHaveLength(10);
  // a book partly out is on the shelf: vols 31 and 32 are, 33 isn't
  expect(slotsOf(lineOf(13), 32)).toHaveLength(11);
});

test("whole books, part of a book, and none", () => {
  // four books, and vol. 13 bought as a single
  const owned = [...upTo(12), 13];
  expect(slotsIn(slots, owned, "all")).toEqual([1, 2, 3, 4]);
  expect(slotsIn(slots, owned, "part")).toEqual([5]);
  expect(shareOwned(slots, owned, 5)).toBeCloseTo(1 / 3);
  expect(shareOwned(slots, owned, 6)).toBe(0);
});

test("tapping a book owns all of it, or none of it", () => {
  expect(toggleSlot(slots[1]!, [1, 2, 3])).toEqual([1, 2, 3, 4, 5, 6]);
  expect(toggleSlot(slots[1]!, upTo(6))).toEqual([1, 2, 3]);
  // the volume on its own
  expect(toggleSlot(slots[12]!, [1])).toEqual([1, 37]);
});

test("a slide owns what it passes, but never completes a part-owned book", () => {
  const owned = [1, 2, 3, 13, 10.5];
  // slid from book 2 to book 6
  const after = volumesAfterPaint(slots, owned, [1, 2, 3, 4, 5, 6]);
  expect(after).toEqual(
    [...upTo(12), 10.5, 13, 16, 17, 18].sort((a, b) => a - b),
  );
  // book 5 still has only vol. 13; the half volume is kept
  expect(after).not.toContain(14);
  expect(after).toContain(10.5);
  // sliding back off everything: the part stays, the whole books go
  expect(volumesAfterPaint(slots, owned, [])).toEqual([10.5, 13]);
});

test("their place, counted in books", () => {
  expect(slotOfVolume(slots, 5)).toBe(2);
  expect(slotOfVolume(slots, 37)).toBe(13);
  expect(slotOfVolume(slots, 38)).toBeNull();
  // read up to vol. 12 is four books; vol. 11 is still three
  expect(slotsRead(slots, 12)).toBe(4);
  expect(slotsRead(slots, 11)).toBe(3);
  expect(slotsRead(slots, null)).toBe(0);
  // and the counter saves the book's last volume
  expect(volumeReadAfter(slots, 4)).toBe(12);
  expect(volumeReadAfter(slots, 13)).toBe(37);
  expect(volumeReadAfter(slots, 0)).toBe(0);
});

test("the caption's place: read up to a book, or partway through one", () => {
  const read = (volume: number) =>
    placeInSlots(slots, { volume, kind: "read up to" });
  expect(read(12)).toEqual({ slot: 4, text: "Read up to book 4" });
  expect(read(5)).toEqual({ slot: 2, text: "Reading book 2" });
  expect(read(37)).toEqual({ slot: 13, text: "Read up to vol. 37" });
  expect(placeInSlots(slots, { volume: 12, kind: "reading" })?.text).toBe(
    "Reading book 4",
  );
  expect(placeInSlots(slots, null)).toBeNull();
});

test("the caption's count, and the leftover volumes only once they're theirs", () => {
  expect(ownedCaption(slots, upTo(12))).toBe("You own 4 of 12");
  // never "sold singly": an edition still coming out has more books on the way
  expect(ownedCaption(slots, upTo(36))).toBe("All 12 yours");
  expect(ownedCaption(slots, upTo(37))).toBe("All 12 yours, and vol. 37");
  // an edition that covers the whole series
  expect(ownedCaption(slotsOf(VIZBIG, 36), upTo(36))).toBe("All 12 yours");
  // two volumes left over, not theirs
  expect(ownedCaption(slotsOf(VIZBIG, 38), upTo(36))).toBe("All 12 yours");
});

test("every book theirs, or not", () => {
  expect(ownsEveryBook(slots, upTo(12))).toBe(false);
  expect(ownsEveryBook(slots, upTo(36))).toBe(true);
});

test("a slot by name, for hovering", () => {
  expect(slotName(VIZBIG, slots[1]!)).toBe("VIZBIG 2, vols. 4–6");
  expect(slotName(VIZBIG, slots[4]!, [13])).toBe(
    "VIZBIG 5: you have vol. 13 of 13–15",
  );
  expect(slotName(VIZBIG, slots[12]!)).toBe("Vol. 37, single volume");
});

test("reading past an edition's last book is said in volumes", () => {
  // six Definitive books out (vols. 1 to 18) of a series with 37
  const six = slotsOf(lineOf(6, "Definitive"), 37);
  expect(readPastTheBooks(six, 18)).toBe(false);
  expect(readPastTheBooks(six, 19)).toBe(true);
  expect(readPastTheBooks(six, null)).toBe(false);
  // no books at all: nothing to be past
  expect(readPastTheBooks(slotsOf(lineOf(0), 5), 3)).toBe(false);
});

test("a book with a day still to come isn't on the shelf yet", () => {
  const line = lineOf(3);
  line.books[2]!.published = "2999-01-01";
  // book 3's volumes are out as singles: they show as those
  const shelf = slotsOf(line, 9, "2026-11-19");
  expect(shelf.map((slot) => slot.volumes)).toEqual([
    [1, 2, 3],
    [4, 5, 6],
    [7],
    [8],
    [9],
  ]);
  // out by then, or no day said: a book like any other
  expect(slotsOf(line, 9, "2999-06-01")).toHaveLength(3);
  expect(slotsOf(line, 9)).toHaveLength(3);
});

// Vagabond seen as Definitive (six books, vols. 1-18) by someone with
// Definitive 1-4 and VIZBIG 5-10, as the server sends their books
describe("their own books where the edition has none", () => {
  const definitive = lineOf(6, "Definitive");
  const mine = (label: string, number: number, edition = "omnibus") => ({
    label,
    edition,
    number,
    volumes: three(number),
  });
  const recorded = [
    ...[1, 2, 3, 4].map((n) => mine("Definitive", n, "deluxe")),
    ...[5, 6, 7, 8, 9, 10].map((n) => mine("VIZBIG", n)),
  ];
  const owned = upTo(30);
  const shelf = slotsOf(definitive, 37, undefined, recorded, owned);

  test("VIZBIG 7 to 10 stand as books, not as twelve singles", () => {
    // six Definitive, four VIZBIG, then vols. 31-37
    expect(shelf).toHaveLength(17);
    expect(shelf[6]!.volumes).toEqual([19, 20, 21]);
    expect(shelf.slice(6, 10).map(spineOf)).toEqual(["7", "8", "9", "10"]);
    expect(isSingleSlot(shelf[6]!)).toBe(false);
    expect(isSingleSlot(shelf[10]!)).toBe(true);
    expect(slotName(definitive, shelf[6]!, owned)).toBe(
      "VIZBIG 7, vols. 19–21",
    );
    expect(runOf(shelf[6]!, definitive)).toEqual({
      label: "VIZBIG",
      kind: "omnibus",
    });
    expect(runOf(shelf[10]!, definitive).label).toBe("Singles");
  });

  test("where the edition has the book too, theirs stands as itself", () => {
    // VIZBIG 5 and 6 hold what Definitive 5 and 6 would: the books they
    // have, drawn as what they are, whichever edition the shelf is seen as
    expect(shelf[4]!.book).toBeNull();
    expect(shelf[4]!.otherEdition).toMatchObject({
      label: "VIZBIG",
      number: 5,
    });
    expect(runOf(shelf[4]!, definitive).label).toBe("VIZBIG");
    // every book on the shelf counts: four Definitive and six VIZBIG
    expect(ownedCaption(shelf, owned)).toBe("All 10 yours");
  });

  test("seen as VIZBIG, their Definitive books keep their name", () => {
    const vizbig = lineOf(12, "VIZBIG");
    const seen = slotsOf(vizbig, 37, undefined, recorded, owned);
    expect(seen.slice(0, 4).map((slot) => slot.otherEdition?.label)).toEqual([
      "Definitive",
      "Definitive",
      "Definitive",
      "Definitive",
    ]);
    // their VIZBIG 5 is VIZBIG's own book: drawn as VIZBIG 5
    expect(seen[4]!.book?.number).toBe(5);
  });

  test("ticking one off takes its three volumes, and one tap brings it back", () => {
    const without = owned.filter((v) => ![19, 20, 21].includes(v));
    expect(toggleSlot(shelf[6]!, owned)).toEqual(without);
    // the page keeps VIZBIG 7 whole once unticked (useEditions keptWhole):
    // still one book, now not theirs
    expect(shelf[6]!.volumes).toEqual([19, 20, 21]);
    expect(stateOf(shelf[6]!, without)).toBe("none");
    expect(toggleSlot(shelf[6]!, without)).toEqual(owned);
  });

  test("where they are is said by the book's own name", () => {
    expect(placeInSlots(shelf, { volume: 20, kind: "reading" })?.text).toBe(
      "Reading VIZBIG 7",
    );
    expect(placeInSlots(shelf, { volume: 31, kind: "reading" })?.text).toBe(
      "Reading vol. 31",
    );
  });

  test("the caption names the volumes left over, not their VIZBIGs again", () => {
    expect(ownedCaption(shelf, upTo(37))).toBe("All 10 yours, and vols. 31–37");
  });

  test("a single volume, a box set they don't own, or a book past what's out isn't one", () => {
    const others = [
      { label: null, edition: "single", number: 19, volumes: [19] },
      { label: "Box set", edition: "boxset", number: 1, volumes: [19, 20, 21] },
      mine("VIZBIG", 13),
    ];
    const plain = slotsOf(definitive, 37, undefined, others);
    expect(plain).toHaveLength(6 + 19);
    expect(plain.slice(6).every(isSingleSlot)).toBe(true);
  });
});

// A box set is single volumes in a box: one of theirs stands on the shelf as
// one box holding them, as a big book of theirs does, but never makes them a
// collector of an edition
describe("a box set of theirs stands as one box", () => {
  const box = {
    label: "Box set",
    edition: "boxset" as const,
    number: null,
    volumes: Array.from({ length: 21 }, (_, i) => 28 + i),
  };
  const owned = upTo(48);
  const shelf = slotsOf(SINGLES_LINE, 48, undefined, [box], owned);

  test("seen as single volumes: 27 singles, then the box", () => {
    expect(shelf).toHaveLength(28);
    expect(shelf.slice(0, 27).every(isSingleSlot)).toBe(true);
    const set = shelf[27]!;
    expect(set.volumes).toEqual(box.volumes);
    expect(isBoxSlot(set)).toBe(true);
    expect(isSingleSlot(set)).toBe(false);
    expect(runOf(set, SINGLES_LINE)).toEqual({
      label: "Box set",
      kind: "boxset",
    });
    expect(slotName(SINGLES_LINE, set, owned)).toBe("Box set, vols. 28–48");
    // its spine says what it holds, first to last
    expect(spineOf(set)).toBe("28–48");
    expect(isBoxSlot(shelf[0]!)).toBe(false);
  });

  test("a tap takes the whole set off: singles, and its Undo brings the box back", () => {
    const without = toggleSlot(shelf[27]!, owned);
    expect(without).toEqual(upTo(27));
    // off whole, the server lets it go (mangaQueries.ts dropEmptyBoxSets):
    // never kept as an empty box, its volumes are singles
    const after = slotsOf(SINGLES_LINE, 48, undefined, [], without);
    expect(after).toHaveLength(48);
    expect(after.some(isBoxSlot)).toBe(false);
    // the Undo knows which box went, as it was recorded
    const recorded: OwnedBook[] = [
      {
        ...box,
        id: 7,
        isbn13: "9781421580425",
        title: "Naruto Box Set 2",
        paidCents: 9999,
      },
    ];
    const back = boxSetsTakenOff(recorded, owned, without);
    expect(back.map(recordedAgain)).toEqual([
      expect.objectContaining({
        edition: "boxset",
        isbn13: "9781421580425",
        volumes: box.volumes,
        paidCents: 9999,
      }),
    ]);
    // recorded again and its volumes ticked: the box, as before
    const undone = slotsOf(SINGLES_LINE, 48, undefined, back, owned);
    expect(undone).toHaveLength(28);
    expect(isBoxSlot(undone[27]!)).toBe(true);
    expect(spineOf(undone[27]!)).toBe("28–48");
  });

  test("only a box set left with none of its volumes goes back with an Undo", () => {
    const part = owned.filter((v) => v !== 30);
    expect(boxSetsTakenOff([box], owned, part)).toEqual([]);
    expect(boxSetsTakenOff([box], upTo(27), owned)).toEqual([]);
  });

  test("a hidden box set (30 unticked) taken the rest of the way off goes back too", () => {
    // the server lets it go once none of its volumes is owned, as it does
    // one taken off whole (mangaQueries.ts dropEmptyBoxSets)
    const part = owned.filter((v) => v !== 30);
    expect(boxSetsTakenOff([box], part, upTo(27))).toEqual([box]);
  });

  test("a box set's Undo keeps the day it was recorded, none included", () => {
    const old: OwnedBook = {
      ...box,
      id: 9,
      isbn13: null,
      title: null,
      createdAt: null,
    };
    expect(recordedAgain(old).createdAt).toBeNull();
    const dated: OwnedBook = { ...old, createdAt: "2025-03-01T10:00:00.000Z" };
    expect(recordedAgain(dated).createdAt).toBe("2025-03-01T10:00:00.000Z");
  });

  test("seen as an edition, it stands where that edition's books would", () => {
    const seen = slotsOf(lineOf(16), 48, undefined, [box], owned);
    // VIZBIG 1 to 9 for vols. 1-27, then the box for 28-48
    expect(seen).toHaveLength(10);
    expect(seen.slice(0, 9).every((slot) => slot.book)).toBe(true);
    expect(isBoxSlot(seen[9]!)).toBe(true);
  });

  test("one they don't own isn't drawn: its volumes are singles", () => {
    const some = upTo(30);
    const plain = slotsOf(SINGLES_LINE, 48, undefined, [box], some);
    expect(plain).toHaveLength(48);
    expect(plain.every(isSingleSlot)).toBe(true);
  });

  test("it's drawn, but never counts as an edition's book", () => {
    expect(hasBigBooks([box], owned)).toBe(false);
    expect(hasBooksOfTheirOwn([box], owned)).toBe(true);
    expect(hasBooksOfTheirOwn([box], upTo(30))).toBe(false);
    expect(mostlyInEditionBooks([box], owned)).toBe(false);
  });
});

// Vagabond as someone has it: Definitive 1-4 and VIZBIG 5-6 theirs (vols.
// 1-18), VIZBIG 7 and 9 recorded but not ticked. Their own books stand as
// themselves; the unticked ones never push in among another edition's
// (a Definitive shelf read Def 4, VIZBIG 7, Def 8, VIZBIG 9 once)
describe("a recorded book they don't own doesn't collide", () => {
  const definitive = lineOf(9, "Definitive");
  const vizbig = lineOf(12, "VIZBIG");
  const book = (label: string, edition: string, number: number) => ({
    label,
    edition,
    number,
    volumes: three(number),
  });
  const recorded = [
    ...[1, 2, 3, 4].map((n) => book("Definitive", "deluxe", n)),
    ...[5, 6, 7, 9].map((n) => book("VIZBIG", "omnibus", n)),
  ];
  const owned = upTo(18);
  const named = (slots: ReturnType<typeof slotsOf>) =>
    slots.map((s) =>
      s.book
        ? `${s.book.number}`
        : s.otherEdition
          ? `${s.otherEdition.label} ${s.otherEdition.number}`
          : `v${s.volumes[0]}`,
    );

  test("seen as Definitive: their VIZBIG 5 and 6, then Definitive 7 to 9", () => {
    expect(
      named(slotsOf(definitive, 37, undefined, recorded, owned)).slice(0, 10),
    ).toEqual([
      "1",
      "2",
      "3",
      "4",
      "VIZBIG 5",
      "VIZBIG 6",
      "7",
      "8",
      "9",
      "v28",
    ]);
  });

  test("seen as single volumes: their books, then singles", () => {
    expect(
      named(slotsOf(SINGLES_LINE, 37, undefined, recorded, owned)).slice(0, 8),
    ).toEqual([
      "Definitive 1",
      "Definitive 2",
      "Definitive 3",
      "Definitive 4",
      "VIZBIG 5",
      "VIZBIG 6",
      "v19",
      "v20",
    ]);
  });

  test("seen as VIZBIG: their Definitive 1 to 4, then VIZBIG 5 on", () => {
    expect(
      named(slotsOf(vizbig, 37, undefined, recorded, owned)).slice(0, 6),
    ).toEqual([
      "Definitive 1",
      "Definitive 2",
      "Definitive 3",
      "Definitive 4",
      "5",
      "6",
    ]);
  });

  test("one just unticked stays one book, so a tap brings it back", () => {
    const kept = recorded.map((b) =>
      b.number === 5 ? { ...b, kept: true } : b,
    );
    const unticked = owned.filter((v) => v < 13 || v > 15);
    const seen = slotsOf(definitive, 37, undefined, kept, unticked);
    expect(named(seen)[4]).toBe("VIZBIG 5");
  });
});

test("a series sold only as its books counts them under the shelf", () => {
  // the edition covers the whole series: every spine is one of its books
  const whole = slotsOf(VIZBIG, 36);
  expect(booksOnlyCaption(whole, [])).toBe("You own 0 of 12 books");
  expect(booksOnlyCaption(whole, upTo(12))).toBe("You own 4 of 12 books");
  expect(booksOnlyCaption(whole, upTo(36))).toBe("All 12 yours");
  // a volume with no book of the line stands as a single: no such count
  expect(booksOnlyCaption(slots, upTo(12))).toBeNull();
  expect(booksOnlyCaption([], [])).toBeNull();
});
