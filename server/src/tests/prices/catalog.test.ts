import {
  bookFromListing,
  booksFromEditions,
  englishAuthors,
  isIsbn13,
  isMergedWork,
  isSelfPublished,
  isUntranslatedWork,
  searchVolumesDetailed,
  volumeRange,
  worksToMatchEditionsOf,
  withBookDigits,
  toIsbn13,
} from "../../prices/sources/catalog.js";

describe("toIsbn13", () => {
  test("keeps an ISBN-13, ignoring dashes and spaces", () => {
    expect(toIsbn13("978-1-9747-2576-2")).toBe("9781974725762");
  });
  test("converts an ISBN-10 with the right check digit", () => {
    expect(toIsbn13("1974725766")).toBe("9781974725762");
  });
  test("rejects anything else", () => {
    expect(toIsbn13("12345")).toBeNull();
    expect(toIsbn13("not an isbn")).toBeNull();
  });
});

test("a self-published book under a series' name isn't a volume of it", () => {
  // Open Library's "Vinland Saga Vol. 11": a notebook, not Kodansha's
  expect(isSelfPublished(["Independently Published"])).toBe(true);
  expect(isSelfPublished(["CreateSpace Independent Publishing Platform"])).toBe(
    true,
  );
  // a real publisher anywhere among a work's editions keeps it
  expect(isSelfPublished(["Independently Published", "Kodansha Comics"])).toBe(
    false,
  );
  expect(isSelfPublished(["Seven Seas"])).toBe(false);
  // nothing known about who published it: kept, as before
  expect(isSelfPublished([])).toBe(false);
});

test("isIsbn13", () => {
  expect(isIsbn13("9781974725762")).toBe(true);
  expect(isIsbn13("1974725766")).toBe(false);
});

// shaped like Open Library's real answers for these series, 2026-11-02
describe("works that merge a whole series", () => {
  const wistoria = {
    key: "/works/OL28064210W",
    title: "Wistoria",
    isbn: ["9781646515608", "9781646516247", "9784063144239"],
  };
  const name = "Wistoria: Wand and Sword";
  const edition = (subtitle: string, isbn: string, over = {}) => ({
    title: "Wistoria",
    subtitle,
    isbn_13: [isbn],
    languages: [{ key: "/languages/eng" }],
    ...over,
  });

  test("spots a numberless work with several English editions", () => {
    expect(isMergedWork(wistoria, name)).toBe(true);
  });
  test("one English edition, or a numbered title, is an ordinary work", () => {
    expect(isMergedWork({ ...wistoria, isbn: ["9781646515608"] }, name)).toBe(
      false,
    );
    expect(isMergedWork({ ...wistoria, title: "Wistoria, Vol. 2" }, name)).toBe(
      false,
    );
  });
  test("a title ending in a number still counts when it's the series itself", () => {
    const kaiju = { ...wistoria, title: "Kaiju No. 8" };
    expect(isMergedWork(kaiju, "Kaiju No. 8")).toBe(true);
  });
  test("an unrelated book isn't read", () => {
    expect(isMergedWork({ ...wistoria, title: "Wizard and Glass" }, name)).toBe(
      false,
    );
  });

  test("each edition's own number becomes a volume under the series' name", () => {
    const books = booksFromEditions(
      [
        edition("Wand and Sword 1", "9781646515608"),
        edition("Wand and Sword 10", "9798888774656"),
      ],
      wistoria,
      name,
    );
    expect(books.map((b) => [b.volume, b.isbn13, b.title])).toEqual([
      [1, "9781646515608", "Wistoria: Wand and Sword, Vol. 1"],
      [10, "9798888774656", "Wistoria: Wand and Sword, Vol. 10"],
    ]);
  });

  test("an edition with no number is left out, never guessed", () => {
    expect(
      booksFromEditions([edition("", "9781646515608")], wistoria, name),
    ).toEqual([]);
  });
  test("other languages, foreign ISBNs, sets and light novels stay out", () => {
    const books = booksFromEditions(
      [
        edition("Wand and Sword 2", "9781646516247", {
          languages: [{ key: "/languages/fre" }],
        }),
        edition("Wand and Sword 3", "9788416051816"),
        edition("Wand and Sword Vol. 1-10 Collection Set", "9781646517428"),
        edition("Wand and Sword 4 (light novel)", "9781646517435"),
      ],
      wistoria,
      name,
    );
    expect(books).toEqual([]);
  });
  test("another series in the same work stays out", () => {
    const other = {
      title: "Wistoria Grim Actor 1",
      isbn_13: ["9781646515608"],
    };
    expect(booksFromEditions([other], wistoria, name)).toEqual([]);
  });

  test("a series whose name ends in a number isn't its own volume", () => {
    const books = booksFromEditions(
      [
        { title: "Kaiju No. 8", isbn_13: ["9781974725984"] },
        { title: "Kaiju No. 8, Vol. 1", isbn_13: ["9781974749874"] },
        { title: "Kaiju No. 8 ②", isbn_13: ["9781974729623"] },
      ],
      { key: "/works/x", title: "怪獣8号 1" },
      "Kaiju No. 8",
    );
    expect(books.map((b) => b.volume)).toEqual([1, 2]);
  });

  test("a Japanese title that led elsewhere gets its editions read", () => {
    const doc = {
      key: "/works/x",
      title: "怪獣8号 1",
      isbn: ["9781974749874"],
    };
    expect(isUntranslatedWork(doc, null, "Kaiju No. 8")).toBe(true);
    const right = { title: "Kaiju No. 8, Vol. 1" } as never;
    expect(isUntranslatedWork(doc, right, "Kaiju No. 8")).toBe(false);
    expect(
      isUntranslatedWork(
        { ...doc, isbn: ["9784088825250"] },
        null,
        "Kaiju No. 8",
      ),
    ).toBe(false);
  });
});

