// eBay's own API: searched by the ISBN as a keyword, and by title when that
// finds nothing; box sets holding the volume are kept and labelled
import {
  isSingleVolume,
  listingMatches,
  shoppingQuery,
} from "../../prices/stores/match.js";
import {
  browseOffers,
  searchFilter,
  titleQueries,
  type ItemSummary,
} from "../../prices/providers/ebay.js";

const item = (over: Partial<ItemSummary>): ItemSummary => ({
  title: "Jujutsu Kaisen, Vol. 1",
  conditionId: "1000",
  price: { value: "9.99", currency: "USD" },
  itemWebUrl: "https://www.ebay.com/itm/1",
  ...over,
});

const title = "Jujutsu Kaisen, Vol. 1";

test("a price is the book's own, and the cheapest new and used are kept", () => {
  const offers = browseOffers(
    [
      item({}),
      item({ price: { value: "7.50", currency: "USD" } }),
      item({ conditionId: "3000", price: { value: "3.00", currency: "USD" } }),
    ],
    title,
    "US",
  );
  expect(offers.map((o) => [o.condition, o.priceCents])).toEqual(
    expect.arrayContaining([
      ["new", 750],
      ["used", 300],
    ]),
  );
  expect(offers).toHaveLength(2);
});

test("other volumes, Japanese editions and listings without a link are left out", () => {
  const offers = browseOffers(
    [
      item({ title: "Jujutsu Kaisen, Vol. 2" }),
      item({ title: "呪術廻戦 1 Japanese edition" }),
      item({ itemWebUrl: undefined }),
    ],
    title,
    "US",
  );
  expect(offers).toEqual([]);
});

test("eBay.ca listings are in Canadian dollars, and US-dollar ones are skipped", () => {
  const ca = browseOffers(
    [
      item({
        price: { value: "14.00", currency: "CAD" },
        itemWebUrl: "https://www.ebay.ca/itm/2",
      }),
      item({ price: { value: "9.00", currency: "USD" } }),
    ],
    title,
    "CA",
  );
  expect(ca).toHaveLength(1);
  expect(ca[0]).toMatchObject({
    store: "eBay.ca",
    currency: "CAD",
    priceCents: 1400,
  });
  // Canada's tracking is added where the link is shown, not here
  expect(ca[0]!.url).toBe("https://www.ebay.ca/itm/2");
});

// ---------- box sets ----------

const usd = (value: string) => ({ value, currency: "USD" });
const formats = (items: ItemSummary[], book: string, by: "isbn" | "title") =>
  browseOffers(items, book, "US", by).map((o) => `${o.format} ${o.priceCents}`);

test("a box set holding this volume is kept as a set, never as this volume", () => {
  expect(
    formats(
      [
        item({
          title:
            "That Time I Got Reincarnated as a Slime Manga Vol 1-6 Box Set",
          price: usd("46.60"),
        }),
      ],
      "That Time I Got Reincarnated as a Slime, Vol. 4",
      "title",
    ),
  ).toEqual(["set 4660"]);
});

test("a set whose range doesn't hold this volume is left out", () => {
  expect(
    formats(
      [
        item({
          title:
            "Spy x Family Manga Vol. 1-3 Set/Lot by Tatsuya Endo VIZ English TPB",
          price: usd("17.00"),
        }),
      ],
      "Spy x Family, Vol. 5",
      "isbn",
    ),
  ).toEqual([]);
});

test("one volume sold from a listing naming the whole run is left out", () => {
  expect(
    formats(
      [
        // under $3 a volume
        item({
          title: "Chainsaw Man Box Set: Includes volumes 1-11Tatsuki Fujimoto",
          price: usd("7.20"),
        }),
        item({
          title:
            "Blue Lock Manga Vol 1-26 English Ver - price for 1 volume only",
          price: usd("99.99"),
        }),
        item({
          title: "Blue Lock Manga Vol 1-8 English - Pick Your Volume!",
          price: usd("44.90"),
        }),
        // a lot naming no range isn't a set of this series
        item({
          title:
            "USED Books: Manga Lot Vol 1: My Hero Academia, Kaiju No. 8 & Jujutsu Kaisen TPB",
          price: usd("5.00"),
        }),
      ],
      "Chainsaw Man, Vol. 3",
      "isbn",
    ),
  ).toEqual([]);
});

// ---------- searching by title ----------

test("a title search keeps only listings that name the series, the volume and the format", () => {
  const manga = "Overlord, Vol. 16";
  const novel = "Overlord Light Novel, Vol. 16";
  const listings = [
    "Overlord, Vol. 16 (manga) by Kugane Maruyama (English) Paperback Book",
    "Overlord, Vol. 16 (light novel) Format: Hardback",
    "Kugane Maruyama Andrew Cunningham So-B Overlord, Vol. 16 (light nove (Hardback)",
    "Overlord, Vol. 16 : The Half-Elf Demigod Part II by Kugane Maruyama",
    "Primordial Overlord: A Cultivation Saga Across Multiverses, Volume 16 manga",
  ]
    .map((t) => item({ title: t }))
    .concat(
      item({
        title: "Completed Overlord Light Novels Vol 1-16 Hardcover In English",
        price: usd("196.76"),
      }),
    );
  expect(formats(listings, manga, "title")).toEqual(["print 999"]);
  expect(
    browseOffers(listings, novel, "US", "title")
      .map((o) => o.format)
      .sort(),
  ).toEqual(["print", "set"]);
});

