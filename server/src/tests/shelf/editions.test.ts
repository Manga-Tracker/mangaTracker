import {
  editionPlan,
  guessEdition,
  type EditionLine,
  mostlyInEditionBooks,
} from "../../../../client/src/lib/editions.js";

// threes from vol. 1; the last `unlisted` books aren't in the catalog
const line = (books: number, unlisted = 0, key = "deluxe"): EditionLine => ({
  key,
  kind: key === "deluxe" ? "deluxe" : "omnibus",
  label: "Deluxe",
  books: Array.from({ length: books }, (_, i) => ({
    number: i + 1,
    volumes: [i * 3 + 1, i * 3 + 2, i * 3 + 3],
    isbn13: i < books - unlisted ? `978150671${String(1000 + i)}` : null,
    title: null,
    listed: i < books - unlisted,
    knownPriceCents: i % 2 ? null : 3000,
  })),
});
const run = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

test("the next book is the one after the furthest they own, counted in books", () => {
  const plan = editionPlan(line(14), run(1, 6));
  expect(plan.next).toMatchObject({ number: 3, volumes: [7, 8, 9], have: 0 });
  expect(plan.gaps).toEqual([]);
  expect(plan.ownedBooks).toBe(2);
  // twelve books, never thirty-six paperbacks
  expect(plan.left).toHaveLength(12);
});

test("owning nothing starts at book 1; owning it all is caught up", () => {
  expect(editionPlan(line(4), []).next?.number).toBe(1);
  const done = editionPlan(line(4), run(1, 12));
  expect(done.next).toBeNull();
  expect(done.caughtUp).toBe(true);
  expect(done.left).toEqual([]);
});

test("a book they own some volumes of is still to get, and says how many they have", () => {
  // singles 1-7: Deluxe 3 holds 7-9, and they have one of its three
  const plan = editionPlan(line(5), run(1, 7));
  expect(plan.next).toMatchObject({ number: 3, have: 1 });
  expect(plan.gaps).toEqual([]);
  expect(plan.ownedBooks).toBe(2);
});

test("a book skipped behind the furthest is a gap", () => {
  const plan = editionPlan(line(5), [...run(1, 3), ...run(7, 9)]);
  expect(plan.gaps.map((b) => b.number)).toEqual([2]);
  expect(plan.next?.number).toBe(4);
});

test("books past the last one listed aren't counted as out", () => {
  const plan = editionPlan(line(6, 2), run(1, 12));
  expect(plan.caughtUp).toBe(true);
  expect(plan.next).toBeNull();
  expect(plan.later).toBe(2);
  expect(plan.outBooks).toBe(4);
});

test("halves and specials don't make a book owned", () => {
  const plan = editionPlan(line(2), [0, 1, 2, 2.5]);
  expect(plan.ownedBooks).toBe(0);
  expect(plan.next).toMatchObject({ number: 1, have: 2 });
});

test("the cost counts stored prices only", () => {
  const plan = editionPlan(line(4), run(1, 3));
  // books 2, 3, 4 left; only book 3 (index 2) has a price
  expect(plan.left).toHaveLength(3);
  expect(plan.pricedCount).toBe(1);
  expect(plan.pricedCents).toBe(3000);
});

test("the edition is guessed from their recorded books, never from ticks alone", () => {
  const lines = [line(14), { ...line(14, 0, "3in1"), label: "3-in-1" }];
  const deluxe = (n: number) => ({
    edition: "deluxe" as const,
    volumes: [n * 3 - 2, n * 3 - 1, n * 3],
  });
  // two deluxe books cover all six they own
  expect(guessEdition(lines, [deluxe(1), deluxe(2)], run(1, 6))).toBe("deluxe");
  // ticked by hand: no books, no guess
  expect(guessEdition(lines, [], run(1, 6))).toBeNull();
  // one deluxe among thirty singles isn't what they collect
  expect(guessEdition(lines, [deluxe(1)], run(1, 30))).toBeNull();
  // singles never point to a line
  expect(
    guessEdition(lines, [{ edition: "single", volumes: [1] }], [1]),
  ).toBeNull();
  expect(guessEdition([], [deluxe(1)], run(1, 3))).toBeNull();
});

