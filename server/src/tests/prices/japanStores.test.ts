// A volume out in Japan: its ISBN from the National Diet Library's catalogue
// (prices/japan/japaneseIsbn.ts), its cover from MangaDex (releaseStatus.ts
// japanCoverOf), and the stores in Japan it's sold at (client
// lib/japanStores.ts)
import {
  bookFor,
  catalogBooks,
  volumeNumber,
} from "../../prices/japan/japaneseIsbn.js";
import { japanCoverOf } from "../../util/releases/releaseStatus.js";
import {
  isbn10Of,
  japanStores,
} from "../../../../client/src/lib/japanStores.js";

// a catalogue answer's item, as NDL Search sends it (cut to what's read)
const item = (o: {
  title: string;
  volume?: string;
  isbn?: string;
  ndc?: string;
  genre?: string;
  issued?: string;
  edition?: string;
  place?: string;
}) => `<item>
<title>${o.title}</title>
<dc:title>${o.title}</dc:title>
${o.volume ? `<dcndl:volume>${o.volume}</dcndl:volume>` : ""}
${o.place ? `<dcndl:publicationPlace>${o.place}</dcndl:publicationPlace>` : ""}
${o.issued ? `<dcterms:issued>${o.issued}</dcterms:issued>` : ""}
${o.edition ? `<dcndl:edition>${o.edition}</dcndl:edition>` : ""}
${o.isbn ? `<dc:identifier xsi:type="dcndl:ISBN">${o.isbn}</dc:identifier>` : ""}
${o.genre ? `<dcndl:genre>${o.genre}</dcndl:genre>` : ""}
${o.ndc ? `<dc:subject xsi:type="dcndl:NDC10">${o.ndc}</dc:subject>` : ""}
</item>`;
const answer = (...items: string[]) =>
  catalogBooks(`<rss><channel>${items.join("")}</channel></rss>`);

test("the series' own volume: not a fan book, a reprint or another number", () => {
  const books = answer(
    item({
      title: "呪術廻戦公式ファンブック",
      isbn: "978-4-08-882636-3",
      genre: "漫画",
    }),
    item({
      title: "呪術廻戦",
      volume: "10",
      isbn: "978-4-08-115294-0",
      genre: "漫画",
      issued: "2024.3",
      place: "JP",
    }),
    item({
      title: "呪術廻戦",
      volume: "10",
      isbn: "978-4-08-882274-7",
      genre: "漫画",
      issued: "2020.4",
      place: "JP",
    }),
    item({
      title: "呪術廻戦",
      volume: "11",
      isbn: "978-4-08-882296-9",
      genre: "漫画",
      place: "JP",
    }),
  );
  expect(bookFor(books, "呪術廻戦", 10)?.isbn13).toBe("9784088822747");
  expect(bookFor(books, "呪術廻戦", 12)).toBeNull();
});

test("a manga and the novel of one name are told apart", () => {
  const books = answer(
    item({
      title: "薬屋のひとりごと",
      volume: "15",
      isbn: "978-4-07-456728-7",
      ndc: "913.6",
      place: "JP",
    }),
    item({
      title: "薬屋のひとりごと",
      volume: "15",
      isbn: "978-4-7575-9769-3",
      ndc: "726.1",
      genre: "漫画",
      place: "JP",
    }),
    item({
      title: "薬屋のひとりごと : 猫猫の後宮謎解き手帳",
      volume: "15",
      isbn: "978-4-09-157692-7",
      ndc: "726.1",
      place: "JP",
    }),
    item({
      title: "Zapiski zielarki.",
      volume: "15",
      isbn: "9788384340820",
      place: "PL",
    }),
  );
  expect(bookFor(books, "薬屋のひとりごと", 15)?.isbn13).toBe("9784757597693");
  expect(bookFor(books, "薬屋のひとりごと", 15, true)?.isbn13).toBe(
    "9784074567287",
  );
  // AniList writes the subtitle in waves
  expect(
    bookFor(books, "薬屋のひとりごと～猫猫の後宮謎解き手帳～", 15)?.isbn13,
  ).toBe("9784091576927");
});

// a MangaDex cover's address, in the one shape our cover route fetches
const SERIES = "1044287a-73df-48d0-b0b2-5327f32dd651";
const md = (n: number) =>
  `https://uploads.mangadex.org/covers/${SERIES}/00000000-0000-4000-8000-${String(n).padStart(12, "0")}.jpg.256.jpg`;

