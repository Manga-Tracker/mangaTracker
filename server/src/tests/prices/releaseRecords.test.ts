// What PRH and Anime News Network say of a series' books, as trusted books
// (prices/releaseRecords.ts). Their answers here are real ones, taken
// 2026-12-06 (Witch Hat Atelier, its Grimoire Edition, Berserk Deluxe)
import {
  annDay,
  fromAnn,
  fromPenguin,
  holdsFromBlurb,
  mergeFound,
  ownPenguinSeries,
} from "../../prices/releaseRecords.js";
import { readAnnXml } from "../../prices/sources/ann.js";
import { pickAnnEntry } from "../../prices/releaseFill.js";
import {
  penguinTitle,
  plainText,
  type PenguinTitle,
} from "../../prices/sources/penguin.js";
import { holdsFromTitle } from "../../prices/releaseRecords.js";
import { seriesNameOf, sortComing } from "../../prices/releaseCalendar.js";

const NAME = "Witch Hat Atelier";
const prh = (
  isbn13: string,
  title: string,
  number: number,
  onsale: string,
  format = "TR",
): PenguinTitle => ({
  isbn13,
  title,
  number,
  onsale,
  format,
  publisher: "Kodansha Comics",
  imprintCode: "KM",
  pages: null,
  usCents: null,
  manga: true,
});
const ann = (isbn13: string, title: string, date: string) => ({
  isbn13,
  title,
  date,
});

test("the PRH series that are this one or an edition of it, not another sharing its words", () => {
  const found = [
    { code: "EJM", name: "Witch Hat Atelier" },
    { code: "FKE", name: "Witch Hat Atelier Kitchen" },
    { code: "0TU", name: "Witch Hat Atelier Manga Box Set" },
    { code: "WHA", name: "Witch Hat Atelier: Grimoire Edition" },
  ];
  // (a box set's series is never asked about: its books are no single
  // volume or edition book)
  expect(ownPenguinSeries(NAME, found).map((s) => s.code)).toEqual([
    "EJM",
    "WHA",
  ]);
});

test("a PRH single and edition book; a box set and an ebook are none", () => {
  expect(
    fromPenguin(
      NAME,
      prh("9798888773307", "Witch Hat Atelier 13", 13, "2025-01-14"),
    ),
  ).toMatchObject({
    kind: "single",
    number: 13,
    title: "Witch Hat Atelier, Vol. 13",
    published: "2025-01-14",
    source: "prh",
    trust: 1,
  });
  expect(
    fromPenguin(
      NAME,
      prh(
        "9798888777794",
        "Witch Hat Atelier: Grimoire Edition 1",
        1,
        "2026-05-05",
        "HC",
      ),
      "This deluxe, keepsake-quality hardcover edition includes three volumes",
    ),
  ).toMatchObject({
    kind: "edition",
    number: 1,
    // a count is not a range: nothing said
    holds: [],
    title: "Witch Hat Atelier Grimoire Edition 1",
  });
  expect(
    fromPenguin(
      "Berserk",
      prh("9781506711980", "Berserk Deluxe Volume 1", 1, "2019-03-26", "HC"),
      plainText(
        " A stunning deluxe edition collecting volumes 1&amp;ndash;3 of the New York Times bestselling",
      ),
    ),
  ).toMatchObject({ kind: "edition", number: 1, holds: [1, 2, 3] });
  expect(
    fromPenguin(
      NAME,
      prh(
        "9798888775066",
        "Witch Hat Atelier Manga Box Set 1",
        1,
        "2025-08-12",
      ),
    ),
  ).toBeNull();
  expect(
    fromPenguin(
      NAME,
      prh("9781642127683", "Witch Hat Atelier 1", 1, "2019-04-09", "EL"),
    ),
  ).toBeNull();
  expect(
    fromPenguin(
      NAME,
      prh("9781646518432", "Witch Hat Atelier Kitchen 1", 1, "2023-10-31"),
    ),
  ).toBeNull();
});

test("a back cover's volumes, only as a run it states", () => {
  expect(holdsFromBlurb("Includes Witch Hat Atelier Vols. 1–3.")).toEqual([
    1, 2, 3,
  ]);
  expect(holdsFromBlurb("collecting volumes 4 and 5")).toEqual([4, 5]);
  expect(holdsFromBlurb("includes three volumes of the manga")).toEqual([]);
  expect(holdsFromBlurb("volume 1 of the acclaimed series, 2 more")).toEqual(
    [],
  );
  expect(holdsFromBlurb(null)).toEqual([]);
});

