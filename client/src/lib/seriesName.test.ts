// the series a volume's page puts on the shelf ("+ Add to my to-read"): its
// title without the volume. A wrong name makes a shelf entry with no cover
// and no books (2026-12-24: "Booty Royale: …, Book")
import { expect, test } from "vitest";
import { seriesName } from "./prices";

test("a volume's title, without its volume", () => {
  expect(seriesName("Jujutsu Kaisen, Vol. 24 (Shonen Jump)")).toBe(
    "Jujutsu Kaisen",
  );
  expect(seriesName("One Piece, Volume 3")).toBe("One Piece");
  expect(seriesName("Berserk 12")).toBe("Berserk");
});

test('a book holding several volumes: the series, not "…, Book"', () => {
  expect(
    seriesName("Booty Royale: Never Go Down Without a Fight!, Book 6"),
  ).toBe("Booty Royale: Never Go Down Without a Fight!");
  expect(seriesName("Vinland Saga, Book 12")).toBe("Vinland Saga");
  expect(seriesName("Solanin, Book 1")).toBe("Solanin");
});

test('a name with "Book" in it keeps the word', () => {
  // (only ", Book N" after a comma is a book's number)
  expect(seriesName("The Jungle Book, Vol. 1")).toBe("The Jungle Book");
  expect(seriesName("My Comic Book 2")).toBe("My Comic Book");
  expect(seriesName("My Hero Academia: Team-Up Missions, Vol. 2")).toBe(
    "My Hero Academia: Team-Up Missions",
  );
});
