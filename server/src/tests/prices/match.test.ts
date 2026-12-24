// Title matching decides which shop listings count as "this volume".
// A false match shows a wrong price, so these cases are worth pinning down
import {
  bookNumberOf,
  fitsFoundByIsbn,
  listingMatches,
  omnibusVolumes,
  sameVolume,
  seriesName,
  seriesOf,
  shoppingQuery,
  slugify,
  volumeOf,
} from "../../prices/stores/match.js";

describe("volumeOf", () => {
  test.each([
    ["Jujutsu Kaisen, Vol. 24", 24],
    ["One Piece, Volume 105", 105],
    ["That Time I Got Reincarnated as a Slime 21", 21],
  ])("%s -> %d", (title, n) => expect(volumeOf(title)).toBe(n));

  test("no number is NaN", () => expect(volumeOf("Akira")).toBeNaN());
});

describe("seriesName", () => {
  test("drops the volume and edition notes", () => {
    expect(seriesName("Jujutsu Kaisen, Vol. 24 (Shonen Jump)")).toBe(
      "Jujutsu Kaisen",
    );
  });
});

describe("listingMatches", () => {
  const book = "Jujutsu Kaisen, Vol. 24";

  test("a padded shop title still matches", () => {
    expect(
      listingMatches(
        "Jujutsu Kaisen, Vol. 24 (24) Paperback - by Gege Akutami",
        book,
      ),
    ).toBe(true);
  });
  test("a different volume does not", () => {
    expect(listingMatches("Jujutsu Kaisen, Vol. 23", book)).toBe(false);
  });
  test("box sets never count as one volume", () => {
    expect(listingMatches("Jujutsu Kaisen Box Set Vol. 24", book)).toBe(false);
    expect(listingMatches("Jujutsu Kaisen Vols 1-24", book)).toBe(false);
  });
  test("another series does not", () => {
    expect(listingMatches("Chainsaw Man, Vol. 24", book)).toBe(false);
  });
});

test("sameVolume compares series and number", () => {
  expect(sameVolume("Frieren, Vol. 3", "Frieren Vol. 3")).toBe(true);
  expect(sameVolume("Frieren, Vol. 3", "Frieren, Vol. 4")).toBe(false);
});

test("slugify makes URL-safe slugs", () => {
  expect(slugify("Frieren: Beyond Journey's End")).toBe(
    "frieren-beyond-journey-s-end",
  );
});

// "Vinland Saga, Book 9" holds vols 17 and 18: its number is the book's
test("a book holding several volumes keeps its series and its own number", () => {
  expect(bookNumberOf("Vinland Saga, Book 9")).toBe(9);
  expect(bookNumberOf("Vinland Saga, Vol. 9")).toBeNull();
  expect(bookNumberOf("The Book Thief 2")).toBeNull();
  expect(seriesName("Vinland Saga, Book 9")).toBe("Vinland Saga");
  expect(seriesOf("Vinland Saga, Book 9")).toBe("vinland saga");
  // a store lists it as "Vinland Saga 9": still matched by that number
  expect(volumeOf("Vinland Saga, Book 9")).toBe(9);
  // a shop listing must name it, as for any volume
  expect(listingMatches("Vinland Saga, Book 9", "Vinland Saga, Book 9")).toBe(
    true,
  );
  expect(listingMatches("Vinland Saga Vol. 9", "Vinland Saga, Book 9")).toBe(
    true,
  );
  expect(listingMatches("Vinland Saga, Book 8", "Vinland Saga, Book 9")).toBe(
    false,
  );
});

// an omnibus scanned onto the shelf brings every volume in it
test("an omnibus's volumes, from how its catalog title reads", () => {
  // Open Library's VIZ One Piece omnibus 1 (ISBN 9781421536255), 2026-11-07
  expect(
    omnibusVolumes(
      "One Piece, Vol. 1 (Romance Dawn / Buggy the Clown / Don't Get Fooled Again)",
    ),
  ).toEqual([1, 2, 3]);
  // omnibus 2 of three volumes each
  expect(omnibusVolumes("One Piece, Vol. 2 (A / B / C)")).toEqual([4, 5, 6]);
  expect(
    omnibusVolumes(
      "One Piece (Omnibus Edition), Vol. 4: Includes vols. 10, 11 & 12",
    ),
  ).toEqual([10, 11, 12]);
  expect(omnibusVolumes("Naruto (3-in-1 Edition), Vols. 1-3")).toEqual([
    1, 2, 3,
  ]);
  // can't tell which: nothing rather than a guess
  expect(omnibusVolumes("Fairy Tail Omnibus 2")).toEqual([]);
  // single volumes
  expect(omnibusVolumes("One Piece, Vol. 1")).toBeNull();
  expect(omnibusVolumes("Jujutsu Kaisen, Vol. 2 (Shonen Jump)")).toBeNull();
});

