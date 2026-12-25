import {
  docsFromVolumes,
  missesOwnBooks,
  noWorseThan,
  OWN_BOOKS_FROM,
} from "../../prices/editionSource.js";
import {
  buildEditionLines,
  withoutBundles,
  type EditionLine,
} from "../../prices/editionLines.js";

const doc = (title: string, isbn13: string, pages?: number) => ({
  title,
  isbn13,
  pages,
});
let n = 0;
const isbn = () => `97815067${String(10000 + n++)}`;

test("a deluxe line from the hand-kept table: threes, and the last book ends with the series", () => {
  const docs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((b) =>
    doc(`Berserk Deluxe Volume ${b}`, isbn()),
  );
  const [line] = buildEditionLines(
    "Berserk",
    [
      ...docs,
      // bundles and print-on-demand copies borrow the name
      doc("Berserk Deluxe #1-14", "9781637994146"),
      doc("Berserk Deluxe vol 7-9", "9798897225408"),
      doc("Berserk Deluxe Edition Series 3 Books Collection", "9781637998991"),
      doc("Berserk Deluxe Volumes 10-14", "9781637993668"),
    ],
    41,
  );
  expect(line).toMatchObject({
    key: "deluxe",
    kind: "deluxe",
    label: "Deluxe",
  });
  expect(line!.books).toHaveLength(14);
  expect(line!.books[1]).toMatchObject({ number: 2, volumes: [4, 5, 6] });
  expect(line!.books[13]!.volumes).toEqual([40, 41]);
  expect(line!.books.every((b) => b.listed && b.isbn13)).toBe(true);
});

test("titles that say their volumes, and a book that doesn't sits between its neighbours", () => {
  const [line] = buildEditionLines(
    "Attack on Titan",
    [
      doc("Attack on Titan Omnibus 1 (Vol. 1-3)", isbn()),
      doc("Attack on Titan Omnibus 2 (Vol. 4-6)", isbn()),
      doc("Attack on Titan Omnibus 5 (Vol. 13-15)", isbn()),
      doc("Attack on Titan Omnibus 6", isbn()),
      doc("Attack on Titan Omnibus 7 (Vol. 19-21)", isbn()),
      doc("Attack on Titan Omnibus 12 (Vol. 33-34)", isbn()),
    ],
    34,
  );
  expect(line!.key).toBe("omnibus");
  expect(line!.books.map((b) => b.number)).toEqual([
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
  ]);
  // 3 and 4 aren't in the catalog: worked out, and marked so
  expect(line!.books[2]).toMatchObject({
    volumes: [7, 8, 9],
    listed: false,
    isbn13: null,
  });
  expect(line!.books[5]).toMatchObject({ volumes: [16, 17, 18], listed: true });
  // the uneven last book keeps what it says
  expect(line!.books[11]!.volumes).toEqual([33, 34]);
});

test("a work titled with a bare range is that size's line", () => {
  const lines = buildEditionLines(
    "Naruto",
    [
      doc("Naruto #1-3", isbn()),
      doc("Naruto #4-6", isbn()),
      doc("Naruto #10-12", isbn()),
      doc("Naruto 01", isbn()),
      doc("Naruto Coloring Book", isbn()),
      // every volume in one listing isn't a book
      doc("Naruto #1-72", isbn()),
    ],
    72,
  );
  expect(lines).toHaveLength(1);
  expect(lines[0]).toMatchObject({ key: "3in1", label: "3-in-1" });
  expect(lines[0]!.books).toHaveLength(24);
  expect(lines[0]!.books[2]).toMatchObject({
    number: 3,
    volumes: [7, 8, 9],
    listed: false,
  });
});

test("one omnibus found, as long as three volumes: the line is threes", () => {
  const [line] = buildEditionLines(
    "One Piece",
    [
      doc("One Piece Omnibus 34", isbn(), 600),
      doc("One Piece: Ace's Story Omnibus 1", isbn(), 600),
      doc("ONE PIECE COLORWALK 1", isbn()),
    ],
    108,
  );
  expect(line!.books[33]).toMatchObject({
    number: 34,
    volumes: [100, 101, 102],
    listed: true,
  });
  expect(line!.books).toHaveLength(36);
});

