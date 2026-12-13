// Edition books in a book import: the edition's words come off the series'
// name, so its books are counted, and the review list calls each book what
// the shelf will ("VIZBIG 11"), not only by its volumes
import {
  groupBooks,
  parseCsv,
  readBooks,
  withVolumes,
} from "../../../../client/src/lib/imports/bookImport.js";
import { editionLabelOf } from "../../../../client/src/lib/imports/bookEditions.js";
import { matchLine } from "../../../../client/src/pages/Import/importRowText.js";
import { EDITION_NAMES } from "../../util/shelf/editionNames.js";

const imported = (...titles: string[]) =>
  groupBooks(
    readBooks(
      parseCsv(
        [
          "Book Id,Title,Exclusive Shelf,Owned Copies,My Rating,Read Count,Bookshelves",
          ...titles.map((t, i) => `${i},"${t}",read,1,0,1,`),
        ].join("\n"),
      ),
      "goodreads",
    ),
  );
type Series = ReturnType<typeof imported>[number];
const line = (s: Series) =>
  matchLine(s, { name: s.title } as never, null, false);

// fix: "Definitive Edition" stayed in the name, so the series was never
// found to be Vagabond and none of its volumes were counted
test.each([
  ["Vagabond Definitive Edition, Vol. 2", "Vagabond", [4, 5, 6]],
  ["Vagabond (Definitive Edition), Vol. 2", "Vagabond", [4, 5, 6]],
  [
    "Attack on Titan: Colossal Edition, Vol. 2",
    "Attack on Titan",
    [6, 7, 8, 9, 10],
  ],
  ["Fairy Tail Master's Edition Vol. 1", "Fairy Tail", [1, 2, 3, 4, 5]],
  // the curly apostrophe stores write
  ["Fairy Tail Master’s Edition Vol. 1", "Fairy Tail", [1, 2, 3, 4, 5]],
  ["Fruits Basket Collector’s Edition, Vol. 2", "Fruits Basket", [3, 4]],
])("%s is %s", (title, series, volumes) => {
  const [found, ...others] = imported(title);
  expect(others).toEqual([]);
  expect(found).toMatchObject({ title: series, ownedList: volumes });
  expect(found!.omnibus).toBeUndefined();
});

test.each([
  ["Witch Hat Atelier: Grimoire Edition 1", "Witch Hat Atelier"],
  ["The Legend of Zelda: Legendary Edition, Vol. 1", "The Legend of Zelda"],
])("%s joins %s, and is asked about", (title, series) => {
  const [found] = imported(title);
  expect(found).toMatchObject({ title: series, omnibus: true });
});

test("one series in two editions is one row", () => {
  const found = imported(
    "Vagabond Definitive Edition, Vol. 1",
    "Vagabond (VIZBIG Edition), Vol. 2",
  );
  expect(found.map((s) => s.title)).toEqual(["Vagabond"]);
  expect(found[0]!.ownedList).toEqual([1, 2, 3, 4, 5, 6]);
});

test("a list of genres isn't a list of volumes", () => {
  expect(
    imported("Naruto, Vol. 3 (Shonen / Action / Adventure)")[0]!.ownedList,
  ).toEqual([3]);
});

test("the words stay in a name that only has them", () => {
  expect(imported("Legendary, Vol. 1")[0]!.title).toBe("Legendary");
  expect(imported("Grimoire of Zero, Vol. 1")[0]!.title).toBe(
    "Grimoire of Zero",
  );
});

describe("what a row says they own", () => {
  test.each([
    [["Vagabond (VIZBIG Edition), Vol. 11"], "Own VIZBIG 11 · vols. 31–33"],
    [
      [5, 6, 7].map((n) => `Vagabond (VIZBIG Edition), Vol. ${n}`),
      "Own VIZBIG 5–7 · vols. 13–21",
    ],
    [["Naruto (3-in-1 Edition), Vol. 4"], "Own 3-in-1 Book 4 · vols. 10–12"],
    [
      [1, 2, 4].map((n) => `Naruto (3-in-1 Edition), Vol. ${n}`),
      "Own 3-in-1 Books 1–2, 4 · vols. 1–6, 10–12",
    ],
    [
      [
        "Vagabond Definitive Edition, Vol. 1",
        "Vagabond VIZBIG Edition, Vol. 2",
      ],
      "Own Definitive 1, VIZBIG 2 · vols. 1–6",
    ],
    // two of them, one whose number nobody says: "Omnibus 5" isn't both
    [
      [
        "Tokyo Revengers (Omnibus) Vol. 9-10",
        "Tokyo Revengers (Omnibus) Vol. 29-31",
      ],
      "Own Omnibus · vols. 9–10, 29–31",
    ],
    // singles beside them are said too, never as if a book held them
    [
      ["Berserk Deluxe Volume 1", "Berserk, Vol. 4", "Berserk, Vol. 5"],
      "Own Deluxe 1 and vols. 4–5",
    ],
    // a long list of gaps is cut short, as on every other row
    [
      [
        "Berserk Deluxe Volume 1",
        ...[5, 7, 9, 11, 13, 15, 17, 19, 21, 23].map(
          (n) => `Berserk, Vol. ${n}`,
        ),
      ],
      "Own Deluxe 1 and vols. 5, 7, 9, 11, 13, 15, 17…",
    ],
    // plain volumes read as they did
    [["Slam Dunk, Vol. 30", "Slam Dunk, Vol. 31"], "Own vols. 30–31"],
    [["Slam Dunk, Vol. 1", "Slam Dunk, Vol. 2"], "Own up to vol. 2"],
  ])("%j", (titles, said) => {
    expect(imported(...titles).map(line)).toEqual([said]);
  });

  // its rows are volumes: "Definitive 1–6" would be six books
  test("their own backup is said by its volumes, whatever its name", () => {
    const found = groupBooks(
      readBooks(
        parseCsv(
          [
            "Title,Status,Chapter,Type,Volumes owned,Owned volumes,Rating,Genre,Notes",
            'Vagabond Definitive Edition,reading,1,Manga,6,"1-6",4,,',
          ].join("\n"),
        ),
        "csv",
      ),
    );
    expect(found.map((s) => [s.title, line(s)])).toEqual([
      ["Vagabond Definitive Edition", "Own up to vol. 6"],
    ]);
  });

  test("their own count, given with Edit, is said as they gave it", () => {
    const [s] = imported("Vagabond (VIZBIG Edition), Vol. 1");
    const edits = new Map([[s!.key, { volumes: 37 }]]);
    expect(line(withVolumes(s!, edits))).toBe("Own up to vol. 37");
  });
});

// the browser's list is a copy: a new edition on the server must be added
test("every edition is called what the server calls it", () => {
  const titles = [
    ...EDITION_NAMES.map((e) =>
      /edition$/i.test(e.label) ? e.label : `${e.label} Edition`,
    ),
    "Deluxe",
    "Complete Collection",
    "35th Anniversary Edition",
  ].map((words) => `Some Series ${words}, Vol. 2`);
  for (const title of titles)
    expect([title, editionLabelOf(title)]).toEqual([
      title,
      EDITION_NAMES.find((e) => e.words.test(title))?.label ?? null,
    ]);
});