// cut at 80 letters, an address never ends in a dash, on the API and the
// website alike (the sitemap and the page's canonical must agree)
test("a long name's address doesn't end in a dash where it's cut", async () => {
  const { slugify: siteSlugify } =
    await import("../../../../client/src/lib/pricePaths.js");
  const name =
    "The World's Finest Assassin Gets Reincarnated in Another World as an Aristocrat: Cornered";
  const slug = slugify(name);
  expect(slug.length).toBeLessThanOrEqual(80);
  expect(slug.endsWith("-")).toBe(false);
  expect(siteSlugify(name)).toBe(slug);
});

// A page that is itself an omnibus: its own listings say "omnibus" or the
// volumes inside, which read as a set, so shops' exact titles were dropped
describe("an omnibus page's own listings, in shops", () => {
  const AOT = "Attack on Titan Omnibus 9 (Vol. 25-27)";
  const NARUTO = "Naruto (3-in-1 Edition), Vol. 3";
  const ONE_PIECE = "One Piece (Omnibus Edition), Vol. 1";

  test.each([
    [AOT, "Attack on Titan Omnibus 9 (Vol. 25-27)"],
    [AOT, "Attack on Titan Omnibus 9 (Vol. 25-27) by Hajime Isayama Paperback"],
    [AOT, "Attack on Titan Omnibus Vol. 9"],
    [NARUTO, "Naruto (3-in-1 Edition), Vol. 3: Includes vols. 7, 8 & 9"],
    [NARUTO, "Naruto 3-in-1 Vol 3 (7-8-9)"],
    [ONE_PIECE, "One Piece (Omnibus Edition), Vol. 1: Includes vols. 1, 2 & 3"],
    [ONE_PIECE, "One Piece Omnibus Vol 1"],
    [AOT, "Attack on Titan Omnibus 9 (Vol. 25-27) (C: 0-1-1)"],
    ["Gantz Omnibus Volume 2", "Gantz Omnibus 2 (Vol. 4-6)"],
  ])("%s: %s", (page, listing) => {
    expect(listingMatches(listing, page)).toBe(true);
    expect(fitsFoundByIsbn(listing, page)).toBe(true);
  });

  test.each([
    [AOT, "Attack on Titan Omnibus 8 (Vol. 22-24)"],
    [AOT, "Attack on Titan Omnibus 19"],
    [AOT, "Attack on Titan Omnibus 9-10"],
    [AOT, "Attack on Titan Omnibus Vol 1-9 lot"],
    [NARUTO, "Naruto (3-in-1 Edition), Vol. 4"],
    [NARUTO, "Naruto 3-in-1 Edition Vol. 3 Box Set"],
    [NARUTO, "Naruto 3-in-1 Vol 4 (10-11-12)"],
    // two of them
    [ONE_PIECE, "One Piece Omnibus 1-2"],
    [ONE_PIECE, "One Piece Omnibus Edition Vol. 1 & 2"],
    [ONE_PIECE, "One Piece Omnibus Vol. 1, 2, 3 (3 books)"],
    [AOT, "Attack on Titan Omnibus 9 + 10"],
    [AOT, "Attack on Titan Omnibus Vol. 9 & Vol. 10"],
    // another omnibus whose volumes start at this one's number
    ["One Piece (Omnibus Edition), Vol. 10", "One Piece Omnibus 4 Vol. 10-12"],
    // loose volumes, found by the ISBN
    [ONE_PIECE, "One Piece Vol. 1 & 2"],
    [AOT, "Attack on Titan Omnibus 9 each"],
    // volumes an omnibus of that number can't hold
    [ONE_PIECE, "One Piece Omnibus Edition Vol. 1: Includes vols. 4, 5 & 6"],
    ["Fairy Tail Omnibus 2", "Fairy Tail Omnibus 2 (Vol. 2-3)"],
    [AOT, "Attack on Titan Omnibus 9 10 11"],
    [AOT, "Attack on Titan Omnibus 9 x2"],
    [AOT, "Attack on Titan Omnibus Vol 1-27 pick your volume"],
  ])("not %s: %s", (page, listing) => {
    expect(listingMatches(listing, page)).toBe(false);
    expect(fitsFoundByIsbn(listing, page)).toBe(false);
  });

  test("from a shop it has to be this series' and this kind of book", () => {
    expect(listingMatches("Boruto 3-in-1 Edition Vol. 3", NARUTO)).toBe(false);
    expect(
      listingMatches("Attack on Titan: Before the Fall Omnibus 9", AOT),
    ).toBe(false);
    expect(listingMatches("Attack on Titan Colossal Edition 9", AOT)).toBe(
      false,
    );
    expect(listingMatches("Attack on Titan 9", AOT)).toBe(false);
    // a spin-off: more of a name after the series'
    expect(listingMatches("One Piece Party Omnibus 1", ONE_PIECE)).toBe(false);
    expect(
      listingMatches("One Piece: Ace's Story Omnibus Vol. 1", ONE_PIECE),
    ).toBe(false);
    expect(
      listingMatches("Naruto 3-in-1 Edition Vol. 3 (Light Novel)", NARUTO),
    ).toBe(false);
  });

  test("a plain volume's page is read as it always was", () => {
    expect(listingMatches("Naruto Omnibus 3", "Naruto, Vol. 3")).toBe(false);
    expect(fitsFoundByIsbn("Naruto Omnibus 3", "Naruto, Vol. 3")).toBe(false);
  });
});