test("two names for one line are one line", () => {
  const lines = buildEditionLines(
    "Bleach",
    [
      doc("Bleach (3-in-1 Edition), Vol. 1: Includes vols. 1, 2 & 3", isbn()),
      doc("Bleach (3-in-1 Edition), Vol. 2: Includes vols. 4, 5 & 6", isbn()),
      doc("Bleach Omnibus 3", isbn(), 580),
    ],
    74,
  );
  expect(lines).toHaveLength(1);
  expect(lines[0]!.books[2]).toMatchObject({ number: 3, listed: true });
});

test("nothing usable is no line, never a guess", () => {
  // (series the hand table has no finished edition for: one it has gets
  // its line from the table, whatever the catalogs say)
  expect(
    buildEditionLines(
      "Dorohedoro",
      [doc("Dorohedoro", isbn()), doc("Dorohedoro", isbn())],
      23,
    ),
  ).toEqual([]);
  // another series whose name starts the same
  expect(
    buildEditionLines(
      "Pluto",
      [doc("Pluto Water Deluxe Edition 1", isbn())],
      8,
    ),
  ).toEqual([]);
});

// ---------- Google's records, and the hand table as a source ----------
const dated = (title: string, isbn13: string, published: string) => ({
  title,
  isbn13,
  published,
});

test("a number straight after the edition's words, and the day a book came out", () => {
  // as Google has Fruits Basket's Collector's Edition
  const lines = buildEditionLines(
    "Fruits Basket",
    [
      dated("Fruits Basket Collector's Edition 01", isbn(), "2016-06-28"),
      dated("Fruits Basket Collector's Edition 02", isbn(), "2016-07-26"),
    ],
    23,
  );
  const line = lines.find((l) => l.key === "collectors")!;
  expect(line.books[0]).toMatchObject({
    number: 1,
    volumes: [1, 2],
    published: "2016-06-28",
  });
  // the table knows all twelve, the last holding one volume
  expect(line.books).toHaveLength(12);
  expect(line.books[11]!.volumes).toEqual([23]);
});

test("a finished edition in the table is whole, whatever the catalogs list", () => {
  // the catalogs have 21 of Naruto's 24: all 24 are in print
  const found = [1, 2, 3].map((n) =>
    doc(`Naruto (3-in-1 Edition), Vol. ${n}`, isbn(), 600),
  );
  const [line] = buildEditionLines("Naruto", found, 72);
  expect(line!.books).toHaveLength(24);
  expect(line!.books.every((book) => book.sure)).toBe(true);
  // 24 no catalog lists: the table's own ISBN for it
  expect(line!.books[23]).toMatchObject({
    volumes: [70, 71, 72],
    isbn13: "9781421597072",
    listed: true,
  });
  expect(line!.books[22]).toMatchObject({
    volumes: [67, 68, 69],
    listed: false,
  });
  expect(line!.books[0]!.listed).toBe(true);
  // and with nothing found at all, the table's line is still there
  const [alone] = buildEditionLines("Naruto", [], 72);
  expect(alone).toMatchObject({ key: "3in1", label: "3-in-1" });
  expect(alone!.books).toHaveLength(24);
});

test("an edition still coming out is never vouched for", () => {
  // Vagabond's Definitive: 13 planned, the catalogs list what's out
  const found = [1, 2].map((n) =>
    doc(`Vagabond Definitive Edition, Vol. ${n}`, isbn()),
  );
  const line = buildEditionLines("Vagabond", found, 37).find(
    (l) => l.key === "definitive",
  )!;
  expect(line.books.some((book) => book.sure)).toBe(false);
  // nothing found: no line is made up for it
  expect(buildEditionLines("Vagabond", [], 37)).toEqual([]);
});

