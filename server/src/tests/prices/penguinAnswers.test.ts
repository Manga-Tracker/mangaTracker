// What PRH's answers are taken to say (prices/sources/penguin.ts): an
// answer is all of PRH's books only when every record it counts came back,
// and a book's page is used only when it is that book's. PRH is never
// called: fetch answers as PRH did on 2026-12-06.
import { jest } from "@jest/globals";
import config from "../../config/config.js";
import {
  penguinBooksOf,
  penguinPageOf,
  penguinTitlesOf,
} from "../../prices/sources/penguin.js";

const realFetch = global.fetch;
const realKey = config.PENGUIN_KEY;
beforeAll(() => {
  (config as { PENGUIN_KEY?: string }).PENGUIN_KEY = "test-key";
});
afterAll(() => {
  (config as { PENGUIN_KEY?: string }).PENGUIN_KEY = realKey;
});
afterEach(() => {
  global.fetch = realFetch;
});
const answering = (body: unknown) => {
  global.fetch = jest.fn(async () =>
    Response.json(body),
  ) as unknown as typeof fetch;
};

const record = (isbn: number, n: number) => ({
  isbn,
  title: `Witch Hat Atelier ${n}`,
  seriesNumber: n,
  onsale: "2025-01-14",
  format: { code: "TR" },
  imprint: { code: "KM", description: "Kodansha Comics" },
  graphicCategory: "Manga",
});

test("an answer is complete only when every record PRH counts came back", async () => {
  answering({ recordCount: 2, data: { titles: [record(9798888773307, 13)] } });
  expect((await penguinTitlesOf("EJM")).complete).toBe(false);
  expect(
    (await penguinBooksOf(["9798888773307", "9798888773314"])).complete,
  ).toBe(false);
  answering({
    recordCount: 2,
    data: { titles: [record(9798888773307, 13), record(9798888773314, 14)] },
  });
  expect((await penguinTitlesOf("EJM")).complete).toBe(true);
  const both = await penguinBooksOf(["9798888773307", "9798888773314"]);
  expect(both.complete).toBe(true);
  expect(both.titles.map((t) => t.isbn13)).toEqual([
    "9798888773307",
    "9798888773314",
  ]);
});

test("a batch asks for as many rows as ISBNs", async () => {
  answering({ recordCount: 0, data: { titles: [] } });
  await penguinBooksOf(["9798888773307", "9798888773314"]);
  const url = String((global.fetch as unknown as jest.Mock).mock.calls[0]![0]);
  expect(url).toContain("rows=2");
});

const page = (isbn: number) => ({
  data: {
    frontlistiestTitle: {
      isbn,
      keynote: "CROSSING PATHS. The true mastermind...",
      aboutTheBook: "Coco keeps learning.",
      positioning: "The series collecting volumes 1-3 in deluxe hardcover.",
      hasCoverImage: true,
      _links: [
        {
          rel: "icon",
          href: `https://images.penguinrandomhouse.com/cover/${isbn}`,
        },
      ],
    },
  },
});

test("a book's page is used only when it is that book's", async () => {
  answering(page(9798888773314));
  expect(await penguinPageOf("9798888773307")).toBeNull();
  answering(page(9798888773307));
  const own = await penguinPageOf("9798888773307");
  expect(own?.coverUrl).toBe(
    "https://images.penguinrandomhouse.com/cover/9798888773307",
  );
  expect(own?.description).toBe("CROSSING PATHS. The true mastermind...");
  // (the series' positioning isn't read for what the book holds)
  expect(own?.words).not.toContain("volumes 1-3");
});

test("a cover not on PRH's own image host isn't taken", async () => {
  const other = page(9798888773307);
  other.data.frontlistiestTitle._links[0]!.href = "https://example.com/c.jpg";
  answering(other);
  expect((await penguinPageOf("9798888773307"))?.coverUrl).toBeNull();
});