// ---------- the shelf's cost to finish, in an edition's books ----------
import { finishEdition } from "../../collector/shelfMath.js";

const copy = (cents: number) => ({
  new: { cents, store: "Shop", url: null } as never,
  used: null,
});

test("finishing an edition counts its books, each once, and estimates the unpriced", () => {
  const deluxe = line(5, 1);
  const copies = new Map([
    [deluxe.books[2]!.isbn13!, copy(4000)],
    [deluxe.books[3]!.isbn13!, copy(5000)],
  ]);
  // they own 1-7: books 1 and 2 whole, one volume of book 3
  const f = finishEdition(
    { volumesOwned: 7, ownedList: [] },
    deluxe,
    copies,
    1200,
  );
  // book 5 isn't listed: not counted as out
  expect(f.missing.map((m) => m.label)).toEqual(["Deluxe 3", "Deluxe 4"]);
  expect(f.missing[0]).toMatchObject({ volume: 3, inside: [7, 8, 9] });
  expect(f.cents).toBe(9000);
  expect(f.priced).toBe(2);
  // both books still to buy are priced: the total is theirs
  expect(f.estimateCents).toBe(9000);
});

test("an edition with nothing priced is estimated at a volume's price", () => {
  const f = finishEdition(
    { volumesOwned: 3, ownedList: [] },
    line(3),
    new Map(),
    1000,
  );
  expect(f.missing).toHaveLength(2);
  expect(f.cents).toBe(0);
  // each book at a single volume's price for every volume it holds
  expect(f.estimateCents).toBe(6000);
});

// ---------- asking for an edition by name ----------
import { askedEdition, lineFor } from "../../../../client/src/lib/editions.js";

test("a search naming an edition is the series and that edition", () => {
  expect(askedEdition("berserk deluxe")).toEqual({
    series: "berserk",
    edition: "deluxe",
  });
  expect(askedEdition("Naruto 3-in-1 edition")).toEqual({
    series: "Naruto",
    edition: "3in1",
  });
  expect(askedEdition("one piece omnibus")).toMatchObject({
    series: "one piece",
    edition: "omnibus",
  });
  // names that only look like one are left alone
  expect(askedEdition("Fullmetal Alchemist").edition).toBeNull();
  expect(askedEdition("Master Keaton").edition).toBeNull();
  // the word alone isn't a series
  expect(askedEdition("omnibus")).toEqual({ series: "omnibus", edition: null });
});

test("an asked-for edition finds its line, or one of its kind", () => {
  const lines = [line(3), { ...line(3, 0, "3in1"), label: "3-in-1" }];
  expect(lineFor(lines, "deluxe")?.key).toBe("deluxe");
  // "omnibus" means the series' 3-in-1 books when that's what it has
  expect(lineFor(lines, "omnibus")?.key).toBe("3in1");
  expect(lineFor(lines, null)).toBeNull();
  expect(lineFor([line(3)], "omnibus")).toBeNull();
});

// the shelf tools guess as the details page does
import { guessedLine } from "../../collector/shelfMath.js";

test("the server's guess at the edition matches the page's", () => {
  const lines = [line(14), { ...line(14, 0, "3in1"), label: "3-in-1" }];
  const deluxe = (n: number) => ({
    edition: "deluxe",
    volumes: [n * 3 - 2, n * 3 - 1, n * 3],
  });
  const cases: [ReturnType<typeof deluxe>[], number[]][] = [
    [[deluxe(1), deluxe(2)], run(1, 6)],
    [[], run(1, 6)],
    [[deluxe(1)], run(1, 30)],
  ];
  for (const [books, owned] of cases)
    expect(guessedLine(lines, books, owned.length)?.key ?? null).toBe(
      guessEdition(lines, books as never, owned),
    );
  expect(guessedLine(lines, [deluxe(1), deluxe(2)], 6)?.key).toBe("deluxe");
});

// ---------- a series sold only in an edition ----------

import {
  isOwnBooksLine,
  onlyBooksLine,
  editionChoice,
  soldOnlyInBooks,
  onlyLineInEnglish,
  otherLines,
} from "../../../../client/src/lib/editions.js";