test("two editions that start with the same volumes both stay", () => {
  const lines = buildEditionLines(
    "Vagabond",
    [
      doc("Vagabond (VIZBIG Edition), Vol. 1", isbn()),
      doc("Vagabond (VIZBIG Edition), Vol. 2", isbn()),
      doc("Vagabond Definitive Edition, Vol. 1", isbn()),
      doc("Vagabond Definitive Edition, Vol. 2", isbn()),
    ],
    37,
  );
  expect(lines.map((l) => l.key).sort()).toEqual(["definitive", "vizbig"]);
});

test("books a catalog filed as a 2-in-1 are the table's Black Edition", () => {
  // Open Library titles them "Death Note #1-2"
  const lines = buildEditionLines(
    "Death Note",
    [doc("Death Note #1-2", isbn()), doc("Death Note #3-4", isbn())],
    12,
  );
  expect(lines.map((l) => l.label)).toEqual(["Black Edition"]);
  expect(lines[0]!.books).toHaveLength(6);
  // and they keep their ISBNs
  expect(lines[0]!.books[0]!.listed).toBe(true);
  expect(lines[0]!.books[5]).toMatchObject({ volumes: [11, 12], sure: true });
});

test("a short last book sold under another name is that edition's last book", () => {
  // VIZ calls Bleach's 25th 3-in-1 a "2-in-1 Edition"
  const lines = buildEditionLines(
    "Bleach",
    [
      doc("Bleach (3-in-1 Edition), Vol. 1: Includes vols. 1, 2 & 3", isbn()),
      doc("Bleach (3-in-1 Edition), Vol. 2: Includes vols. 4, 5 & 6", isbn()),
      doc("Bleach (2-in-1 Edition), Vol. 25: Includes vols. 73 & 74", isbn()),
    ],
    74,
  );
  expect(lines.map((l) => l.key)).toEqual(["3in1"]);
  expect(lines[0]!.books).toHaveLength(25);
  expect(lines[0]!.books[24]).toMatchObject({
    volumes: [73, 74],
    listed: true,
  });
});

test("the table caps an edition at the books it has", () => {
  // a catalog's stray record for a twelfth Ultimate Edition: there are six
  const lines = buildEditionLines(
    "Fruits Basket",
    [1, 2, 12].map((n) =>
      doc(`Fruits Basket Ultimate Edition Volume ${n}`, isbn()),
    ),
    23,
  );
  const ultimate = lines.find((l) => l.key === "ultimate")!;
  expect(ultimate.books).toHaveLength(6);
  expect(ultimate.books[5]!.volumes).toEqual([11, 12]);
});

test("two editions of the table's that start alike are both kept", () => {
  // Rurouni Kenshin's 3-in-1 and its VIZBIG: nine books each, 1 to 3 first
  const lines = buildEditionLines("Rurouni Kenshin", [], 28);
  expect(lines.map((l) => l.key).sort()).toEqual(["3in1", "vizbig"]);
  // the ninth of each holds the last four
  for (const line of lines)
    expect(line.books[8]!.volumes).toEqual([25, 26, 27, 28]);
});

const store = (title: string, isbn13: string) => ({
  title,
  isbn13,
  fromStore: true,
});

test("a book with the newer 979-8 ISBN is a publisher's book too", () => {
  // Seven Seas' later Tokyo Revengers omnibuses, as a store lists them
  const lines = buildEditionLines(
    "Tokyo Revengers",
    [
      doc("Tokyo Revengers (Omnibus) Vol. 1-2", "9781638585718"),
      store("Tokyo Revengers (Omnibus) Vol. 23-24", "9798888438626"),
      store("Tokyo Revengers (Omnibus) Vol. 29-31", "9798891604858"),
    ],
    31,
  );
  const [line] = lines;
  expect(line!.books).toHaveLength(15);
  expect(line!.books[11]).toMatchObject({ volumes: [23, 24], listed: true });
  // the last holds three, and is the fifteenth
  expect(line!.books[14]).toMatchObject({
    volumes: [29, 30, 31],
    isbn13: "9798891604858",
    listed: true,
  });
});