test("ANN's releases: singles, an edition's stated volumes, and the ones that aren't books of it", () => {
  expect(
    fromAnn(
      NAME,
      ann("9798888773307", "Witch Hat Atelier  (GN 13)", "2025-01-14"),
    ),
  ).toMatchObject({
    kind: "single",
    number: 13,
    source: "ann",
  });
  expect(
    fromAnn(
      NAME,
      ann(
        "9798888777794",
        "Witch Hat Atelier - Grimoire Edition [Hardcover] (GN 1-3)",
        "2026-05-05",
      ),
    ),
  ).toMatchObject({
    kind: "edition",
    number: null,
    holds: [1, 2, 3],
    title: "Witch Hat Atelier Grimoire Edition (Vols. 1-3)",
  });
  expect(
    fromAnn(
      "Berserk",
      ann(
        "9781506711980",
        "Berserk - Deluxe Edition [Hardcover] (GN 1)",
        "2019-03-26",
      ),
    ),
  ).toMatchObject({ kind: "edition", number: 1, holds: [] });
  for (const title of [
    "Witch Hat Atelier - [Indigo Exclusive Cover] (GN 1)",
    "Witch Hat Atelier - Box Set 1 (GN 1-6)",
    "Witch Hat Atelier (eBook 1)",
    "The Art of Witch Hat Atelier (Artbook)",
    "Witch Hat Atelier Kitchen  (GN 1)",
  ])
    expect(fromAnn(NAME, ann("9798888776421", title, "2025-11-04"))).toBeNull();
});

test("ANN's days: a month alone kept as a month, a year alone as none", () => {
  expect(annDay("2026-05-05")).toBe("2026-05-05");
  expect(annDay("2026-05-00")).toBe("2026-05");
  expect(annDay("2025-00-00")).toBeNull();
});

test("both saying the same is trust 2, PRH's day; a disagreement is left out", () => {
  const p = [
    fromPenguin(
      NAME,
      prh("9798888773307", "Witch Hat Atelier 13", 13, "2025-01-14"),
    )!,
    fromPenguin(
      NAME,
      prh(
        "9798888777794",
        "Witch Hat Atelier: Grimoire Edition 1",
        1,
        "2026-05-05",
        "HC",
      ),
    )!,
    fromPenguin(
      NAME,
      prh("9798888776858", "Witch Hat Atelier 14", 14, "2026-03-17"),
    )!,
  ];
  const a = [
    fromAnn(
      NAME,
      ann("9798888773307", "Witch Hat Atelier  (GN 13)", "2025-01-00"),
    )!,
    fromAnn(
      NAME,
      ann(
        "9798888777794",
        "Witch Hat Atelier - Grimoire Edition [Hardcover] (GN 1-3)",
        "2026-05-05",
      ),
    )!,
    // ANN calling PRH's vol. 14 vol. 15: neither is taken
    fromAnn(
      NAME,
      ann("9798888776858", "Witch Hat Atelier  (GN 15)", "2026-03-17"),
    )!,
    fromAnn(
      NAME,
      ann("9781632368041", "Witch Hat Atelier (GN 2)", "2019-06-25"),
    )!,
  ];
  const merged = mergeFound(p, a);
  expect(merged.map((b) => [b.isbn13, b.source, b.trust])).toEqual([
    ["9798888773307", "prh+ann", 2],
    ["9798888777794", "prh+ann", 2],
    ["9781632368041", "ann", 1],
  ]);
  expect(merged[0]!.published).toBe("2025-01-14");
  // PRH's number and title, ANN's volumes
  expect(merged[1]).toMatchObject({
    number: 1,
    holds: [1, 2, 3],
    title: "Witch Hat Atelier Grimoire Edition 1",
  });
});