test("volumes listed under shared books default to that line", () => {
  const book = (number: number, isbn13: string) => ({
    number,
    volumes: [number * 2 - 1, number * 2],
    isbn13,
    title: null,
    listed: true,
  });
  const twoInOne = {
    key: "2in1",
    kind: "omnibus" as const,
    label: "2-in-1",
    books: [book(1, "9781612624204"), book(2, "9781612624211")],
  };
  // Vinland Saga: vols 1 and 2 are both book 1
  expect(
    onlyLineInEnglish(
      [twoInOne],
      ["9781612624204", "9781612624204", "9781612624211", "9781612624211"],
    ),
  ).toBe("2in1");
  // a volume each: singles exist, nothing is picked
  expect(
    onlyLineInEnglish([twoInOne], ["9781974700001", "9781974700002"]),
  ).toBeNull();
  // shared ISBNs, but not this line's books
  expect(
    onlyLineInEnglish(
      [twoInOne],
      ["9781974700001", "9781974700001", "9781974700002", "9781974700002"],
    ),
  ).toBeNull();
});

test("owning none, a chapter reader starts at the book with their next chapter", () => {
  // finished the anime at chapter 50, which is in vol. 8: Deluxe 3 holds 7–9
  expect(editionPlan(line(5), [], 8).next?.number).toBe(3);
  // owning some, it goes by what they own, as before
  expect(editionPlan(line(5), run(1, 3), 8).next?.number).toBe(2);
  // nothing known about where they read: Book 1
  expect(editionPlan(line(5), [], null).next?.number).toBe(1);
});

test("collecting an edition, from recorded books alone: at least half of what they own", () => {
  const deluxe = (volumes: number[]) => ({
    edition: "deluxe" as const,
    volumes,
  });
  const single = (v: number) => ({ edition: "single" as const, volumes: [v] });
  const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
  // six Definitive books of three: all eighteen volumes in edition books
  const books = [1, 4, 7, 10, 13, 16].map((v) => deluxe([v, v + 1, v + 2]));
  expect(mostlyInEditionBooks(books, upTo(18))).toBe(true);
  // one deluxe among forty singles isn't collecting the edition
  const mostlySingles = [deluxe([1, 2, 3]), ...upTo(40).slice(3).map(single)];
  expect(mostlyInEditionBooks(mostlySingles, upTo(40))).toBe(false);
  // exactly half counts, as guessEdition has it
  expect(mostlyInEditionBooks([deluxe([1, 2, 3])], upTo(6))).toBe(true);
  // nothing owned: not collecting anything
  expect(mostlyInEditionBooks(books, [])).toBe(false);
});