test("a 979-8 book nobody vouches for is not taken", () => {
  // the prefix print-on-demand bundles share: no store, no known publisher
  const lines = buildEditionLines(
    "Hellsing",
    [
      doc("Hellsing Deluxe Volume 1", "9798888888881"),
      doc("Hellsing Deluxe Volume 2", "9798888888882"),
    ],
    10,
  );
  // the table's line is there, but neither book is "listed" from these
  expect(lines[0]!.books.some((book) => book.listed)).toBe(false);
  // with a manga publisher's name on it, it is
  const named = buildEditionLines(
    "Hellsing",
    [
      {
        title: "Hellsing Deluxe Volume 1",
        isbn13: "9798888888881",
        publishers: ["Dark Horse Comics"],
      },
    ],
    10,
  );
  expect(named[0]!.books[0]!.listed).toBe(true);
});

test("past the last book found, no partial book is guessed: Vagabond has 12 VIZBIGs and vol. 37 alone", () => {
  const docs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((b) =>
    doc(`Vagabond VIZBIG Edition, Vol. ${b}`, isbn()),
  );
  const [line] = buildEditionLines("Vagabond", docs, 37);
  expect(line!.books).toHaveLength(12);
  expect(line!.books.at(-1)).toMatchObject({
    number: 12,
    volumes: [34, 35, 36],
    listed: true,
  });
});

test("past the last book found, full books are still worked out, and a short last one is not", () => {
  // a made-up series, so the hand-kept table has nothing to say
  const [line] = buildEditionLines(
    "Harbor Lights",
    [
      doc(
        "Harbor Lights (3-in-1 Edition), Vol. 1: Includes vols. 1, 2 & 3",
        isbn(),
      ),
      doc(
        "Harbor Lights (3-in-1 Edition), Vol. 2: Includes vols. 4, 5 & 6",
        isbn(),
      ),
    ],
    74,
  );
  // 24 books of three reach 72: book 25 would hold only 73 and 74
  expect(line!.books).toHaveLength(24);
  expect(line!.books.at(-1)).toMatchObject({
    number: 24,
    volumes: [70, 71, 72],
    listed: false,
  });
});

test("a short last book the catalog lists stays", () => {
  const docs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((b) =>
    doc(`Vagabond VIZBIG Edition, Vol. ${b}`, isbn()),
  );
  const [line] = buildEditionLines("Vagabond", docs, 37);
  expect(line!.books).toHaveLength(13);
  expect(line!.books.at(-1)).toMatchObject({ volumes: [37], listed: true });
});

test("several of a line's books sold together are never one of its books", () => {
  // every Deluxe book but the eleventh, and a bundle of the first eleven
  const real = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14].map((b) =>
    doc(`Berserk Deluxe Volume ${b}`, isbn()),
  );
  const bundle = doc("Berserk Deluxe Books 1-11", "9781338727807");
  const [line] = buildEditionLines("Berserk", [...real, bundle], 41);
  const eleventh = line!.books.find((b) => b.number === 11);
  // the eleventh is known of (the table has it) but has no book of its own
  expect(eleventh?.isbn13 ?? null).toBeNull();
  expect(line!.books.some((b) => b.isbn13 === bundle.isbn13)).toBe(false);
  // with the real one found too, it's the real one
  const eleven = doc("Berserk Deluxe Volume 11", "9781506727554");
  const [whole] = buildEditionLines("Berserk", [...real, bundle, eleven], 41);
  expect(whole!.books.find((b) => b.number === 11)).toMatchObject({
    isbn13: eleven.isbn13,
    listed: true,
  });
});

test("a bundle saved as a book before the rule knew it loses its ISBN, not its place", () => {
  const saved = [
    {
      key: "deluxe",
      kind: "deluxe",
      label: "Deluxe",
      books: [
        {
          number: 10,
          volumes: [28, 29, 30],
          isbn13: "9781506727547",
          title: "Berserk Deluxe Volume 10",
          listed: true,
        },
        {
          number: 11,
          volumes: [31, 32, 33],
          isbn13: "9781338727807",
          title: "Berserk Deluxe Books 1-11",
          listed: true,
          sure: true,
        },
      ],
    },
  ] as unknown as EditionLine[];
  const [line] = withoutBundles(saved);
  expect(line!.books[0]).toMatchObject({
    isbn13: "9781506727547",
    listed: true,
  });
  expect(line!.books[1]).toMatchObject({
    number: 11,
    volumes: [31, 32, 33],
    isbn13: null,
    title: null,
    listed: false,
  });
});