test("ANN's XML: each manga with its releases that have an ISBN", () => {
  const xml = `<ann><manga id="21181" gid="1" type="manga" name="Witch Hat Atelier">
<info type="Main title" lang="EN">Witch Hat Atelier</info>
<release date="2025-01-14" href="x" ean="9798888773307">Witch Hat Atelier  (GN 13)</release>
<release date="2026-05-05" href="x" ean="9798888777794">Witch Hat Atelier - Grimoire Edition [Hardcover] (GN 1-3)</release>
<release date="2019-04-09" href="x">Witch Hat Atelier (DVD)</release>
</manga><manga id="26699" name="Witch Hat Atelier Kitchen &amp; More"></manga></ann>`;
  const read = readAnnXml(xml);
  expect(read.map((m) => [m.id, m.name, m.releases.length])).toEqual([
    [21181, "Witch Hat Atelier", 2],
    [26699, "Witch Hat Atelier Kitchen & More", 0],
  ]);
});

// ---------- which ANN entry is the series (releaseFill.ts) ----------

test("the ANN entry sharing the most ISBNs, at least two; none by name alone", () => {
  const entry = (id: number, isbns: string[]) => ({
    id,
    name: `entry ${id}`,
    releases: isbns.map((isbn13) => ({ isbn13, date: "", title: "" })),
  });
  const ours = new Set(["9781593070205", "9781593070212", "9781593070229"]);
  const gluttony = entry(1, ["9781648270765"]);
  const berserk = entry(2, ["9781593070205", "9781593070212"]);
  expect(pickAnnEntry([gluttony, berserk], ours)?.id).toBe(2);
  expect(
    pickAnnEntry([gluttony, entry(3, ["9781593070205"])], ours),
  ).toBeNull();
  // a one-volume series: its one ISBN is enough
  expect(
    pickAnnEntry([entry(4, ["9781593070205"])], new Set(["9781593070205"]))?.id,
  ).toBe(4);
  expect(pickAnnEntry([berserk], new Set())).toBeNull();
});

test("Attack on Titan on ANN: a bracketed edition is no single, a release with two barcodes keeps its ISBN", () => {
  const AOT = "Attack on Titan";
  expect(
    fromAnn(
      AOT,
      ann(
        "9781612629711",
        "Attack on Titan [Colossal Edition] (GN 1)",
        "2014-05-27",
      ),
    ),
  ).toMatchObject({
    kind: "edition",
    number: 1,
    title: "Attack on Titan Colossal Edition 1",
  });
  expect(
    fromAnn(AOT, ann("9781612620244", "Attack on Titan (GN 1)", "2012-06-19")),
  ).toMatchObject({ kind: "single", number: 1 });
  // an ebook, and a bracket naming something the list doesn't know
  expect(
    fromAnn(
      AOT,
      ann("9781612626833", "Attack on Titan (eBook 10)", "2013-12-17"),
    ),
  ).toBeNull();
  expect(
    fromAnn(
      AOT,
      ann(
        "9781632360001",
        "Attack on Titan [Special Edition] (GN 18)",
        "2015-12-09",
      ),
    ),
  ).toBeNull();
  const [entry] = readAnnXml(
    `<ann><manga id="12308" name="Attack on Titan"><release date="2012-12-04" href="x" ean="9781612620268,0783324908473">Attack on Titan (GN 3)</release></manga></ann>`,
  );
  expect(entry!.releases).toEqual([
    {
      isbn13: "9781612620268",
      date: "2012-12-04",
      title: "Attack on Titan (GN 3)",
    },
  ]);
});

test("review fixes: a blurb's other book, twin printings, PRH's own day", () => {
  expect(
    holdsFromBlurb("The story following volumes 1–3 continues here."),
  ).toEqual([]);
  expect(
    holdsFromBlurb("A deluxe hardcover collecting volumes 4–6 of the series."),
  ).toEqual([4, 5, 6]);
  // a hardcover and a paperback of vol. 13: the paperback is the volume
  const twins = mergeFound(
    [],
    [
      ann("9798888773307", "Witch Hat Atelier (GN 13)", "2025-01-14"),
      ann(
        "9798888770001",
        "Witch Hat Atelier [Hardcover] (GN 13)",
        "2025-01-14",
      ),
    ].flatMap((r) => fromAnn(NAME, r) ?? []),
  );
  expect(twins.map((b) => b.isbn13)).toEqual(["9798888773307"]);
  // two that can't be told apart: neither
  const unclear = mergeFound(
    [],
    [
      ann("9798888773307", "Witch Hat Atelier (GN 13)", "2025-01-14"),
      ann("9798888770001", "Witch Hat Atelier (GN 13)", "2025-01-14"),
    ].flatMap((r) => fromAnn(NAME, r) ?? []),
  );
  expect(unclear).toEqual([]);
  // both say it, PRH gives no day: ANN's month isn't saved as exact
  const [both] = mergeFound(
    [
      fromPenguin(
        NAME,
        prh("9798888773307", "Witch Hat Atelier 13", 13, "2025-01-14"),
      )!,
    ].map((b) => ({ ...b, published: null })),
    [
      fromAnn(
        NAME,
        ann("9798888773307", "Witch Hat Atelier (GN 13)", "2025-01-00"),
      )!,
    ],
  );
  expect(both).toMatchObject({ source: "prh+ann", published: null });
});