// Vinland Saga in English: Kodansha's hardcovers hold two volumes each, and
// Open Library files them under the Japanese title, as answered 2026-11-07
describe("books holding two volumes", () => {
  const work = {
    key: "/works/OL19711472W",
    title: "ヴィンランド・サガ 17‐18",
    isbn: ["9781682337592", "9781632364456"],
    author_name: ["幸村誠", "Makoto Yukimura"],
    publisher: ["Kodansha Comics"],
  };
  const editions = [
    {
      title: "Vinland Saga, Book Nine",
      isbn_13: ["9781682337592"],
      physical_format: "eBook",
      languages: [{ key: "/languages/eng" }],
      publishers: ["Kodansha Comics"],
    },
    {
      title: "Vinland Saga, Book Nine",
      isbn_13: ["9781632364456"],
      physical_format: "Hardcover",
      languages: [{ key: "/languages/eng" }],
      publishers: ["Kodansha Comics"],
      number_of_pages: 392,
    },
  ];

  test("each volume it holds is listed, with the printed book's ISBN", () => {
    const books = booksFromEditions(editions, work, "Vinland Saga");
    expect(books.map((b) => [b.volume, b.isbn13, b.title])).toEqual([
      [17, "9781632364456", "Vinland Saga, Book 9"],
      [18, "9781632364456", "Vinland Saga, Book 9"],
    ]);
    expect(books[0]!.inBook).toEqual({ book: 9, from: 17, to: 18 });
  });

  test("another series' books are left out", () => {
    expect(booksFromEditions(editions, work, "Vagabond")).toEqual([]);
  });

  test("only a Japanese title's two or three volumes count as one book", () => {
    expect(volumeRange("ヴィンランド・サガ 17‐18")).toEqual({
      from: 17,
      to: 18,
    });
    expect(volumeRange("ヴィンランド・サガ 4‐6")).toEqual({ from: 4, to: 6 });
    // a wider range is a box of separate books
    expect(volumeRange("ワンピース 1-10")).toBeNull();
    // an English "1-2" is a set, as before
    expect(volumeRange("Vinland Saga 1-2")).toBeNull();
    expect(volumeRange("葬送のフリーレン 12")).toBeNull();
  });

  test("a book's number in words becomes digits", () => {
    expect(withBookDigits("Vinland Saga, Book Nine")).toBe(
      "Vinland Saga, Book 9",
    );
    expect(withBookDigits("Vinland Saga, Book Fourteen")).toBe(
      "Vinland Saga, Book 14",
    );
    expect(withBookDigits("Monster, Book Twenty-One")).toBe("Monster, Book 21");
    // nothing to do
    expect(withBookDigits("Vinland Saga, Book 3")).toBe("Vinland Saga, Book 3");
    expect(withBookDigits("The Book Thief")).toBe("The Book Thief");
  });
});

// Google Books' listings, held to Open Library's rules (as answered 2026-11-07)
describe("a book Google Books lists", () => {
  test("an upcoming English volume, with its release date", async () => {
    const book = await bookFromListing({
      isbn13: "9798902096672",
      title: "I See You, Aizawa-San! Vol. 1",
      publisher: "Seven Seas",
      published: "2027-03-30",
    });
    expect(book).toMatchObject({
      title: "I See You, Aizawa-San! Vol. 1",
      volume: 1,
      published: "2027-03-30",
    });
  });
  test("other languages' editions and self-published books are left out", async () => {
    // Kurokawa's French edition
    expect(
      await bookFromListing({
        isbn13: "9791042020248",
        title: "Vinland Saga - Tome 29",
      }),
    ).toBeNull();
    expect(
      await bookFromListing({
        isbn13: "9798648967823",
        title: "Vinland Saga Vol. 11",
        publisher: "Independently published",
      }),
    ).toBeNull();
  });
});

test("each author is named once, and Japanese names are left out", () => {
  expect(
    englishAuthors([
      "Tatsuki Fujmoto",
      "Judit Moreno",
      "tatsuki fujmoto ",
      "藤本タツキ",
    ]),
  ).toBe("Tatsuki Fujmoto, Judit Moreno");
  expect(englishAuthors(["藤本タツキ"])).toBeNull();
  expect(englishAuthors(undefined)).toBeNull();
});

