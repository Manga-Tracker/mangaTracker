// Which volumes a book holds is read in two places, the scanner (server) and
// the import (browser). Both go by the title's own words first, and agree
import { newBook } from "../../../../client/src/lib/books.js";
import {
  parseCsv,
  readBooks,
} from "../../../../client/src/lib/imports/bookImport.js";
import { omnibusVolumes, seriesName } from "../../prices/stores/match.js";
import { titleVolume } from "../../prices/volumeNames.js";
import { bookNumberIn, editionVolumes } from "../../util/shelf/editions.js";

const imported = (title: string) => {
  const [book] = readBooks(
    parseCsv(`Book Id,Title,Exclusive Shelf,Owned Copies\n1,"${title}",read,1`),
    "goodreads",
  );
  return book!.holds ?? [book!.volume];
};
// as the scan has it (prices/scanService.ts): said, else the table, else one
const scanned = (title: string) => {
  const stated = omnibusVolumes(title);
  return stated?.length
    ? stated
    : (editionVolumes(seriesName(title), title, titleVolume(title)) ?? [
        titleVolume(title),
      ]);
};

test.each([
  // fix: the table took "9" for the ninth omnibus, and said 17 and 18
  ["Tokyo Revengers (Omnibus) Vol. 9-10", [9, 10]],
  ["Tokyo Revengers (Omnibus) Vol. 15-16", [15, 16]],
  ["Tokyo Revengers (Omnibus) Vol. 29-31", [29, 30, 31]],
  // fix: the import dropped the last volume after ", &"
  [
    "Haikyu!! (3-in-1 Edition), Vol. 9: Includes vols. 25, 26, & 27",
    [25, 26, 27],
  ],
  ["Bleach (3-in-1 Edition), Vol. 5: Includes vols. 13, 14 & 15", [13, 14, 15]],
  // fix: the import took a list of the volumes' titles for one volume
  [
    "One Piece, Vol. 5 (It's All Right!!! / Instinct / Straight Ahead!!!)",
    [13, 14, 15],
  ],
  // fix: the scan took the kind of book for two volumes' titles
  [
    "Grandmaster of Demonic Cultivation: Mo Dao Zu Shi (The Comic / Manhua) Vol. 6",
    [6],
  ],
  // words for what it is are no volumes' titles
  ["Naruto, Vol. 2 (Manga / Manhwa / Webtoon)", [2]],
  // an edition that counts by its books still goes by the table
  ["Berserk Deluxe Volume 6", [16, 17, 18]],
  ["Vagabond Definitive Edition, Vol. 2", [4, 5, 6]],
  ["Fullmetal Alchemist: Fullmetal Edition, Vol. 2", [2, 3]],
  ["Slam Dunk, Vol. 31", [31]],
])("%s", (title, volumes) => {
  expect(scanned(title)).toEqual(volumes);
  expect(imported(title)).toEqual(volumes);
});

test("a book's number is its place in the edition, never a volume's", () => {
  const number = (series: string, title: string) =>
    bookNumberIn(series, title, titleVolume(title), omnibusVolumes(title));
  // fix: "Omnibus 15"
  const revengers = "Tokyo Revengers (Omnibus) Vol.";
  expect(number("Tokyo Revengers", `${revengers} 15-16`)).toBe(8);
  expect(number("Tokyo Revengers", `${revengers} 29-31`)).toBe(15);
  expect(number("Blue Lock", "Blue Lock Omnibus 6 (Vol. 16-18)")).toBe(6);
  // fix: "Omnibus 16": the ones before it hold three, this one two, and its
  // own number is there to read
  for (const [title, book] of [
    ["Attack on Titan Omnibus 11 (Vol. 31-32)", 11],
    ["Attack on Titan Omnibus 12 (Vol. 33-34)", 12],
    ["The Seven Deadly Sins Omnibus 14 (Vol. 40-41)", 14],
    ["SHAMAN KING Omnibus 12 (Vol. 34-35)", 12],
  ] as const) {
    expect(number(seriesName(title), title)).toBe(book);
    expect(newBook(title, omnibusVolumes(title)!).number).toBe(book);
  }
  // a run no even split explains: not said, rather than guessed
  expect(number("Some Series", "Some Series (Omnibus) Vol. 6-8")).toBeNull();
  // the book's own number stays
  expect(number("Berserk", "Berserk Deluxe Volume 2")).toBe(2);
  expect(
    number(
      "Fullmetal Alchemist",
      "Fullmetal Alchemist: Fullmetal Edition, Vol. 2",
    ),
  ).toBe(2);

  expect(newBook(`${revengers} 15-16`, [15, 16]).number).toBe(8);
  expect(newBook(`${revengers} 29-31`, [29, 30, 31]).number).toBeNull();
  expect(
    newBook("Fullmetal Alchemist: Fullmetal Edition, Vol. 2", [2, 3]).number,
  ).toBe(2);
});