test("a title search leaves out the series' merchandise", () => {
  expect(
    formats(
      [
        "Sukuna * UE03BT/JJK-1-047 R * Union Arena * Jujutsu Kaisen Volume 1 Foil NM ENG",
        "JUJUTSU KAISEN Nitotan Figure Collection Vol 1 : Complete Set of 4 Figures",
        "Jujutsu Kaisen (3rd Season): Shimetsu Kaiyuu - Zenpen (Vol. 1-12 End)- *Eng Dub*",
        "One Piece CCG Tin Set Vol 2 EMPTY TIN ONLY Luffy",
      ].map((t) => item({ title: t, price: usd("60.00") })),
      "Jujutsu Kaisen, Vol. 1",
      "title",
    ),
  ).toEqual([]);
});

test("a title search asks for the volume, and for box sets", () => {
  expect(titleQueries("Overlord Light Novel, Vol. 16")).toEqual({
    volume: "Overlord light novel vol 16",
    sets: "Overlord light novel box set",
  });
  expect(titleQueries("Jujutsu Kaisen, Vol. 1")).toEqual({
    volume: "Jujutsu Kaisen vol 1",
    sets: "Jujutsu Kaisen box set",
  });
  // no number: no single-volume search
  expect(titleQueries("Case Closed").volume).toBeNull();
});

test("a numbered box set naming no range, or a choose-one listing, is left out", () => {
  expect(
    formats(
      [
        item({
          title: "One Piece Box Set 3: Thriller Bark to New World - Paperback",
          price: usd("175.23"),
        }),
        item({
          title:
            "manga graphic novels English language Viz Shonen choose from list",
          price: usd("9.97"),
        }),
      ],
      "One Piece, Vol. 8",
      "isbn",
    ),
  ).toEqual([]);
  // a complete set holds every volume
  expect(
    formats(
      [
        item({
          title: "Bleach Complete Box Set English Manga",
          price: usd("250.00"),
        }),
      ],
      "Bleach, Vol. 8",
      "isbn",
    ),
  ).toEqual(["set 25000"]);
});

test("a manga copy needn't say manga, unless the series' novels are in the results", () => {
  const plain = item({
    title: "One Piece, Vol. 12: The Legend Begins",
    price: usd("5.44"),
  });
  expect(formats([plain], "One Piece, Vol. 12", "title")).toEqual([
    "print 544",
  ]);
  expect(
    formats(
      [
        plain,
        item({
          title: "One Piece, Vol. 12 (light novel)",
          price: usd("8.00"),
        }),
      ],
      "One Piece, Vol. 12",
      "title",
    ),
  ).toEqual([]);
});

// ---------- omnibuses ----------

test("an omnibus holding this volume is an omnibus, not a box set", () => {
  const listing = item({
    title: "Attack on Titan Omnibus 12 (Vol. 33-34)",
    price: usd("10.99"),
  });
  expect(formats([listing], "Attack on Titan, Vol. 34", "title")).toEqual([
    "omnibus 1099",
  ]);
  expect(formats([listing], "Attack on Titan, Vol. 33", "isbn")).toEqual([
    "omnibus 1099",
  ]);
  // one that doesn't hold it, or doesn't say which volumes it holds
  expect(formats([listing], "Attack on Titan, Vol. 12", "title")).toEqual([]);
  expect(
    formats(
      [item({ title: "Fushigi Yugi VIZBIG Edition Vol 6" })],
      "Fushigi Yugi, Vol. 6",
      "title",
    ),
  ).toEqual([]);
  // a 3-in-1 is never a single volume
  expect(
    formats(
      [item({ title: "One Piece 3-in-1 Edition Vol 1 (Vols 1-3) Manga" })],
      "One Piece, Vol. 2",
      "title",
    ),
  ).toEqual(["omnibus 999"]);
});

test("on an omnibus's own page, its listings are the book itself", () => {
  const page =
    "One Piece, Vol. 1 (Romance Dawn / Buggy the Clown / Don't Get Fooled Again)";
  expect(
    formats(
      [item({ title: "One Piece Omnibus Edition Vol 1 (Vols 1-3) East Blue" })],
      page,
      "isbn",
    ),
  ).toEqual(["print 999"]);
  expect(
    formats(
      [item({ title: "One Piece Omnibus Edition Vol 1 (Vols 1-3) Manga" })],
      page,
      "title",
    ),
  ).toEqual(["print 999"]);
  // a plain Vol. 1 from the title search isn't that book
  expect(
    formats([item({ title: "One Piece, Vol. 1 Manga" })], page, "title"),
  ).toEqual([]);
  expect(
    formats(
      [item({ title: "Fushigi Yugi VIZBIG Edition Vol 6" })],
      "Fushigi yûgi (VIZBIG Edition), Vol. 6",
      "isbn",
    ),
  ).toEqual(["print 999"]);
});

