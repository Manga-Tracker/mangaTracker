// Release days from the two slower sources (prices/volumeDays.ts): Open
// Library's written dates kept as their month, and PRH's answer read as a day
import { monthOf } from "../../prices/volumeDays.js";
import { penguinDay } from "../../prices/sources/penguin.js";

test("Open Library's dates, as it writes them, are kept to the month", () => {
  expect(monthOf("Jul 23, 2024")).toBe("2024-07");
  expect(monthOf("July 2024")).toBe("2024-07");
  expect(monthOf("23 Sept. 2024")).toBe("2024-09");
  expect(monthOf("May 5, 2020")).toBe("2020-05");
  expect(monthOf("2024-07-23")).toBe("2024-07");
  expect(monthOf("2022-11")).toBe("2022-11");
});

test("a year alone, or no month, is no date", () => {
  expect(monthOf("2025")).toBeNull();
  expect(monthOf("Marvel 2024")).toBeNull();
  expect(monthOf("2024-13-01")).toBeNull();
  expect(monthOf("")).toBeNull();
  expect(monthOf(null)).toBeNull();
});

test("PRH's on-sale day, from its answer (Berserk 42, 2026-12-06)", () => {
  expect(penguinDay({ data: { titles: [{ onsale: "2025-03-18" }] } })).toBe(
    "2025-03-18",
  );
  expect(penguinDay({ data: { titles: [] } })).toBeNull();
  expect(penguinDay({ data: { titles: [{ onsale: "TBD" }] } })).toBeNull();
  expect(penguinDay({})).toBeNull();
});

test("books of publishers PRH doesn't sell are never asked of it", async () => {
  const { notPenguins } = await import("../../prices/volumeDays.js");
  // VIZ, Yen Press
  expect(notPenguins("9781974716463")).toBe(true);
  expect(notPenguins("9781975353612")).toBe(true);
  // Kodansha, Dark Horse
  expect(notPenguins("9798888773307")).toBe(false);
  expect(notPenguins("9781506711980")).toBe(false);
});
