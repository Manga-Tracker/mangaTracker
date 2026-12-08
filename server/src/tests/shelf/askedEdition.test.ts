// A search naming an edition ("attack on titan colossal edition") searches
// the series and keeps the edition for its page (client lib/editions.ts
// askedEdition). Its words are a copy of the API's list of editions
// (util/shelf/editionNames.ts): every edition there must be heard here, by
// the same key, or that search finds nothing
import {
  askedEdition,
  askedKindOf,
} from "../../../../client/src/lib/editions.js";
import { EDITION_NAMES } from "../../util/shelf/editionNames.js";

test("every edition the API knows is heard in a search, by its key", () => {
  for (const edition of EDITION_NAMES) {
    // as a title names it: the label, with "Edition" when the words need it
    // ("Definitive" counts only as "Definitive Edition")
    const named = edition.words.test(edition.label)
      ? edition.label
      : `${edition.label} Edition`;
    const asked = askedEdition(`attack on titan ${named}`);
    expect([edition.key, asked.series]).toEqual([
      asked.edition,
      "attack on titan",
    ]);
  }
});

// with no line of its own, an asked edition falls back to one of its kind:
// the same kind the API gives it
test("every edition falls back to the API's kind for it", () => {
  for (const edition of EDITION_NAMES)
    expect([edition.key, askedKindOf(edition.key)]).toEqual([
      edition.key,
      edition.kind,
    ]);
});

test("edition words inside a name, or with no name left, aren't an edition", () => {
  expect(askedEdition("All in One Piece").edition).toBeNull();
  expect(askedEdition("one piece all in one").edition).toBe("allinone");
  expect(askedEdition("the complete collection").edition).toBeNull();
});

test("a phone's apostrophe and a hanging The don't lose the edition", () => {
  expect(askedEdition("berserk collector’s edition")).toEqual({
    series: "berserk",
    edition: "collectors",
  });
  expect(askedEdition("Monster: The Perfect Edition").series).toBe("Monster");
});

test("a shop's edition in brackets leaves no empty brackets", () => {
  expect(askedEdition("Naruto (3-in-1 Edition), Vol. 1").series).toBe(
    "Naruto, Vol. 1",
  );
});