test("a set has to call itself a box set, and a seller's lot isn't one", () => {
  const book = "Bleach, Vol. 9";
  const sets = (titles: string[]) =>
    formats(
      titles.map((t) => item({ title: t, price: usd("64.00") })),
      book,
      "title",
    );
  // ranges that hold vol 9, but lots of loose volumes
  expect(
    sets([
      "Bleach Vol. 8-10 & 22 Manga English Tite Kubo Jump 8 9 10 22 Book Lot",
      "Bleach Manga Volumes 1-14 Complete Set Lot English",
      "Bleach Manga English Loose (Volume 1-12)",
      "Bleach Omnibus Set Volume 7-9 Manga",
      "Bleach Manga Vol 1-12 English",
    ]),
  ).toEqual([]);
  // ones that say what they are
  expect(sets(["Bleach Box Set 1 Manga Vol 1-21"])).toEqual(["set 6400"]);
  expect(sets(["Completed Bleach Manga Vol 1-74 English"])).toEqual([]);
  expect(
    formats(
      [
        item({
          title: "Completed Bleach Manga Vol 1-74 English",
          price: usd("400.00"),
        }),
      ],
      book,
      "title",
    ),
  ).toEqual(["set 40000"]);
});

test("an omnibus sold under its own name is the omnibus page's book, and an omnibus elsewhere", () => {
  const listing = item({ title: "One Piece: East Blue 1-2-3" });
  expect(
    formats(
      [listing],
      "One Piece, Vol. 1 (Romance Dawn / Buggy the Clown / Don't Get Fooled Again)",
      "isbn",
    ),
  ).toEqual(["print 999"]);
  expect(
    formats(
      [item({ title: "One Piece: East Blue 1-2-3 Manga" })],
      "One Piece, Vol. 2",
      "title",
    ),
  ).toEqual(["omnibus 999"]);
});

// ---------- found across the library (Nov 2026) ----------

test("a word in the series' own name doesn't trip a filter", () => {
  // "Pick" isn't a "pick your volume" listing
  expect(
    formats(
      [
        item({
          title: "Is It Wrong to Try to Pick Up Girls i..., Andrew Gaippe",
        }),
      ],
      "Is It Wrong to Try to Pick up Girls in a Dungeon?, Vol. 10",
      "isbn",
    ),
  ).toEqual(["print 999"]);
  // "#9" is the name, 7 the volume
  expect(
    formats(
      [item({ title: "Musashi #9 Volume 7 (DC Comics, July 2006) New" })],
      "Musashi # 9 Vol. 7",
      "isbn",
    ),
  ).toEqual(["print 999"]);
});

test("accents, apostrophes and a cut-off format don't decide a match", () => {
  expect(
    formats(
      [
        item({
          title: "The Savior's Book Café Story in Another World (Manga) Vol. 5",
        }),
      ],
      "The Savior's Book Cafe Story in Another World Vol. 5",
      "title",
    ),
  ).toEqual(["print 999"]);
  const book =
    "The White Cat's Revenge as Plotted from the Dragon King's Lap, Vol. 1";
  expect(
    formats(
      [
        item({
          title:
            "The White Cats Revenge as Plotted from the Dragon King's Lap Vol 1 Manga",
        }),
      ],
      book,
      "title",
    ),
  ).toEqual(["print 999"]);
  expect(
    formats(
      [
        item({
          title:
            "The White Cat's Revenge as Plotted from the Dragon King's Lap: Volume 1 (Lig...",
        }),
      ],
      book,
      "title",
    ),
  ).toEqual([]);
});

test("an out-of-print copy found by its ISBN keeps its price (a new one as a resold copy); a title match doesn't", () => {
  const rare = (conditionId: string) =>
    item({
      title: "xxxHolic, Vol. 19 - paperback CLAMP",
      conditionId,
      price: usd("91.06"),
    });
  expect(formats([rare("3000")], "xxxHOLiC 19", "isbn")).toEqual([
    "print 9106",
  ]);
  expect(
    browseOffers([rare("1000")], "xxxHOLiC 19", "US", "isbn").map(
      (o) => `${o.condition} ${o.priceCents}`,
    ),
  ).toEqual(["marketplace 9106"]);
  expect(formats([rare("3000")], "xxxHOLiC 19", "title")).toEqual([]);
  expect(formats([rare("1000")], "xxxHOLiC 19", "title")).toEqual([]);
});

test("a listing whose shipping eBay works out at checkout is kept at its own price", () => {
  const offers = browseOffers(
    [
      item({
        title: "Blood Sucker Volume 7",
        shippingOptions: [{ shippingCostType: "CALCULATED" }],
      } as ItemSummary),
    ],
    "Blood Sucker Volume 7",
    "US",
    "isbn",
  );
  expect(offers.map((o) => [o.condition, o.priceCents])).toEqual([
    ["new", 999],
  ]);
});