test("Naruto 3-in-1 21, 22 and 24: the table's ISBNs, whatever Open Library calls them", () => {
  const [line] = buildEditionLines(
    "Naruto",
    [doc("Naruto #58-60", "9781421591155", 600)],
    72,
  );
  const isbnOf = (n: number) => line!.books[n - 1]!.isbn13;
  expect([isbnOf(21), isbnOf(22), isbnOf(24)]).toEqual([
    "9781421591162",
    "9781421597058",
    "9781421597072",
  ]);
  expect(isbnOf(20)).toBe("9781421591155");
});

test("Dragon Ball: the VIZBIG and the 3-in-1 stay two lines, each with its own books", () => {
  const lines = buildEditionLines(
    "Dragon Ball",
    [
      // as the catalogs have them: a VIZBIG Open Library calls a 3-in-1
      doc(
        "Dragonball 3-in-1 Edition 3: Includes vols. 7, 8 & 9",
        "9781421520612",
      ),
      doc("Dragon Ball (3-in-1 Edition), Vol. 1", "9781421555645", 600),
      doc("Dragon Ball (3-in-1 Edition), Vol. 2", "9781421555652", 600),
      doc("Dragon Ball, Vol. 2 (VIZBIG Edition)", "9781421520605"),
    ],
    16,
  );
  const vizbig = lines.find((l) => l.key === "vizbig")!;
  const three = lines.find((l) => l.key === "3in1")!;
  expect(vizbig.books.map((b) => b.isbn13)).toEqual([
    "9781421520599",
    "9781421520605",
    "9781421520612",
    "9781421520629",
    "9781421520636",
  ]);
  // past the 16 singles: the 3-in-1 runs to vol. 42
  expect(three.books).toHaveLength(14);
  expect(three.books[13]).toMatchObject({
    volumes: [40, 41, 42],
    isbn13: "9781421582122",
  });
  expect(three.books[0]!.isbn13).toBe("9781421555645");
  // no ISBN in two places
  const all = lines.flatMap((l) => l.books.flatMap((b) => b.isbn13 ?? []));
  expect(new Set(all).size).toBe(all.length);
});

test("a seeded ISBN a catalog filed under another line leaves that book unlisted", () => {
  // Open Library's "Dragonball 3-in-1 Edition 3" is VIZBIG 3's ISBN
  const lines = buildEditionLines(
    "Dragon Ball",
    [doc("Dragon Ball (3-in-1 Edition), Vol. 3", "9781421520612", 600)],
    16,
  );
  const three = lines.find((l) => l.key === "3in1")!;
  expect(three.books[2]!.isbn13).toBe("9781421555669");
  const where = lines.flatMap((l) =>
    l.books.filter((b) => b.isbn13 === "9781421520612").map(() => l.key),
  );
  expect(where).toEqual(["vizbig"]);
});

test("Ouran has no 3-in-1: VIZ never printed one", () => {
  expect(buildEditionLines("Ouran High School Host Club", [], 18)).toEqual([]);
});

test("a library rebind's ISBN is the publisher's own book: Cardcaptor Sakura's first omnibus", () => {
  const lines = buildEditionLines(
    "Cardcaptor Sakura",
    [
      doc("Cardcaptor Sakura Omnibus 1", "9781451713114", 576),
      doc("Cardcaptor Sakura Omnibus 2", "9781595825919", 576),
    ],
    12,
  );
  const isbns = lines.flatMap((l) => l.books.flatMap((b) => b.isbn13 ?? []));
  expect(isbns).toContain("9781595825223");
  expect(isbns).not.toContain("9781451713114");
});