// "Look Back" is the whole manga in one book; its page is "Look Back, Vol. 1"
describe("a manga sold whole in one book, in shops", () => {
  const page = "Look Back, Vol. 1";
  const whole = { authors: "Tatsuki Fujimoto" };
  const fits = (listing: string) => listingMatches(listing, page, null, whole);

  test.each([
    "Look Back",
    "Look Back by Tatsuki Fujimoto",
    "Look Back Manga by Fujimoto, Tatsuki",
    "Look Back (Paperback)",
    "Look Back - VIZ Media",
    "Look Back, Vol. 1",
    // its author without a "by", and a seller's words
    "Look Back - Tatsuki Fujimoto - Paperback",
    "LOOK BACK Manga VIZ Tatsuki Fujimoto English NEW",
    "Tatsuki Fujimoto Look Back Manga English",
    "Look Back (Used - Like New)",
    "Look Back (Paperback) by Tatsuki Fujimoto, 9781974734641",
  ])("%s is it", (listing) => expect(fits(listing)).toBe(true));

  test.each([
    "Look Back in Anger",
    "Don't Look Back",
    "Look Back and Laugh",
    "Look Back by Someone Else",
    "Look Back: The Novel",
    "Look Back Box Set",
    "Look Back Vol. 2",
    "Look Back Blu-ray",
    "Look Back Poster",
    // what a bracket holds counts too
    "Look Back (Blu-ray)",
    "Look Back [DVD]",
    "Look Back (Vol. 2)",
    "Look Back (2 Books)",
    "Look Back (Spanish Edition)",
    "Look Back (in Anger)",
    "Look Back (Art Book)",
    // and what follows the author
    "Look Back by Tatsuki Fujimoto [Blu-ray]",
    "Look Back by Tatsuki Fujimoto and Someone Else",
    "Look Back by Tatsuki Fujimoto Vol 2",
    "Look Back by Tatsuki Fujimoto and Goodbye Eri",
    "Look Back by Tatsuki",
    "",
    "Look Back ルックバック 藤本タツキ",
    "Look Back - Someone Else - Paperback",
  ])("%s isn't", (listing) => expect(fits(listing)).toBe(false));

  test("one of several credited authors is enough", () => {
    const two = { authors: "Tatsuki Fujimoto, Judit Moreno" };
    const by = (listing: string) => listingMatches(listing, page, null, two);
    expect(by("Look Back by Tatsuki Fujimoto")).toBe(true);
    expect(by("Look Back by Fujimoto, Tatsuki (Paperback)")).toBe(true);
    expect(by("Look Back by Judit Fujimoto Smith")).toBe(false);
  });

  test("a name made of kind-of-book words is still held to", () => {
    const any = { authors: null };
    expect(listingMatches("Game", "New Game!, Vol. 1", null, any)).toBe(false);
    expect(listingMatches("New Game!", "New Game!, Vol. 1", null, any)).toBe(
      true,
    );
    expect(listingMatches("Paperback", "Complete, Vol. 1", null, any)).toBe(
      false,
    );
    expect(
      listingMatches("Stand by Me", "Stand by Me, Vol. 1", null, any),
    ).toBe(true);
  });

  test("a listing naming an author needs the manga's to be known", () => {
    expect(
      listingMatches("Look Back by Tatsuki Fujimoto", page, null, {
        authors: null,
      }),
    ).toBe(false);
  });

  test("only a page known to be such a book is read this way", () => {
    expect(listingMatches("Look Back", page)).toBe(false);
    expect(listingMatches("Naruto", "Naruto, Vol. 1")).toBe(false);
  });

  test("two volumes in the one book, and its search", () => {
    const solanin = { authors: "Inio Asano" };
    expect(listingMatches("Solanin", "Solanin, Book 1", null, solanin)).toBe(
      true,
    );
    expect(
      listingMatches("Solanin: The Novel", "Solanin, Book 1", null, solanin),
    ).toBe(false);
    expect(shoppingQuery(page, null, whole)).toBe("Look Back manga");
    expect(shoppingQuery("X Light Novel, Vol. 1", null, whole)).toBe(
      "X Light Novel, Vol. 1",
    );
  });
});
