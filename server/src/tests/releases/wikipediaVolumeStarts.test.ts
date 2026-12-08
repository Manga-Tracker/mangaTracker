// Reading where each volume starts from a Wikipedia chapter list page
// (util/releases/wikipediaVolumeStarts.ts), in the ways those pages write it
import {
  pageMayBe,
  volumeStartsFromWikitext,
} from "../../util/releases/wikipediaVolumeStarts.js";

const volume = (n: number, chapterList: string) =>
  `{{Graphic novel list\n| VolumeNumber = ${n}\n| ChapterList = ${chapterList}\n}}`;

test("each volume's first chapter, written several ways", () => {
  const page = [
    "{{Graphic novel list/header\n| Language = Japanese\n}}",
    // a numbered list with no start begins at 1
    volume(1, "\n{{Numbered list\n|{{Nihongo|One}}\n}}"),
    volume(2, "\n{{Numbered list|start=8\n|{{Nihongo|Eight}}\n}}"),
    volume(3, "\n*17. {{Nihongo|Seventeen}}\n*18. Next"),
    volume(4, "*Mission: 26–30"),
    volume(5, "\n*Days 35: {{Nihongo|Showtime}}"),
    volume(6, '\n<li value="44">Forty-four</li>'),
  ].join("\n");
  expect(volumeStartsFromWikitext(page)).toEqual([
    { volume: 1, firstChapter: 1 },
    { volume: 2, firstChapter: 8 },
    { volume: 3, firstChapter: 17 },
    { volume: 4, firstChapter: 26 },
    { volume: 5, firstChapter: 35 },
    { volume: 6, firstChapter: 44 },
  ]);
});

test("a second table further down (a spin-off's) ends the list", () => {
  const page = [
    volume(1, "*1. One"),
    volume(2, "*6. Six"),
    // the spin-off starts again at vol. 1
    volume(1, "*1. Spin-off one"),
  ].join("\n");
  expect(volumeStartsFromWikitext(page)).toEqual([
    { volume: 1, firstChapter: 1 },
    { volume: 2, firstChapter: 6 },
  ]);
});

test("a page without volume tables has nothing", () => {
  expect(volumeStartsFromWikitext("Just an article about a manga.")).toEqual(
    [],
  );
});

// a series' own article can list its light novels first: the manga's table,
// under its "Manga" heading, is the one read ("I'm in Love with the
// Villainess": the novels' vol. 2 starts at chapter 4, the manga's at 6)
test("an article with novels first reads the Manga section's table", () => {
  const page = [
    "== Media ==",
    "=== Light novels ===",
    volume(1, "*Chapter 1: The Strange Commoner and Me"),
    volume(2, "*Chapter 4: The Courting Commoner and Me"),
    "=== Manga ===",
    volume(5, "\n* Chapter 21: Poesie Amour"),
    volume(6, "\n* Chapter 26: Summer Break Plans"),
    "==== Spin-off ====",
    volume(1, "*Chapter 1: Something else"),
    "=== Anime ===",
  ].join("\n");
  expect(volumeStartsFromWikitext(page)).toEqual([
    { volume: 5, firstChapter: 21 },
    { volume: 6, firstChapter: 26 },
  ]);
});

test("a Manga section with no table leaves the whole page to be read", () => {
  const page = [
    volume(1, "*1. One"),
    volume(2, "*6. Six"),
    "=== Manga ===",
    "Serialized in a magazine.",
  ].join("\n");
  expect(volumeStartsFromWikitext(page)).toEqual([
    { volume: 1, firstChapter: 1 },
    { volume: 2, firstChapter: 6 },
  ]);
});

// a page is the series' only when its title has the name's first word of four
// letters or more: "A Silent Voice" once matched "List of Berserk chapters"
// through its first word, "a"
test("a page is matched by a real word of the name, never by A, I or The", () => {
  expect(pageMayBe("A Silent Voice", "List of Berserk chapters")).toBe(false);
  expect(pageMayBe("A Silent Voice", "A Silent Voice (manga)")).toBe(true);
  expect(
    pageMayBe("Frieren: Beyond Journey's End", "List of Frieren chapters"),
  ).toBe(true);
  expect(pageMayBe("[Oshi no Ko]", "List of Oshi no Ko chapters")).toBe(true);
  expect(pageMayBe("[Oshi no Ko]", "List of Death Note chapters")).toBe(false);
  expect(
    pageMayBe(
      "I’m in Love with the Villainess",
      "I'm in Love with the Villainess",
    ),
  ).toBe(true);
});

test("a prose-only Manga section is skipped for the one with the table", () => {
  const page = [
    "== Production ==",
    "=== Manga ===",
    "The author drew it at night.",
    "== Media ==",
    "=== Light novels ===",
    volume(1, "*Chapter 1: Novel"),
    volume(2, "*Chapter 4: Novel"),
    "=== Manga ===",
    volume(1, "*1. One"),
    volume(2, "*6. Six"),
  ].join("\n");
  expect(volumeStartsFromWikitext(page)).toEqual([
    { volume: 1, firstChapter: 1 },
    { volume: 2, firstChapter: 6 },
  ]);
});