test("a sequel's box set, a lot read as 1-2-3, or a code isn't kept", () => {
  expect(
    formats(
      [
        item({
          title:
            "Tokyo Ghoul: re Complete Box Set: Includes vols. 1-16 with premium",
          price: usd("187.21"),
        }),
      ],
      "Tokyo Ghoul, Vol. 1",
      "title",
    ),
  ).toEqual([]);
  expect(
    formats(
      [
        item({
          title:
            "Tokyo Ghoul Complete Box Set: Includes vols. 1-14 with premium",
          price: usd("124.99"),
        }),
      ],
      "Tokyo Ghoul, Vol. 1",
      "title",
    ),
  ).toEqual(["set 12499"]);
  expect(
    formats(
      [
        item({
          title: "Black Cat Manga 8 Volumes 1-6-7-8-10-11-12-15 Kentaro Yabuki",
          price: usd("59.99"),
        }),
        item({
          title:
            "SOUL EATER TP VOL 07 (C: 0-1-2) by Ohkubo, Atsushi [Paperback]",
          price: usd("19.43"),
        }),
      ],
      "Black Cat, Volume 1",
      "title",
    ),
  ).toEqual([]);
});

// ---------- from the independent review (Nov 2026) ----------

test("a complete set or full run is never a single copy", () => {
  for (const t of [
    "Jujutsu Kaisen Manga Complete Set All English",
    "Jujutsu Kaisen Full Run English",
  ])
    expect(
      browseOffers(
        [item({ title: t, conditionId: "3000", price: usd("250.00") })],
        "Jujutsu Kaisen, Vol. 1",
        "US",
        "isbn",
      ).filter((o) => o.format === "print"),
    ).toEqual([]);
});

test("titles starting with lot, single-volume wording and book words aren't dropped", () => {
  expect(isSingleVolume("The Lottery Mage, Vol. 2")).toBe(true);
  expect(
    listingMatches("Lotus Land Story, Vol. 2", "Lotus Land Story, Vol. 2"),
  ).toBe(true);
  expect(isSingleVolume("Bleach Manga Lot Vol 1-5")).toBe(false);
  expect(
    formats(
      [item({ title: "Naruto, Vol. 12 Manga Single Volume" })],
      "Naruto, Vol. 12",
      "isbn",
    ),
  ).toEqual(["print 999"]);
  expect(
    formats(
      [item({ title: "Naruto, Vol. 12 (C: 1-0-0) VIZ" })],
      "Naruto, Vol. 12",
      "isbn",
    ),
  ).toEqual(["print 999"]);
  expect(
    formats(
      [item({ title: "Naruto Vol. 12 - 9781421502427" })],
      "Naruto, Vol. 12",
      "isbn",
    ),
  ).toEqual(["print 999"]);
  for (const t of [
    "Naruto, Vol. 12 Manga First Print",
    "Naruto, Vol. 12 Manga w/ Promo Card",
  ])
    expect(formats([item({ title: t })], "Naruto, Vol. 12", "title")).toEqual([
      "print 999",
    ]);
});

test("a series whose name ends in a number is searched and matched with it", () => {
  expect(titleQueries("Kaiju No. 8, Vol. 3").volume).toBe("Kaiju No. 8 vol 3");
  expect(
    formats(
      [item({ title: "Kaiju No. 8, Vol. 3 Manga" })],
      "Kaiju No. 8, Vol. 3",
      "title",
    ),
  ).toEqual(["print 999"]);
  // a plain trailing number is still the volume
  expect(titleQueries("Blue Lock 4").volume).toBe("Blue Lock vol 4");
});

test("an omnibus page matches box sets by the volumes it holds", () => {
  const page = "One Piece, Vol. 10 (Water Seven / Mr. Pound / Franky)";
  const sets = [
    item({
      title: "One Piece Box Set 1: Volumes 1-23 Manga",
      price: usd("120.00"),
    }),
    item({
      title: "One Piece Box Set 2: Volumes 24-46 Manga",
      price: usd("130.00"),
    }),
  ];
  expect(formats(sets, page, "title")).toEqual(["set 13000"]);
});

test("7-8-9 and Vols. 10, 11 & 12 hold all three volumes", () => {
  const on = (book: string, t: string) =>
    formats([item({ title: t })], book, "title");
  expect(
    on("One Piece, Vol. 9", "One Piece East Blue 7-8-9 Omnibus Manga"),
  ).toEqual(["omnibus 999"]);
  expect(
    on("Bleach, Vol. 12", "Bleach 3-in-1 Edition Vol. 4 (10-11-12) Manga"),
  ).toEqual(["omnibus 999"]);
  expect(
    on("Bleach, Vol. 12", "Bleach Omnibus Includes Vols. 10, 11 & 12 Manga"),
  ).toEqual(["omnibus 999"]);
});

test("a season box set of the series is kept, and a manga box set needn't say manga", () => {
  expect(
    formats(
      [
        item({
          title: "Attack on Titan Season 1 Part 1 Manga Box Set (Vols 1-17)",
          price: usd("100.00"),
        }),
      ],
      "Attack on Titan, Vol. 3",
      "title",
    ),
  ).toEqual(["set 10000"]);
  expect(
    formats(
      [
        item({
          title: "One Piece Box Set 1: Volumes 1-23",
          price: usd("120.00"),
        }),
        item({
          title: "One Piece novel Ace's Story Vol. 1",
          price: usd("9.00"),
        }),
      ],
      "One Piece, Vol. 5",
      "title",
    ),
  ).toEqual(["set 12000"]);
});