test("Rurouni Kenshin: the 3-in-1 books are the table's, apart from the VIZBIG ones", () => {
  const lines = buildEditionLines(
    "Rurouni Kenshin",
    [doc("Rurouni Kenshin, Vol. 1 (VIZBIG Edition)", "9781421520735")],
    28,
  );
  const three = lines.find((l) => l.key === "3in1")!;
  expect(three.books.map((b) => b.isbn13?.slice(-4))).toEqual([
    "2459",
    "2466",
    "2473",
    "2480",
    "2497",
    "2503",
    "2510",
    "2527",
    "2534",
  ]);
  expect(three.books[8]!.volumes).toEqual([25, 26, 27, 28]);
  expect(lines.find((l) => l.key === "vizbig")!.books[0]!.isbn13).toBe(
    "9781421520735",
  );
});

test("Yu-Gi-Oh! and Evangelion: the 3-in-1 line's short last book, never a 2-in-1 line of books never printed", () => {
  const ygo = buildEditionLines(
    "Yu-Gi-Oh!",
    [
      doc(
        "Yu-Gi-Oh! (3-in-1 Edition), Vol. 1: Includes Vols. 1, 2 & 3",
        "9781421579245",
      ),
      doc(
        "Yu-Gi-Oh! (3-in-1 Edition), Vol. 12: Includes Vols. 34, 35 & 36",
        "9781421579351",
      ),
      doc(
        "Yu-Gi-Oh! (2-in-1 Edition), Vol. 13: Includes Vols. 37 & 38",
        "9781421579368",
      ),
    ],
    38,
  );
  expect(ygo.map((l) => l.key)).toEqual(["3in1"]);
  expect(ygo[0]!.books[12]).toMatchObject({
    volumes: [37, 38],
    isbn13: "9781421579368",
    listed: true,
  });
  const nge = buildEditionLines(
    "Neon Genesis Evangelion",
    [
      doc(
        "Neon Genesis Evangelion 3-in-1 Edition, Vol. 1: Includes vols. 1, 2 & 3",
        "9781421550794",
      ),
      doc(
        "Neon Genesis Evangelion 2-in-1 Edition, Vol. 5: Includes vols. 13 & 14",
        "9781421586540",
      ),
    ],
    14,
  );
  expect(nge.map((l) => l.key)).toEqual(["3in1"]);
  expect(nge[0]!.books[4]).toMatchObject({
    volumes: [13, 14],
    isbn13: "9781421586540",
  });
});

test("Tomo-chan's third omnibus holds 7 and 8; Cardcaptor Sakura's Collector's 8 and 9 are named as the edition's", () => {
  const [tomo] = buildEditionLines(
    "Tomo-chan is a Girl!",
    [doc("Tomo-chan is a Girl! Omnibus (Vols. 1-3)", "9798888439784")],
    8,
  );
  expect(tomo!.books[2]).toMatchObject({
    volumes: [7, 8],
    isbn13: "9798893733945",
    listed: true,
  });
  const collectors = buildEditionLines("Cardcaptor Sakura", [], 12).find(
    (l) => l.key === "collectors",
  )!;
  expect(collectors.books[7]).toMatchObject({
    isbn13: "9781632368805",
    title: "Cardcaptor Sakura Collector's Edition 8",
  });
});

test("Rurouni Kenshin's ninth 3-in-1, read as a 4-in-1, leaves no 4-in-1 line of blank books", () => {
  const lines = buildEditionLines(
    "Rurouni Kenshin",
    [
      doc("Rurouni Kenshin, Vol. 1 (VIZBIG Edition)", "9781421520735"),
      doc(
        "Rurouni Kenshin (4-in-1 Edition), Vol. 9: Includes Vols. 25, 26, 27 & 28",
        "9781421592534",
      ),
    ],
    28,
  );
  expect(lines.map((l) => l.key).sort()).toEqual(["3in1", "vizbig"]);
  expect(lines.find((l) => l.key === "3in1")!.books[8]!.isbn13).toBe(
    "9781421592534",
  );
});