// PRH's records as PRH sends them (probed 2026-12-06)
const record = (over: Record<string, unknown> = {}) => ({
  isbn: 9798888779781,
  title: "Witch Hat Atelier 15",
  seriesNumber: 15,
  onsale: "2026-12-08",
  format: { code: "TR", description: "Trade Paperback" },
  imprint: { code: "KM", description: "Kodansha Comics" },
  pages: 192,
  price: [
    { amount: 17.99, currencyCode: "CAD" },
    { amount: 12.99, currencyCode: "USD" },
  ],
  graphicCategory: "Manga",
  ...over,
});

test("a PRH record keeps its pages, US price, imprint and whether it's manga", () => {
  expect(penguinTitle(record())).toEqual({
    isbn13: "9798888779781",
    title: "Witch Hat Atelier 15",
    number: 15,
    onsale: "2026-12-08",
    format: "TR",
    publisher: "Kodansha Comics",
    imprintCode: "KM",
    pages: 192,
    usCents: 1299,
    manga: true,
  });
  expect(penguinTitle(record({ title: "Snow &amp; Ink 7" }))?.title).toBe(
    "Snow & Ink 7",
  );
  expect(
    plainText("&lt;b&gt;CROSSING PATHS&lt;/b&gt;&lt;br&gt;&lt;br&gt;The true"),
  ).toBe("CROSSING PATHS The true");
});

test("a title saying its volumes: Initial D Omnibus 12 (Vol. 23-24)", () => {
  expect(holdsFromTitle("Initial D Omnibus 12 (Vol. 23-24)")).toEqual([23, 24]);
  const book = fromPenguin(
    "Initial D",
    penguinTitle(
      record({
        isbn: 9798888776049,
        title: "Initial D Omnibus 12 (Vol. 23-24)",
        seriesNumber: 12,
      }),
    )!,
  );
  expect(book).toMatchObject({
    kind: "edition",
    number: 12,
    holds: [23, 24],
    format: "paperback",
    pages: 192,
    listCents: 1299,
  });
});

test("the calendar: coming books by the series we know, the rest noted", () => {
  expect(seriesNameOf("Witch Hat Atelier 15")).toBe("Witch Hat Atelier");
  expect(seriesNameOf("Initial D Omnibus 12 (Vol. 23-24)")).toBe("Initial D");
  const titles = [
    record(),
    record({
      isbn: 9798888779088,
      title: "Kiss or Die Trying! 1",
      seriesNumber: 1,
    }),
    // a cookbook from the same publisher: not manga, not noted
    record({ isbn: 9798888770002, title: "Cooking 2", graphicCategory: null }),
  ].map((r) => penguinTitle(r)!);
  const { known, unknown } = sortComing(titles, [
    { name: "Witch Hat Atelier", altNames: [] },
  ]);
  expect([...known.keys()]).toEqual(["Witch Hat Atelier"]);
  expect(known.get("Witch Hat Atelier")![0]).toMatchObject({
    kind: "single",
    number: 15,
    published: "2026-12-08",
    trust: 1,
  });
  expect(unknown.map((t) => t.title)).toEqual(["Kiss or Die Trying! 1"]);
});