// ---------- from the fresh-data review (Nov 2026, 150 web-sourced volumes) ----------

const on = (
  book: string,
  titles: string[],
  by: "isbn" | "title" = "title",
  price = "9.99",
) =>
  formats(
    titles.map((t) => item({ title: t, price: usd(price) })),
    book,
    by,
  );

test("another book ending in the series name, or a spin-off, isn't this series", () => {
  expect(
    on("Battle Royale, Vol. 1", [
      "Kenka Bancho Otome: Love's Battle Royale, Vol. 1",
    ]),
  ).toEqual([]);
  expect(
    on("Spice and Wolf Light Novel, Vol. 1", [
      "Wolf and Parchment: New Theory Spice and Wolf, Vol. 1 light Novel",
    ]),
  ).toEqual([]);
  expect(
    on("Fairy Tail, Vol. 1", ["Fairy Tail S Tales From Fairy Tail Vol 1"]),
  ).toEqual([]);
  // seller words first are fine
  expect(
    on("Battle Royale, Vol. 1", ["NEW Battle Royale Vol. 1 Manga"]),
  ).toEqual(["print 999"]);
});

test("a partial run called complete is a lot, not a box set", () => {
  expect(
    on(
      "The Promised Neverland, Vol. 3",
      ["The Promised Neverland Manga Set - Complete - Vol 1-5, 8 & 20"],
      "title",
      "29.99",
    ),
  ).toEqual([]);
  expect(
    on(
      "The Promised Neverland, Vol. 3",
      [
        "The Promised Neverland Complete Box Set: Includes volumes 1-20 with premium",
      ],
      "title",
      "133.00",
    ),
  ).toEqual(["set 13300"]);
});

test("comma lists and repeated Vol words are several volumes", () => {
  for (const t of [
    "Death Note Volume 1,8,9",
    "Fairy Tail Vol 1, 2, 3",
    "Spy X Family Volume 1, & 2",
    "Overlord, Vol. 1 And Vol. 2 (Light Novel)",
    "86--EIGHTY-SIX,(light novel) Vol 01 - Vol 13",
  ])
    expect(isSingleVolume(t)).toBe(false);
  // an ordinal isn't a range end
  expect(
    isSingleVolume("Fruits Basket, Vol. 23 Volume 23 - 1st Printing"),
  ).toBe(true);
});

test("other languages and rebinds are left out", () => {
  expect(
    on(
      "Naruto, Vol. 20",
      [
        "NARUTO VOLUME 20 (ESPANOL)",
        "Naruto Vol. 20 Panini Italian",
        "Naruto Vol. 20 Manga Original Version From Japan",
        "Naruto Vol. 20 [Royal Edition]",
      ],
      "isbn",
    ),
  ).toEqual([]);
});

test("junk that happens to say novels doesn't make manga copies say manga", () => {
  expect(
    on(".hack//Legend of the Twilight, Vol. 3", [
      ".hack//Legend of the Twilight Vol. 3",
      "Assorted Anime Manga/Novels Lot",
    ]),
  ).toEqual(["print 999"]);
});

test("an omnibus page keeps only its own book", () => {
  const page = "Dragon Ball (3-in-1 Edition), Vol. 1";
  expect(
    on(page, [
      "Dragon Ball (3-in-1 Edition), Vol. 1 & 2 ( 1 2 3 4 5 6 )",
      "Dragon Ball (VIZBIG Edition), Vol. 1",
    ]),
  ).not.toContainEqual(expect.stringMatching(/^print/));
  expect(on(page, ["Dragon Ball (3-in-1 Edition), Vol. 1 Manga"])).toEqual([
    "print 999",
  ]);
  expect(
    on(
      "Vagabond (VIZBIG Edition), Vol. 11",
      ["Vagabond VizBig Edition (Vol. 1-12)"],
      "isbn",
    ),
  ).toEqual([]);
});

test("another edition isn't this volume on a title search", () => {
  expect(
    on("Rave Master, Vol. 1", [
      "Rave Master Volume 1: The Quest Begins (Cine-Manga)",
      "Rave Master Vol 1 Ultimate Edition",
    ]),
  ).toEqual([]);
});

test("real copies worded loosely are kept", () => {
  expect(on("Sailor Moon, Vol. 1", ["Sailor Moon 1"])).toEqual(["print 999"]);
  expect(on("Hellsing, Vol. 10", ["Hellsing 10 by Hirano"])).toEqual([
    "print 999",
  ]);
  expect(on("Naruto, Vol. 20", ["Naruto English Manga Vol. 20"])).toEqual([
    "print 999",
  ]);
  expect(on("Chainsaw Man, Vol. 16", ["CHAINSAW MAN V16"])).toEqual([
    "print 999",
  ]);
  expect(
    on(
      "Fruits Basket, Vol. 23",
      ["Fruits Basket, Vol. 23 Volume 23 - 1st Printing"],
      "isbn",
    ),
  ).toEqual(["print 999"]);
});

