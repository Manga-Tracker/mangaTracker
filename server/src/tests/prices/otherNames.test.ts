// Which of a series' other names are sure enough to find it on a shelf by
// (prices/otherNames.ts). Names as AniList really lists them
import {
  isAnotherSeries,
  isSureName,
  nameIndex,
} from "../../prices/otherNames.js";

describe("a sure name", () => {
  test.each([
    ["Detective Conan", "Case Closed"],
    ["Attack on Titan", "Shingeki no Kyojin"],
    ["Demon Slayer: Kimetsu no Yaiba", "Kimetsu no Yaiba"],
    // cut short before its subtitle
    ["Magi: The Labyrinth of Magic", "Magi"],
    ["Frieren: Beyond Journey’s End", "Frieren"],
  ])("%s is also %s", (name, other) => {
    expect(isSureName(name, other)).toBe(true);
  });

  test.each([
    // other books, which AniList lists as names of the series
    ["Dragon Ball", "DRAGON BALL Z"],
    ["Gantz", "Gantz/Osaka"],
    ["HELLSING", "Hellsing Cross Fire"],
    ["Fullmetal Alchemist", "Fullmetal Alchemist Gaiden"],
    // the series this one follows
    ["Full Metal Panic! Sigma", "Full Metal Panic"],
    // initialisms, and names with no letters of ours
    ["Attack on Titan", "AoT"],
    ["Attack on Titan", "進撃の巨人"],
    // one word: the stories in a book, each some other series' name
    ["S.H.N.D.: Ero Gal Iru tte Hontou desu ka!?", "Real"],
    ["That Miyoko Asagaya Feeling", "Kiss"],
  ])("%s is never taken for %s", (name, other) => {
    expect(isSureName(name, other)).toBe(false);
  });
});

describe("the names of a series", () => {
  const index = nameIndex([
    { id: "1", name: "Detective Conan", altNames: ["Case Closed"] },
    { id: "2", name: "Blue Period", altNames: [] },
    { id: "3", name: "A Bitter Fruit", altNames: ["Blue Period"] },
    { id: "4", name: "Saitei!!", altNames: ["The Scoundrel"] },
    { id: "5", name: "Heavy Metal", altNames: ["The Scoundrel"] },
  ]);
  const names = (name: string) => index(name)?.names ?? [];

  test("are found from any of them, its own name included", () => {
    expect(names("Case Closed").sort()).toEqual([
      "case-closed",
      "detective-conan",
    ]);
    expect(names("detective conan")).toContain("case-closed");
  });

  test("leave out a name that is another series' own", () => {
    expect(names("Blue Period")).toEqual(["blue-period"]);
    expect(names("A Bitter Fruit")).toEqual(["a-bitter-fruit"]);
  });

  test("leave out a name two series share", () => {
    expect(names("The Scoundrel")).toEqual([]);
    expect(names("Saitei!!")).toEqual(["saitei"]);
  });

  test("are none for a series never looked up", () => {
    expect(names("Nobody Knows This One")).toEqual([]);
  });
});

describe("a shelf entry's AniList cover", () => {
  const cover = (file: string) =>
    `https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/${file}`;
  test("tells it apart from a series that shares its name", () => {
    expect(isAnotherSeries(cover("bx30657-AzyyUOWMJ6fd.png"), "93524")).toBe(
      true,
    );
    expect(isAnotherSeries(cover("bx30657-AzyyUOWMJ6fd.png"), "30657")).toBe(
      false,
    );
    expect(isAnotherSeries(cover("nx30011-9yUF1dXWgDOx.jpg"), "30011")).toBe(
      false,
    );
  });
  test("says nothing when it's from elsewhere, or there's none", () => {
    expect(isAnotherSeries("https://example.com/cover/a/123-x.jpg", "9")).toBe(
      false,
    );
    expect(isAnotherSeries(null, "93524")).toBe(false);
    expect(isAnotherSeries(cover("bx30657-x.png"), "mangabaka:12")).toBe(false);
  });
});