describe("a line that is only the series' own books over again", () => {
  const book = (number: number, isbn13: string | null) => ({
    number,
    volumes: [number * 2 - 1, number * 2],
    isbn13,
    title: null,
    listed: Boolean(isbn13),
  });
  const isbn = (n: number) => `978164827${String(4900 + n)}`;
  const lineOf = (isbns: (string | null)[], key = "2in1") => ({
    key,
    kind: (key === "deluxe" ? "deluxe" : "omnibus") as "deluxe" | "omnibus",
    label: key,
    books: isbns.map((code, i) => book(i + 1, code)),
  });
  // the series sold as `books` 2-in-1 books: two rows a book
  const inBooks = (books: number) =>
    Array.from({ length: books * 2 }, (_, i) => ({
      volume: i + 1,
      isbn13: isbn(Math.floor(i / 2) + 1),
      inBook: { book: Math.floor(i / 2) + 1 },
    }));
  const singles = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      volume: i + 1,
      isbn13: `978197470${String(1000 + i)}`,
    }));

  test("every book is one of the list's: it's the series' own", () => {
    expect(isOwnBooksLine(lineOf([1, 2, 3].map(isbn)), inBooks(3))).toBe(true);
    // short of the list (6 of 8 books) it's still only own books
    expect(
      isOwnBooksLine(lineOf([1, 2, 3, 4, 5, 6].map(isbn)), inBooks(8)),
    ).toBe(true);
    // a middle book no catalog lists, holding volumes sold that way
    expect(isOwnBooksLine(lineOf([isbn(1), null, isbn(3)]), inBooks(3))).toBe(
      true,
    );
  });

  test("a series with singles keeps its lines", () => {
    expect(isOwnBooksLine(lineOf([1, 2, 3].map(isbn)), singles(6))).toBe(false);
    expect(isOwnBooksLine(lineOf([1, 2, 3].map(isbn)), [])).toBe(false);
  });

  test("a line with a book of its own, or none listed, stays", () => {
    // book 3 is another printing
    expect(
      isOwnBooksLine(lineOf([isbn(1), isbn(2), "9781506711980"]), inBooks(3)),
    ).toBe(false);
    // past what the list holds
    expect(
      isOwnBooksLine(lineOf([isbn(1), isbn(2), isbn(3), null]), inBooks(3)),
    ).toBe(false);
    expect(isOwnBooksLine(lineOf([null, null]), inBooks(2))).toBe(false);
    expect(isOwnBooksLine(lineOf([]), inBooks(2))).toBe(false);
    // singles for 1–4, books from 5: a line whose first books hold the
    // singles is another way to own those
    const mixed = [...singles(4), ...inBooks(4).slice(4)];
    expect(isOwnBooksLine(lineOf([null, null, isbn(3), isbn(4)]), mixed)).toBe(
      false,
    );
  });

  test("an ISBN is the same book with a space around it", () => {
    const spaced = inBooks(2).map((v) => ({ ...v, isbn13: ` ${v.isbn13} ` }));
    expect(isOwnBooksLine(lineOf([1, 2].map(isbn)), spaced)).toBe(true);
    expect(isOwnBooksLine(lineOf([`${isbn(1)} `, isbn(2)]), inBooks(2))).toBe(
      true,
    );
    // a row with no ISBN names no book
    const blank = inBooks(2).map((v) => ({ ...v, isbn13: null }));
    expect(isOwnBooksLine(lineOf([1, 2].map(isbn)), blank)).toBe(false);
  });

  test("the series' page leaves it out unless the address asks for it", () => {
    const own = lineOf([1, 2, 3].map(isbn));
    const deluxe = lineOf(["9781506711980", "9781506711997"], "deluxe");
    const keys = (asked: string | null) =>
      otherLines([own, deluxe], inBooks(3), asked).map((l) => l.key);
    expect(keys(null)).toEqual(["deluxe"]);
    expect(keys("deluxe")).toEqual(["deluxe"]);
    expect(keys("2in1")).toEqual(["2in1", "deluxe"]);
    // a word for its kind lands on it too (lineFor)
    expect(keys("omnibus")).toEqual(["2in1", "deluxe"]);
    expect(otherLines([own], inBooks(3), null)).toEqual([]);
    // a word that names no line of its own or its kind leaves it out
    expect(otherLines([own], inBooks(3), "deluxe")).toEqual([]);
    // singles: nothing is left out
    expect(
      otherLines([own, deluxe], singles(6), null).map((l) => l.key),
    ).toEqual(["2in1", "deluxe"]);
  });
});