test("a Kodansha omnibus page goes by its omnibus number", () => {
  const page = "Attack on Titan Omnibus 9 (Vol. 25-27)";
  expect(titleQueries(page).volume).toBe("Attack on Titan Omnibus vol 9");
  expect(on(page, ["Attack on Titan Omnibus Vol. 9"], "isbn")).toEqual([
    "print 999",
  ]);
  expect(
    on(
      "Death Note Black Edition, Vol. 5",
      ["Death Note Black Edition Manga 5 V Contains Volumes 9 & 10"],
      "isbn",
    ),
  ).toEqual(["print 999"]);
});

test("a box set written with v. counts as books", () => {
  expect(
    on(
      ".hack//Legend of the Twilight, Vol. 2",
      [".hack//Legend of the Twilight Box Set: v. 1-3"],
      "title",
      "40.00",
    ),
  ).toEqual(["set 4000"]);
});

test("a set of the page's own edition, and contents cut short, are read right", () => {
  expect(
    on(
      "Death Note Black Edition, Vol. 5",
      ["Death Note Black Edition Complete English Manga Set Vol 1-6 VIZ"],
      "isbn",
      "100.00",
    ),
  ).toEqual(["set 10000"]);
  expect(
    on(
      "Fullmetal Alchemist (3-in-1 Edition), Vol. 1",
      ["Fullmetal Alchemist 3-In-1 Edition, Vol. 1 : Includes Vols. 1, 2"],
      "isbn",
    ),
  ).toEqual(["print 999"]);
  // two books' contents aren't one book's
  expect(
    on(
      "Dragon Ball (3-in-1 Edition), Vol. 1",
      [
        "Dragon Ball (3-in-1 Edition), Vol. 1: Includes vols. 1, 2 & 3 & Vol 2:  3, 4 & 5",
      ],
      "isbn",
    ),
  ).not.toContainEqual(expect.stringMatching(/^print/));
});

test("another book of the same edition isn't one holding this volume", () => {
  expect(
    on("Ranma 1/2 (2-in-1 Edition), Vol. 9", [
      "Ranma 1/2 (2-in-1 Edition), Vol. 5: Includes Volumes 9 & 10",
    ]),
  ).toEqual([]);
});

// ---------- from the offline review (Nov 2026) ----------

test("a printing, edition, page or book count after a comma isn't another volume", () => {
  for (const t of [
    "Naruto, Vol. 24, 2nd Printing",
    "Spy x Family Vol. 3, 1st Edition",
    "Dragon Ball, Vol. 2, 1st print",
    "Berserk Volume 1, 300 pages",
    "Bleach Vol. 5, 1 Book",
  ])
    expect(isSingleVolume(t)).toBe(true);
  expect(
    listingMatches("Naruto, Vol. 24, 2nd Printing", "Naruto, Vol. 24"),
  ).toBe(true);
  expect(
    on("Naruto, Vol. 24", ["Naruto, Vol. 24, 2nd Printing"], "isbn"),
  ).toEqual(["print 999"]);
  // a real list still is several
  expect(isSingleVolume("Death Note Volume 1, 8, 9")).toBe(false);
});

test("edition pages whose name holds the edition find their own book by title", () => {
  const de = "Death Note Black Edition, Vol. 3";
  for (const t of [
    "Death Note Black Edition Vol 3 Manga",
    "Death Note Black Edition, Vol. 3 Paperback",
    "Death Note Black Edition 3 Viz",
  ])
    expect(on(de, [t])).toEqual(["print 999"]);
  const aot = "Attack on Titan Omnibus 9 (Vol. 25-27)";
  expect(on(aot, ["Attack on Titan Omnibus 9 Kodansha"])).toEqual([
    "print 999",
  ]);
  expect(on(aot, ["Attack on Titan Omnibus 9 Vol 25-27 Kodansha"])).toEqual([
    "print 999",
  ]);
});

test("publishers and formats first, a missing The, and English words aren't foreign", () => {
  expect(
    on("Chainsaw Man, Vol. 5", ["Square Enix Manga Chainsaw Man Vol 5"]),
  ).toEqual(["print 999"]);
  expect(on("Chainsaw Man, Vol. 5", ["Paperback Chainsaw Man Vol. 5"])).toEqual(
    ["print 999"],
  );
  expect(
    on("Vinland Saga, Vol. 5", ["Vertical Comics Vinland Saga Vol 5"]),
  ).toEqual(["print 999"]);
  expect(
    on("The Promised Neverland, Vol. 3", ["Promised Neverland Vol 3 Manga"]),
  ).toEqual(["print 999"]);
  expect(
    on("Frieren, Vol. 3", ["Frieren Vol 3 French Kiss Variant"], "isbn"),
  ).toEqual(["print 999"]);
  expect(
    on("Frieren, Vol. 3", ["Frieren Vol 3 French Edition"], "isbn"),
  ).toEqual([]);
  expect(
    on("Fullmetal Alchemist (Fullmetal Edition), Vol. 3", [
      "Fullmetal Alchemist Fullmetal Edition Vol 3",
    ]),
  ).toEqual(["print 999"]);
});