test("the calendar keeps only the days asked for, and one book a volume", () => {
  const titles = [
    record(),
    // the same volume as a hardcover: the paperback is the list's
    record({
      isbn: 9798888779799,
      format: { code: "HC", description: "Hardcover" },
    }),
    // past the days asked for
    record({
      isbn: 9798888779805,
      title: "Witch Hat Atelier 16",
      seriesNumber: 16,
      onsale: "2027-09-01",
    }),
  ].map((r) => penguinTitle(r)!);
  const { known } = sortComing(
    titles,
    [{ name: "Witch Hat Atelier", altNames: [] }],
    { from: "2026-12-01", to: "2027-03-31" },
  );
  expect(known.get("Witch Hat Atelier")!.map((b) => b.isbn13)).toEqual([
    "9798888779781",
  ]);
});

test("PRH's (Manga) tag: Square Enix's and Seven Seas' titles read as the manga's", () => {
  const apothecary = fromPenguin(
    "The Apothecary Diaries",
    penguinTitle(
      record({
        isbn: 9781646090396,
        title: "The Apothecary Diaries 01 (Manga)",
        seriesNumber: 1,
        imprint: { code: "41", description: "Square Enix Manga" },
      }),
    )!,
  );
  expect(apothecary).toMatchObject({ kind: "single", number: 1 });
  const mushoku = fromPenguin(
    "Mushoku Tensei: Jobless Reincarnation",
    penguinTitle(
      record({
        isbn: 9781626922358,
        title: "Mushoku Tensei: Jobless Reincarnation (Manga) Vol. 1",
        seriesNumber: 1,
      }),
    )!,
  );
  expect(mushoku).toMatchObject({ kind: "single", number: 1 });
  // the series' names as PRH files them; a light novel never reads as the manga
  expect(
    ownPenguinSeries("Mushoku Tensei: Jobless Reincarnation", [
      { code: "S5Z", name: "Mushoku Tensei: Jobless Reincarnation (Manga)" },
      {
        code: "S5Y",
        name: "Mushoku Tensei: Jobless Reincarnation (Light Novel)",
      },
    ]).map((s) => s.code),
  ).toEqual(["S5Z"]);
  expect(seriesNameOf("The Apothecary Diaries 01 (Manga)")).toBe(
    "The Apothecary Diaries",
  );
  // a title whose number isn't PRH's own: left out, never guessed
  expect(
    fromPenguin(
      'What If I Said, "I Love You"?',
      penguinTitle(
        record({ title: 'What If I Said, "I Love You"? 3', seriesNumber: 2 }),
      )!,
    ),
  ).toBeNull();
});

test("ANN's own number after an edition is the book's; one volume after it says nothing more", () => {
  const op = (title: string) =>
    fromAnn("One Piece", ann("9781974749553", title, "2024-12-10"));
  // One Piece's omnibus 34 (VIZ: volumes 100 to 102) is book 34, not 100,
  // and ANN's "(GN 100)" is only its first volume: what it holds is unsaid
  expect(op("One Piece - [Omnibus] 34 - Wano (GN 100)")).toMatchObject({
    kind: "edition",
    number: 34,
    holds: [],
  });
  // a range keeps the rule it had: what it holds, its number left to the line
  expect(op("One Piece - [Omnibus] 32 - Wano (GN 94-96)")).toMatchObject({
    kind: "edition",
    number: null,
    holds: [94, 95, 96],
  });
  expect(
    fromAnn(
      "Bleach",
      ann(
        "9781421539928",
        "Bleach - [3-in-1 Edition] 1 (GN 1-3)",
        "2011-06-07",
      ),
    ),
  ).toMatchObject({ number: null, holds: [1, 2, 3] });
  // a number after a format, not an edition, says nothing: as before
  expect(
    fromAnn(
      "Berserk",
      ann(
        "9781506711980",
        "Berserk - Deluxe Edition [Hardcover] 2 (GN 2)",
        "2019-02-12",
      ),
    ),
  ).toMatchObject({ kind: "edition", number: 2, holds: [] });
  // no number after the edition: "(GN 1)" is still the book's own number
  expect(
    fromAnn(
      "Naruto",
      ann("9781421539892", "Naruto [3-in-1 Edition] (GN 1)", "2011-06-07"),
    ),
  ).toMatchObject({ kind: "edition", number: 1, holds: [] });
  expect(
    fromAnn(
      "Berserk",
      ann(
        "9781506711980",
        "Berserk - Deluxe Edition [Hardcover] (GN 1)",
        "2019-02-12",
      ),
    ),
  ).toMatchObject({ kind: "edition", number: 1, holds: [] });
});
