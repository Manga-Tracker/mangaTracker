import { expect, test } from "vitest";
import { bookPrice, titleRoom, volumePrice } from "./detailsWords";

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

test("a long title asks for the room of two lines; a short one for none of its own", () => {
  expect(titleRoom("Berserk")).toBeNull();
  expect(titleRoom("Jujutsu Kaisen")).toBeNull();
  expect(titleRoom("Fullmetal Alchemist")).toBeNull();
  expect(titleRoom("Frieren: Beyond Journey's End")).toBe("24rem");
  expect(titleRoom("Booty Royale: Never Go Down Without a Fight!")).toBe(
    "37rem",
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