// A series' search asks for the matched editions only of the works that can
// hold its books: asking for every work's made a common name's search take
// 10 seconds (Open Library, 2026-12-01)
describe("which works a series' search reads the matched edition of", () => {
  const work = (key: string, title: string, isbn: string[]) => ({
    key: `/works/${key}`,
    title,
    isbn,
  });
  const keysOf = (docs: ReturnType<typeof work>[], name: string) =>
    worksToMatchEditionsOf(docs, name).map((key) => key.replace("/works/", ""));

  test("works whose book would be named as the series', not the other books", () => {
    const docs = [
      work("A", "Gyo, Vol. 1", ["9781591161400"]),
      work("B", "Gyo (manga)", ["9781421531502"]),
      work("C", "The Gyoza Cookbook", ["9780000000001"]),
      work("D", "Gardening Basics", ["9780000000002"]),
    ];
    expect(keysOf(docs, "Gyo")).toEqual(["A", "B"]);
  });

  test("a common word in another series' name isn't enough", () => {
    // 426 of the 500 works a search for "Monster" finds have it in their
    // title (Open Library, 2026-12-01); none of these is Monster's volume
    const docs = [
      work("A", "Monster, Vol. 5", ["9781591166856"]),
      work("B", "Monster Hunter Stories, Vol. 3", ["9781974700001"]),
      work("C", "Monsters of the Deep", ["9780000000007"]),
    ];
    expect(keysOf(docs, "Monster")).toEqual(["A"]);
  });

  test("a work titled in Japanese or Korean is always read", () => {
    const docs = [
      work("A", "ベルセルク 41", ["9781506727875"]),
      work("B", "나 혼자만 레벨업 1", ["9781975319434"]),
      work("C", "Another Book", ["9780000000003"]),
    ];
    expect(keysOf(docs, "Berserk")).toEqual(["A", "B"]);
  });

  test("a work sharing an ISBN with one of them is read too", () => {
    // Open Library misfiles an edition under another work now and then:
    // which of the two the ISBN is listed under has to be settled as before
    const docs = [
      work("A", "Bleach, Vol. 9", ["9781421506111", "9781421506135"]),
      work("B", "Misfiled Work", ["9781421506135"]),
      work("C", "Unrelated", ["9780000000004"]),
    ];
    expect(keysOf(docs, "Bleach")).toEqual(["A", "B"]);
  });

  test("a novel's search finds the novel's works under the manga's name", () => {
    const docs = [
      work("A", "Overlord, Vol. 3 (light novel)", ["9780316363914"]),
      work("B", "Overlord Gaming Guide", ["9780000000005"]),
      work("C", "Other", ["9780000000006"]),
    ];
    expect(keysOf(docs, "Overlord Light Novel")).toEqual(["A"]);
  });

  test("a work with no English ISBN can't give a book, so it isn't read", () => {
    const docs = [
      work("A", "Berserk 1", ["9784592137012"]),
      work("B", "Berserk, Vol. 1", ["9781593070205"]),
    ];
    expect(keysOf(docs, "Berserk")).toEqual(["B"]);
  });
});

describe("a series' search in two steps, against a fake Open Library", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });
  // Gyo's vol. 1, its work listing the eBook's ISBN first; the edition the
  // search matched is the eBook
  const work = {
    key: "/works/OL1W",
    title: "Gyo, Vol. 1",
    isbn: ["9781591161400", "9781591161417"],
  };
  const matched = {
    numFound: 1,
    docs: [{ format: ["eBook"], isbn: ["9781591161400"] }],
  };
  // answers each request by what it asks for, and notes what that was
  const fakeOpenLibrary = (secondStep: "answers" | "refuses") => {
    const asked: string[] = [];
    globalThis.fetch = (async (url: string | URL) => {
      const params = new URL(String(url)).searchParams;
      const q = params.get("q")!;
      const withEditions = params.get("fields")!.includes("editions");
      asked.push(
        q.includes("key:")
          ? "editions of these works"
          : withEditions
            ? "one step"
            : "works only",
      );
      if (q.includes("key:") && secondStep === "refuses")
        return new Response("", { status: 400 });
      const doc = withEditions ? { ...work, editions: matched } : work;
      return new Response(JSON.stringify({ docs: [doc] }));
    }) as typeof fetch;
    return asked;
  };
  const search = () =>
    searchVolumesDetailed("Gyo", { max: 250, seriesName: "Gyo" });

  test("the works first, then the matched editions of the series' works", async () => {
    const asked = fakeOpenLibrary("answers");
    const { books } = await search();
    expect(asked).toEqual(["works only", "editions of these works"]);
    // the matched edition is the eBook, so the printed book's ISBN is kept
    expect(books.map((b) => b.isbn13)).toEqual(["9781591161417"]);
  });

  test("a second step Open Library refuses falls back on the one-step search", async () => {
    const asked = fakeOpenLibrary("refuses");
    const { books } = await search();
    expect(asked).toEqual([
      "works only",
      "editions of these works",
      "one step",
    ]);
    expect(books.map((b) => b.isbn13)).toEqual(["9781591161417"]);
  });
});