test("a named edition the page doesn't have, or a Japanese book, isn't kept by title", () => {
  expect(
    on("Vagabond, Vol. 1", [
      "Vagabond Definitive Edition, Vol. 1 by Takehiko Inoue: New",
    ]),
  ).toEqual([]);
  expect(
    on("Sailor Moon, Vol. 12", [
      "Sailor Moon New Edition vol.12 Pretty Guardian  Manga Comic Japan Book",
    ]),
  ).toEqual([]);
  // plain edition words don't count
  expect(
    on("Naruto, Vol. 20", ["Naruto Vol. 20 English Edition Manga"]),
  ).toEqual(["print 999"]);
});

// Seven Seas sells Booty Royale only two volumes to a book, each named by its
// volumes; its page ("…, Book 2") knows which it holds and passes them along
describe("a page for a book named by the volumes it holds", () => {
  const page = "Booty Royale: Never Go Down Without a Fight!, Book 2";
  const held = { from: 3, to: 4, book: 2, byRun: true };
  const NAME = "Booty Royale: Never Go Down Without a Fight!";
  const own = `${NAME} Vols. 3-4`;
  const price = { value: "19.99", currency: "USD" };
  type H = typeof held | { from: number; to: number; book: number } | null;
  const kept = (title: string, by: "isbn" | "title", h: H = held, on = page) =>
    browseOffers([item({ title, price })], on, "US", by, h).map(
      (o) => o.format,
    );

  test("its own listings are the book's price, not a set's", () => {
    expect(kept(own, "isbn")).toEqual(["print"]);
    expect(kept(own, "title")).toEqual(["print"]);
    expect(
      kept(
        "Booty Royale Never Go Down Without A Fight Omnibus Vols 3-4 GN",
        "title",
      ),
    ).toEqual(["print"]);
    // by its own number, as an omnibus
    expect(kept(`${NAME} Manga Omnibus Volume 2`, "isbn")).toEqual(["print"]);
    // its own number before its volumes
    expect(kept(`${NAME} Omnibus 2 - Vol 3-4`, "isbn")).toEqual(["print"]);
    expect(listingMatches(`${NAME} Omnibus 2 - Vol 3-4`, page, held)).toBe(
      true,
    );
    expect(listingMatches(`${NAME} Omnibus 3 - Vol 3-4`, page, held)).toBe(
      false,
    );
    // a hyphen a keyboard hasn't got, and a distributor's code
    expect(kept(`${NAME} Vols. 3‐4`, "isbn")).toEqual(["print"]);
    expect(
      listingMatches(
        `${NAME} GN Vol 02 (Vols 3-4) (MR) (C: 0-1-0)`,
        page,
        held,
      ),
    ).toBe(true);
  });

  test.each([
    ["another book's", `${NAME} Vols. 5-6`],
    ["a lot", `${own} lot`],
    ["two books", `${NAME} Vol 3-4 both books`],
    ["one of them", `${NAME} Vols 3-4 each`],
    ["another series'", "Some Other Manga Vols. 3-4"],
    ["a spin-off's", `Tales of ${NAME} Vols 3-4`],
    ["another edition's", `${NAME} Deluxe Vol 3-4`],
    [
      "another volume's, with the run elsewhere",
      `${NAME} Vol 7 ships in 3-4 days`,
    ],
    ["another omnibus", `${NAME} Omnibus Volume 3`],
  ])("%s isn't", (_, title) => {
    expect(kept(title, "title")).toEqual([]);
    expect(listingMatches(title, page, held)).toBe(false);
  });

  test("without its volumes known, nothing changes", () => {
    expect(kept(own, "title", null)).toEqual([]);
    expect(listingMatches(own, page)).toBe(false);
  });

  // Vinland Saga's books go by their numbers: "Vol 1-2" from a search is as
  // likely its first two books, so only its ISBN vouches for such a listing
  test("a book stores name by its number takes such a listing only by its ISBN", () => {
    const vinland = "Vinland Saga, Book 1";
    const its = { from: 1, to: 2, book: 1 };
    const two = "Vinland Saga Vol 1-2 Hardcover Kodansha Manga";
    expect(kept(two, "title", its, vinland)).toEqual([]);
    expect(listingMatches(two, vinland, its)).toBe(false);
    expect(kept(two, "isbn", its, vinland)).toEqual(["print"]);
    expect(kept("Vinland Saga Books 1-2", "isbn", its, vinland)).toEqual([]);
    // and its own name works as it always has
    expect(kept("Vinland Saga Book 1", "title", its, vinland)).toEqual([
      "print",
    ]);
    expect(titleQueries(vinland, its).volume).toBe("Vinland Saga vol 1");
  });

  test("it's searched for by its volumes", () => {
    expect(titleQueries(page, held).volume).toBe(`${NAME} vol 3-4`);
    expect(shoppingQuery(page, held)).toBe(`${NAME} Vol. 3-4 manga`);
    expect(shoppingQuery(page)).toBe(`${page} manga`);
  });

  test("shops' listings match by its volumes or its own number", () => {
    const fits = (listing: string) => listingMatches(listing, page, held);
    expect(fits(`${own} by Rui Takato (Paperback)`)).toBe(true);
    expect(fits(`${NAME} Manga Omnibus Volume 2`)).toBe(true);
    expect(fits(`${NAME} Vols. 1-16`)).toBe(false);
  });
});

