import { expect, test } from "vitest";
import { bookPrice, isLongTitle, volumePrice } from "./detailsWords";

test("a ticket shows the new price, else the used one, else a nudge", () => {
  expect(volumePrice({ knownPriceCents: 999, usedCents: 500 })).toBe("$9.99");
  expect(volumePrice({ knownPriceCents: null, usedCents: 5998 })).toBe(
    "$59.98",
  );
  expect(volumePrice({ knownPriceCents: null, usedCents: null })).toBe(
    "check price",
  );
  expect(volumePrice({ knownPriceCents: null })).toBe("check price");
});

test("a title too long for two lines beside the spines is a long one", () => {
  expect(isLongTitle("Berserk")).toBe(false);
  expect(isLongTitle("Fullmetal Alchemist")).toBe(false);
  expect(isLongTitle("  Delicious in Dungeon  ")).toBe(false);
  // the last that stays beside the spines, and the first that doesn't
  expect(isLongTitle("Delicious in Dungeon!!")).toBe(false);
  expect(isLongTitle("x".repeat(22))).toBe(false);
  expect(isLongTitle("x".repeat(23))).toBe(true);
  expect(isLongTitle("Neon Genesis Evangelion")).toBe(true);
  expect(isLongTitle("Frieren: Beyond Journey's End")).toBe(true);
  expect(isLongTitle("Booty Royale: Never Go Down Without a Fight!")).toBe(
    true,
  );
});

test("a price of nothing is still the new price, not a reason to show the used one", () => {
  expect(volumePrice({ knownPriceCents: 0, usedCents: 500 })).toBe("$0.00");
});

test("an edition's book with no ISBN and no price says to find it", () => {
  expect(bookPrice({ isbn13: null })).toBe("find it");
  expect(bookPrice({ isbn13: null, knownPriceCents: 1299 })).toBe("$12.99");
  expect(bookPrice({ isbn13: "9781648274916", usedCents: 5998 })).toBe(
    "$59.98",
  );
  expect(bookPrice({ isbn13: "9781648274916" })).toBe("check price");
});