describe("a series with no single volumes to collect", () => {
  const isbn = (n: number) => `978164827${String(4900 + n)}`;
  // `books` 2-in-1 books: two volumes a book, the ISBN each volume lists
  const listed = (books: number) =>
    Array.from({ length: books * 2 }, (_, i) => isbn(Math.floor(i / 2) + 1));
  const twoInOne = (books: number) => ({
    key: "2in1",
    kind: "omnibus" as const,
    label: "2-in-1",
    books: Array.from({ length: books }, (_, i) => ({
      number: i + 1,
      volumes: [i * 2 + 1, i * 2 + 2],
      isbn13: isbn(i + 1),
      title: null,
      listed: true,
    })),
  });

  test("every volume shares its book with another", () => {
    expect(soldOnlyInBooks(listed(8))).toBe(true);
    // one volume of its own, one with no ISBN, or nothing listed yet
    expect(soldOnlyInBooks([...listed(3), "9781974700001"])).toBe(false);
    expect(soldOnlyInBooks([...listed(3), null])).toBe(false);
    expect(soldOnlyInBooks([])).toBe(false);
    expect(soldOnlyInBooks(["9781974700001", "9781974700002"])).toBe(false);
  });

  test("its line is found once it holds every book", () => {
    expect(onlyBooksLine([twoInOne(8)], listed(8))).toBe("2in1");
    // the line two books short (6 of 8): not yet
    expect(onlyBooksLine([twoInOne(6)], listed(8))).toBeNull();
    // nine of ten is enough to default to it, not to call it books-only
    expect(onlyLineInEnglish([twoInOne(9)], listed(10))).toBe("2in1");
    expect(onlyBooksLine([twoInOne(9)], listed(10))).toBeNull();
    // singles exist, or no line yet
    expect(
      onlyBooksLine([twoInOne(3)], [...listed(3), "9781974700001"]),
    ).toBeNull();
    expect(onlyBooksLine([], listed(8))).toBeNull();
  });

  const pick = (
    chosen: string | null,
    owned: number[] = [],
    lines: EditionLine[] = [twoInOne(8)],
    isbns = listed(8),
    books: Parameters<typeof editionChoice>[2] = [],
  ) => editionChoice(chosen, lines, books, owned, isbns);

  test("nothing picked, it's drawn as its books; singles picked is kept", () => {
    expect(pick(null)).toEqual({
      key: "2in1",
      guessed: true,
      noSingles: true,
      booksOnly: true,
    });
    expect(pick("2in1")).toMatchObject({ key: "2in1", noSingles: true });
    // theirs to pick still (Japanese or out-of-print singles): kept, and
    // the picker says none is sold singly
    expect(pick("singles")).toEqual({
      key: "singles",
      guessed: false,
      noSingles: true,
      booksOnly: false,
    });
  });

  test("what they picked never changes with a tick", () => {
    // owning 0 to 8 volumes, with a Deluxe book recorded all the while
    const recorded = [{ edition: "deluxe", volumes: [1, 2, 3] }] as Parameters<
      typeof editionChoice
    >[2];
    for (let n = 0; n <= 8; n++) {
      const owned = Array.from({ length: n }, (_, i) => i + 1);
      const of = (chosen: string) =>
        pick(chosen, owned, undefined, undefined, recorded).key;
      expect(of("singles")).toBe("singles");
      expect(of("2in1")).toBe("2in1");
      // a line the series no longer has: its books, whatever they own
      expect(of("3in1")).toBe("2in1");
    }
  });

  test("another line they picked is kept", () => {
    const deluxe = {
      key: "deluxe",
      kind: "deluxe" as const,
      label: "Deluxe",
      books: [1, 2].map((n) => ({
        number: n,
        volumes: [n * 3 - 2, n * 3 - 1, n * 3],
        isbn13: `978150671${String(1000 + n)}`,
        title: null,
        listed: true,
      })),
    };
    const lines = [twoInOne(8), deluxe];
    const chose = pick("deluxe", [], lines);
    expect(chose).toMatchObject({ key: "deluxe", noSingles: true });
    // not the series' own books: no count of them under that shelf
    expect(chose.booksOnly).toBe(false);
    expect(pick("singles", [1, 2, 3], lines).key).toBe("singles");
  });

  test("a line the series no longer has gives way to its books", () => {
    expect(pick("3in1")).toMatchObject({ key: "2in1", booksOnly: true });
    // only on a books-only series with its whole line: elsewhere the key
    // is kept, and drawn as singles, as it always was
    expect(pick("3in1", [], [twoInOne(6)]).key).toBe("3in1");
    expect(pick("3in1", [], []).key).toBe("3in1");
    expect(pick("2in1", [], []).key).toBe("2in1");
  });

  test("a series with singles, or a line two books short, is left as picked", () => {
    const withSingle = [...listed(3), "9781974700001"];
    expect(pick("singles", [], [twoInOne(3)], withSingle)).toEqual({
      key: "singles",
      guessed: false,
      noSingles: false,
      booksOnly: false,
    });
    expect(pick("singles", [], [twoInOne(6)])).toMatchObject({
      key: "singles",
      noSingles: false,
    });
    // the list not in yet, or the lines: nothing is taken away
    expect(pick("singles", [], [twoInOne(8)], [])).toMatchObject({
      key: "singles",
      noSingles: false,
    });
    expect(pick("singles", [], [])).toMatchObject({ noSingles: false });
    expect(pick(null, [], [])).toMatchObject({ key: null, guessed: false });
  });
});