test("a series' own books make its line, the 979-8 ones too", () => {
  // Booty Royale: eight 2-in-1 books, the last two with the newer prefix.
  // Its line stopped at book 6 while those two were nobody's to vouch for
  const isbns = [
    "9781648274916",
    "9781648274954",
    "9781648275074",
    "9781638583240",
    "9781638587385",
    "9781685795030",
    "9798888430545",
    "9798888434109",
  ];
  const name = "Booty Royale: Never Go Down Without a Fight!";
  const volumes = Array.from({ length: 16 }, (_, i) => {
    const book = Math.floor(i / 2) + 1;
    return {
      volume: i + 1,
      title: `${name}, Book ${book}`,
      isbn13: isbns[book - 1]!,
      inBook: { book, from: book * 2 - 1, to: book * 2 },
    };
  }) as unknown as Parameters<typeof docsFromVolumes>[1];
  const docs = docsFromVolumes(name, volumes);
  // one record a book, not one a volume
  expect(docs).toHaveLength(8);
  const [line] = buildEditionLines(name, docs, 16);
  expect(line!.books.map((b) => b.isbn13)).toEqual(isbns);
  expect(line!.books.every((b) => b.listed)).toBe(true);
  // (without the vouching the last two are worked out, not listed)
  const bare = docs.map(({ title, isbn13 }) => ({ title, isbn13 }));
  const [short] = buildEditionLines(name, bare, 16);
  expect(short!.books.filter((b) => b.listed)).toHaveLength(6);
});

describe("a line saved before the series' own books were vouched for", () => {
  const row = (isbn13: string, book: number | null = 1) => ({
    isbn13,
    ...(book ? { inBook: { book, from: book * 2 - 1, to: book * 2 } } : {}),
  });
  const lines = [
    { books: [{ isbn13: "9781648274916" }, { isbn13: null }] },
  ] as Parameters<typeof missesOwnBooks>[1];
  const before = OWN_BOOKS_FROM - 1;
  const own = [row("9781648274916"), row("9798888430545", 2)];

  test("is built again when it lacks a 979-8 book of the series' own", () => {
    expect(missesOwnBooks(before, lines, own)).toBe(true);
    // no lines at all: an all-979-8 series had none
    expect(missesOwnBooks(before, [], [row("9798888430545")])).toBe(true);
  });

  test("once only: a save past that moment is never asked again", () => {
    expect(missesOwnBooks(OWN_BOOKS_FROM, lines, own)).toBe(false);
    expect(missesOwnBooks(OWN_BOOKS_FROM + 1, [], own)).toBe(false);
  });

  test("not for a line that has them, an older prefix, or singles", () => {
    const whole = [
      { books: [{ isbn13: "9781648274916" }, { isbn13: " 9798888430545" }] },
    ] as Parameters<typeof missesOwnBooks>[1];
    expect(missesOwnBooks(before, whole, own)).toBe(false);
    // a 978 book the line lacks was never the trouble
    expect(missesOwnBooks(before, lines, [row("9781648274954", 2)])).toBe(
      false,
    );
    // a single volume with the newer prefix is no book of a line
    expect(missesOwnBooks(before, lines, [row("9798888430545", null)])).toBe(
      false,
    );
    expect(missesOwnBooks(before, lines, [])).toBe(false);
  });

  test("the moment is already past", () => {
    expect(OWN_BOOKS_FROM).toBeLessThan(Date.now());
  });
});

test("a build is no worse than what's kept when every line has as many listed books", () => {
  const line = (key: string, listed: number, unlisted = 0) =>
    ({
      key,
      books: Array.from({ length: listed + unlisted }, (_, i) => ({
        listed: i < listed,
      })),
    }) as Parameters<typeof noWorseThan>[0][number];
  expect(noWorseThan([line("2in1", 8)], [line("2in1", 6, 2)])).toBe(true);
  expect(
    noWorseThan([line("2in1", 8), line("deluxe", 3)], [line("2in1", 6)]),
  ).toBe(true);
  // a line gone, or a book of one
  expect(
    noWorseThan([line("2in1", 8)], [line("2in1", 6), line("deluxe", 9)]),
  ).toBe(false);
  expect(
    noWorseThan(
      [line("2in1", 8), line("deluxe", 8, 1)],
      [line("2in1", 6), line("deluxe", 9)],
    ),
  ).toBe(false);
  expect(noWorseThan([], [])).toBe(true);
});