test("a new copy far above the ceiling, found by the ISBN, is a resold one", () => {
  const book = "Booty Royale: Never Go Down Without a Fight!, Book 6";
  const held = { from: 11, to: 12, book: 6, byRun: true };
  const listing = (value: string, conditionId = "1000") =>
    item({
      title: "Booty Royale Omnibus Vol 11-12 Eng Manga Martial Arts",
      conditionId,
      price: { value, currency: "USD" },
    });
  const found = (value: string, by: "isbn" | "title" = "isbn") =>
    browseOffers([listing(value)], book, "US", by, held).map(
      (o) => `${o.condition} ${o.priceCents}`,
    );
  expect(found("100.00")).toEqual(["marketplace 10000"]);
  // a normal price is a new copy, as ever
  expect(found("19.99")).toEqual(["new 1999"]);
  // as dear as a used copy may be, and no dearer
  expect(found("600.00")).toEqual([]);
  expect(found("500.00")).toEqual(["marketplace 50000"]);
  expect(found("500.01")).toEqual([]);
  expect(found("75.00")).toEqual(["new 7500"]);
  expect(found("75.01")).toEqual(["marketplace 7501"]);
  expect(found("1.50")).toEqual([]);
  // a plain copy still; a normal one beside it comes back too, to be judged
  const both = browseOffers(
    [listing("19.99"), listing("100.00")],
    book,
    "US",
    "isbn",
    held,
  );
  expect(both.map((o) => `${o.format} ${o.condition} ${o.priceCents}`)).toEqual(
    ["print new 1999", "print marketplace 10000"],
  );
  // eBay.ca's, in Canadian dollars
  const ca = (value: string) =>
    browseOffers(
      [
        item({
          title: "Booty Royale Omnibus Vol 11-12",
          price: { value, currency: "CAD" },
          itemWebUrl: "https://www.ebay.ca/itm/1",
        }),
      ],
      book,
      "CA",
      "isbn",
      held,
    ).map((o) => `${o.condition} ${o.priceCents}`);
  expect(ca("105.00")).toEqual(["new 10500"]);
  expect(ca("105.01")).toEqual(["marketplace 10501"]);
  expect(ca("700.00")).toEqual(["marketplace 70000"]);
  expect(ca("700.01")).toEqual([]);
  // an ordinary volume's too, by its ISBN; never from a title search
  const plain = (by: "isbn" | "title") =>
    browseOffers(
      [item({ price: { value: "100.00", currency: "USD" } })],
      title,
      "US",
      by,
    ).map((o) => `${o.condition} ${o.priceCents}`);
  expect(plain("isbn")).toEqual(["marketplace 10000"]);
  // dear for being signed or graded, or for what comes with it: not kept
  for (const why of [
    "SIGNED by author",
    "CGC 9.8 graded",
    "Exclusive Variant Cover",
    "Collector's Edition",
    "with Figure",
    "1st Print",
  ])
    expect(
      browseOffers(
        [
          item({
            title: `Jujutsu Kaisen, Vol. 1 ${why}`,
            price: { value: "100.00", currency: "USD" },
          }),
        ],
        title,
        "US",
        "isbn",
      ),
    ).toEqual([]);
  expect(plain("title")).toEqual([]);
});

test("a search names a place to ship to, so calculated shipping comes back", () => {
  expect(searchFilter("US")).toBe(
    "buyingOptions:{FIXED_PRICE},deliveryCountry:US,deliveryPostalCode:66101,itemLocationCountry:US",
  );
  expect(searchFilter("CA")).toBe(
    "buyingOptions:{FIXED_PRICE},deliveryCountry:CA,deliveryPostalCode:M5V2T6",
  );
  // the cost eBay then gives is the listing's shipping
  const [offer] = browseOffers(
    [
      item({
        shippingOptions: [
          {
            shippingCostType: "CALCULATED",
            shippingCost: { value: "4.39", currency: "USD" },
          },
        ],
      } as ItemSummary),
    ],
    title,
    "US",
  );
  expect(offer?.shippingCents).toBe(439);
  // eBay.ca's, in Canadian dollars only
  const ca = (shippingOptions: unknown) =>
    browseOffers(
      [
        item({
          price: { value: "12.99", currency: "CAD" },
          itemWebUrl: "https://www.ebay.ca/itm/1",
          shippingOptions,
        } as ItemSummary),
      ],
      title,
      "CA",
    )[0]?.shippingCents;
  const cost = (type: string, value: string, currency: string) => ({
    shippingCostType: type,
    shippingCost: { value, currency },
  });
  expect(
    ca([cost("CALCULATED", "6.50", "CAD"), cost("FIXED", "2.00", "USD")]),
  ).toBe(650);
  expect(ca([cost("FIXED", "4.00", "USD")])).toBeNull();
});
