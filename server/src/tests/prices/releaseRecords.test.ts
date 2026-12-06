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
import { plainText } from "../../prices/sources/penguin.js";

const NAME = "Witch Hat Atelier";
const prh = (
  isbn13: string,
  title: string,
  number: number,
  onsale: string,
  format = "TR",
) => ({
  isbn13,
  title,
  number,
  onsale,
  format,
  publisher: "Kodansha Comics",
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
  // a hardcover and a paperback of vol. 13: neither is kept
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
  expect(twins).toEqual([]);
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