test("a Japanese volume's cover: the Japanese edition's first", () => {
  const covers = [
    { volume: "30", cover: md(1), locale: "en" },
    { volume: "30", cover: md(2), locale: "ja" },
    { volume: "29", cover: md(3), locale: "ja" },
  ];
  expect(japanCoverOf(covers, 30)).toBe(md(2));
  expect(japanCoverOf(covers.slice(0, 1), 30)).toBe(md(1));
  expect(japanCoverOf(covers, 31)).toBeNull();
  expect(japanCoverOf(covers, null)).toBeNull();
});

test("only a cover our route fetches: never MangaDex's straight", () => {
  const gif = md(4).replace(".jpg.256.jpg", ".gif.256.jpg");
  expect(
    japanCoverOf([{ volume: "5", cover: gif, locale: "ja" }], 5),
  ).toBeNull();
  expect(
    japanCoverOf([{ volume: "5", cover: "https://example.com/5.jpg" }], 5),
  ).toBeNull();
});

test("the stores open the book by its ISBN, or search for it", () => {
  expect(isbn10Of("9784088843780")).toBe("4088843789");
  expect(isbn10Of("9784088815169")).toBe("4088815165");
  expect(isbn10Of("9791234567896")).toBeNull();
  const exact = japanStores({
    name: "Jujutsu Kaisen",
    nativeName: "呪術廻戦",
    volume: 30,
    isbn13: "9784088843780",
  });
  expect(exact.map((s) => [s.store, s.exact])).toEqual([
    ["CDJapan", true],
    ["Amazon Japan", true],
    ["Rakuten Books", true],
  ]);
  // through the affiliate link, the search page encoded after it
  expect(exact[0]!.url).toBe(
    "https://www.cdjapan.co.jp/aff/click.cgi/e86NDzbdSLQ/8066/A143585/products%3Fq%3D9784088843780",
  );
  expect(exact.map((s) => s.affiliate)).toEqual([true, false, false]);
  expect(exact[1]!.url).toBe("https://www.amazon.co.jp/dp/4088843789");
  const searched = japanStores({
    name: "SPY x FAMILY",
    nativeName: "SPY×FAMILY",
    volume: 18,
    isbn13: null,
  });
  expect(searched.every((s) => !s.exact)).toBe(true);
  // (CDJapan's: the page inside the affiliate link, its search encoded too)
  expect(decodeURIComponent(decodeURIComponent(searched[0]!.url))).toContain(
    "SPY×FAMILY 18",
  );
  // no Japanese name: the English one
  const english = japanStores({
    name: "Monster",
    nativeName: null,
    volume: 9,
    isbn13: null,
  });
  expect(decodeURIComponent(english[2]!.url)).toContain("Monster 9");
});

// the catalogue's volume, read strictly: one number, full width or not
test("a volume number is one number, however it's written", () => {
  expect(volumeNumber("30")).toBe(30);
  expect(volumeNumber("第30巻")).toBe(30);
  expect(volumeNumber("３０")).toBe(30);
  expect(volumeNumber("2-1")).toBeNull();
  expect(volumeNumber("上")).toBeNull();
  expect(volumeNumber(null)).toBeNull();
});

// "2020.10" is later than "2020.4" (not before it, as text would have it),
// and a special edition gives way to the regular one
test("the regular edition, first out, by date not by text", () => {
  const regular = item({
    title: "呪術廻戦",
    volume: "11",
    isbn: "9780000000011",
    genre: "漫画",
    issued: "2020.4",
    place: "JP",
  });
  const later = item({
    title: "呪術廻戦",
    volume: "11",
    isbn: "9780000000028",
    genre: "漫画",
    issued: "2020.10",
    place: "JP",
  });
  const special = item({
    title: "呪術廻戦",
    volume: "11",
    isbn: "9780000000035",
    genre: "漫画",
    issued: "2020.3",
    edition: "特装版",
    place: "JP",
  });
  expect(bookFor(answer(later, regular), "呪術廻戦", 11)?.isbn13).toBe(
    "9780000000011",
  );
  expect(bookFor(answer(special, later, regular), "呪術廻戦", 11)?.isbn13).toBe(
    "9780000000011",
  );
  // only the special one catalogued: that one, rather than none
  expect(bookFor(answer(special), "呪術廻戦", 11)?.isbn13).toBe(
    "9780000000035",
  );
});

// the catalogue escapes "&" in a title: read as the name it is
test("a title with an escaped & still matches", () => {
  const books = answer(
    item({
      title: "ヨツバ&amp;!",
      volume: "16",
      isbn: "9780000000042",
      genre: "漫画",
      place: "JP",
    }),
  );
  expect(bookFor(books, "よつばと!", 16)).toBeNull();
  expect(bookFor(books, "ヨツバ&!", 16)?.isbn13).toBe("9780000000042");
});
