// The scanner's answer before anything is saved (client lib/scanCheck.ts)
import type { OwnedBook } from "../../../../client/src/lib/books.js";
import {
  canAdd,
  verdictOf,
  verdictWords,
} from "../../../../client/src/lib/scanCheck.js";

const book = (volumes: number[], edition: string | null = null) => ({
  isbn13: "9781421549293",
  volumes,
  edition,
});
const shelf = (ownedList: number[], orderedList: number[] = []) => ({
  volumesOwned: ownedList.at(-1) ?? null,
  ownedList,
  orderedList,
});
let id = 0;
const owned = (
  volumes: number[],
  more: Partial<OwnedBook> = {},
): OwnedBook => ({
  id: ++id,
  isbn13: `97800000000${String(id).padStart(2, "0")}`,
  edition: volumes.length > 1 ? "omnibus" : "single",
  number: volumes.length > 1 ? 11 : volumes[0]!,
  title: null,
  volumes,
  label: volumes.length > 1 ? "VIZBIG" : null,
  ...more,
});
type Args = Parameters<typeof verdictOf>;
const says = (
  b: Args[0],
  e: Args[1],
  books: OwnedBook[] = [],
  toBuy = false,
) => {
  const verdict = verdictOf(b, e, books);
  const { title, line } = verdictWords(verdict, "Vagabond", toBuy);
  return [title, line, canAdd(verdict)];
};

test("a volume they have, however it got there", () => {
  const yours = ["Already yours", "You have 3 volumes of Vagabond.", false];
  // ticked by hand, recorded by its own barcode, or another printing of it
  expect(says(book([2]), shelf([1, 2, 3]))).toEqual(yours);
  expect(
    says(book([2]), shelf([1, 2, 3]), [
      owned([2], { isbn13: "9781421549293" }),
    ]),
  ).toEqual(yours);
  expect(says(book([2]), shelf([1, 2, 3]), [owned([2])])).toEqual(yours);
  // "up to 3", with no list
  expect(says(book([2]), { volumesOwned: 3 })).toEqual(yours);
  expect(says(book([1]), shelf([1]))[1]).toBe("You have 1 volume of Vagabond.");
});

test("a volume they don't", () => {
  expect(says(book([9]), shelf([1, 2]))).toEqual([
    "Not on your shelf",
    "You have 2 other volumes of Vagabond.",
    true,
  ]);
  expect(says(book([9]), null)[1]).toBe(
    "This would be your first volume of Vagabond.",
  );
  expect(
    verdictWords(
      verdictOf(book([9]), null),
      "I Got a Cheat Skill in Another World and Became Unrivaled",
    ).line,
  ).toBe("This would be your first volume of this series.");
  expect(says(book([9]), shelf([]))[1]).toBe(
    "This would be your first volume of Vagabond.",
  );
  expect(says(book([9]), shelf([1]), [], true)[1]).toBe(
    "It's on your To buy list.",
  );
});

test("part of a book holding several", () => {
  expect(says(book([31, 32, 33], "VIZBIG"), shelf([31, 32]))).toEqual([
    "You have 2 of these 3",
    "You're missing vol. 33.",
    true,
  ]);
  expect(says(book([31, 32, 33], "VIZBIG"), shelf([31], [32, 33]))[1]).toBe(
    "Vols. 32–33 are on the way.",
  );
});

test("all of it, in other books: said, and no double is offered", () => {
  const all = shelf([31, 32, 33]);
  const singles = [owned([31]), owned([32]), owned([33])];
  expect(says(book([31, 32, 33], "VIZBIG"), all, singles)).toEqual([
    "You have all 3",
    "You have them in other books.",
    false,
  ]);
  expect(
    says(book([31, 32, 33], "Definitive"), all, [owned([31, 32, 33])]),
  ).toEqual(["You have all 3", "They're in your VIZBIG 11.", false]);
  expect(says(book([32]), all, [owned([31, 32, 33])])).toEqual([
    "Already yours",
    "It's inside your VIZBIG 11.",
    false,
  ]);
});

test("never called another book when it may be this one", () => {
  const all = shelf([31, 32, 33]);
  // recorded by an import, with no barcode
  expect(
    says(book([31, 32, 33], "VIZBIG"), all, [
      owned([31, 32, 33], { isbn13: null }),
    ])[0],
  ).toBe("Already yours");
  // one of the three only ticked by hand
  expect(
    says(book([31, 32, 33], "VIZBIG"), all, [owned([31]), owned([32])])[0],
  ).toBe("Already yours");
});

test("on its way only when all of it is", () => {
  expect(says(book([4]), shelf([1], [4]))).toEqual([
    "On its way",
    "You marked this one as ordered.",
    false,
  ]);
  expect(says(book([4, 5, 6], "3-in-1"), shelf([1], [4]))[0]).toBe(
    "Not on your shelf",
  );
});
