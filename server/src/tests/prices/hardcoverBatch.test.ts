// Covers wanted at the same moment are one Hardcover call, not one each
import { jest } from "@jest/globals";

const calls: string[][] = [];
jest.unstable_mockModule("../../prices/sources/hardcover.js", () => ({
  hardcoverEditionCovers: async (isbns: string[]) => {
    calls.push(isbns);
    return new Map(
      isbns.map((isbn) => [
        isbn,
        isbn === "none" ? null : { url: `https://h/${isbn}.jpg`, width: 400 },
      ]),
    );
  },
}));
const { hardcoverCoverSoon, forgetHardcoverBatch } =
  await import("../../prices/sources/hardcoverBatch.js");

beforeEach(() => {
  calls.length = 0;
  forgetHardcoverBatch();
});

test("covers asked for together are one call", async () => {
  const answers = await Promise.all(
    ["a", "b", "none", "a"].map((isbn) => hardcoverCoverSoon(isbn)),
  );
  expect(calls).toEqual([["a", "b", "none"]]);
  expect(answers.map((a) => a?.url ?? a)).toEqual([
    "https://h/a.jpg",
    "https://h/b.jpg",
    null,
    "https://h/a.jpg",
  ]);
});

test("an answer is remembered, so it isn't asked again", async () => {
  await hardcoverCoverSoon("a");
  await hardcoverCoverSoon("a");
  expect(calls).toEqual([["a"]]);
});
