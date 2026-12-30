// Trimmed from real SerpApi responses saved on 2026-11-02: no search is spent here
import { jest } from "@jest/globals";

async function load(env: Record<string, string> = {}) {
  jest.resetModules();
  Object.assign(process.env, env);
  const stores = await import("../../prices/providers/serpapiStores.js");
  const links = await import("../../prices/stores/storeLinks.js");
  return { ...stores, ...links };
}

afterEach(() => {
  delete process.env.AMAZON_ASSOCIATE_TAG;
  delete process.env.EBAY_CAMPAIGN_ID;
});

const US = "Located in United States";
const listing = (over: object) => ({
  title: "Chainsaw Man, Vol. 6",
  product_id: "406889406962",
  link: "https://www.ebay.com/itm/406889406962?_skw=9781974720712&hash=abc",
  condition: "Pre-Owned",
  location: US,
  price: { raw: "$6.35", extracted: 6.35 },
  ...over,
});

test("eBay keeps the cheapest new and used copy, at the book's own price", async () => {
  const { ebayOffers } = await load();
  const offers = ebayOffers(
    [
      listing({ price: { extracted: 7.03 } }),
      listing({ price: { extracted: 2.25 } }),
      listing({ condition: "Brand New", price: { extracted: 11 } }),
      listing({ condition: "New (Other)", price: { extracted: 9 } }),
    ],
    "Chainsaw Man, Vol. 6",
  );
  expect(offers.map((o) => [o.condition, o.priceCents])).toEqual([
    ["used", 225],
    ["new", 1100],
  ]);
  expect(offers.every((o) => o.store === "eBay")).toBe(true);
});

test("eBay titles can be worded any way, but not say they're something else", async () => {
  const { ebayOffers } = await load();
  const kept = (title: string, over: object = {}) =>
    ebayOffers([listing({ title, ...over })], "Chainsaw Man, Vol. 6").length;
  expect(kept("Fujimoto Tatsuki Chainsaw Man 6 (Paperback)")).toBe(1);
  expect(kept("Chainsaw Man Manga Set English Volumes 1-21 Paperback")).toBe(0);
  expect(kept("Spy X Family, Vol. 1 and 2 by Endo, Tatsuya")).toBe(0);
  expect(kept("Chainsaw Man Vol. 7")).toBe(0);
  expect(kept("Chainsaw Man Vol.6 Japanese Manga")).toBe(0);
  expect(kept("Fujimoto Chainsaw Man 6 (Paperback) (UK IMPORT)")).toBe(0);
  expect(kept("Chainsaw Man", { location: "Located in India" })).toBe(0);
  expect(kept("Chainsaw Man", { price: { extracted: 900 } })).toBe(0);
  expect(kept("Chainsaw Man", { price: { from: { extracted: 6 } } })).toBe(0);
});

test("eBay rows open the exact listing with our campaign", async () => {
  const { ebayOffers, isAffiliateUrl } = await load({
    EBAY_CAMPAIGN_ID: "1234567890",
  });
  const { url } = ebayOffers([listing({})], "Chainsaw Man, Vol. 6")[0]!;
  expect(url).toContain("https://www.ebay.com/itm/406889406962?");
  expect(url).toContain("campid=1234567890");
  expect(url).not.toContain("_skw");
  expect(isAffiliateUrl(url)).toBe(true);
});

test("the ISBN-10 is worked out, check digit X included", async () => {
  const { isbn10Of } = await load();
  expect(isbn10Of("9781974720712")).toBe("1974720713");
  expect(isbn10Of("9781591169789")).toBe("159116978X");
  expect(isbn10Of("9798855439434")).toBeNull();
});

test("Amazon splits print from Kindle and skips sets and unavailable books", async () => {
  const { amazonOffers, isAffiliateUrl } = await load({
    AMAZON_ASSOCIATE_TAG: "test-20",
  });
  const offers = amazonOffers(
    [
      {
        asin: "159116978X",
        title: "Case Closed, Vol. 7",
        link_clean: "https://www.amazon.com/Case-Closed/dp/159116978X/",
        extracted_price: 9.59,
      },
      {
        asin: "B00F3HGKJK",
        title: "Case Closed, Vol. 7",
        link_clean: "https://www.amazon.com/Case-Closed-ebook/dp/B00F3HGKJK/",
        extracted_price: 6.29,
      },
      { asin: "B0DZCVWV5S", title: "Case Closed, Vol. 7" },
      {
        asin: "B09V77GVFN",
        title: "Case Closed Vol. 1-9 Bundle Set",
        extracted_price: 69.99,
      },
    ],
    "9781591169789",
    "Case Closed, Vol. 7",
  );
  expect(offers.map((o) => [o.format, o.priceCents])).toEqual([
    ["print", 959],
    ["ebook", 629],
  ]);
  expect(offers[0]!.url).toBe(
    "https://www.amazon.com/dp/159116978X?tag=test-20",
  );
  expect(isAffiliateUrl(offers[0]!.url)).toBe(true);
});

test("Amazon's exact ISBN counts even when the title reads differently", async () => {
  const { amazonOffers } = await load();
  const [offer] = amazonOffers(
    [{ asin: "1974720713", title: "Chainsaw Man 6", extracted_price: 8.99 }],
    "9781974720712",
    "Chainsaw Man, Vol. 6",
  );
  expect(offer?.priceCents).toBe(899);
});

test("a store's Google rows go only once it has a direct row", async () => {
  const { preferDirectRows } = await load();
  const google = "https://www.google.com/search?ibp=oshop";
  const rows = [
    { store: "eBay", url: "https://www.ebay.com/itm/1" },
    { store: "eBay - a_seller", url: google },
    { store: "Amazon.com", url: google },
    { store: "Walmart - Seller", url: google },
    { store: "Target", url: google },
  ];
  expect(preferDirectRows(rows).map((o) => o.store)).toEqual([
    "eBay",
    "Amazon.com",
    "Walmart - Seller",
    "Target",
  ]);
  const withAmazon = [
    ...rows,
    { store: "Amazon", url: "https://www.amazon.com/dp/1" },
  ];
  expect(preferDirectRows(withAmazon).map((o) => o.store)).not.toContain(
    "Amazon.com",
  );
});

test("a book named by its volumes is its page's own, found by its ISBN", async () => {
  const { ebayOffers } = await load();
  const page = "Booty Royale: Never Go Down Without a Fight!, Book 2";
  const kept = (title: string, held?: { from: number; to: number }) =>
    ebayOffers([listing({ title })], page, held).length;
  const own = "Booty Royale: Never Go Down Without a Fight! Vols. 3-4";
  expect(kept(own, { from: 3, to: 4 })).toBe(1);
  expect(kept("Booty Royale Vols. 1-16 complete set", { from: 3, to: 4 })).toBe(
    0,
  );
  expect(kept("Booty Royale Vols. 5-6", { from: 3, to: 4 })).toBe(0);
  expect(kept("Booty Royale Manga Omnibus Volume 2", { from: 3, to: 4 })).toBe(
    1,
  );
  expect(kept("Booty Royale Omnibus Volume 3", { from: 3, to: 4 })).toBe(0);
  // its volumes not known: as before
  expect(kept(own)).toBe(0);
});

test("Amazon's listing of a book named by its volumes is its price", async () => {
  const { amazonOffers } = await load();
  const page = "Booty Royale: Never Go Down Without a Fight!, Book 2";
  const held = { from: 3, to: 4, book: 2, byRun: true };
  const found = (title: string, h?: typeof held) =>
    amazonOffers(
      [{ asin: "B000000001", title, extracted_price: 17.99 }],
      "9781648274954",
      page,
      h,
    ).length;
  const own = "Booty Royale: Never Go Down Without a Fight! Vols. 3-4";
  expect(found(own, held)).toBe(1);
  expect(found(own)).toBe(0);
  for (const not of ["3-6", "1-4", "3-4 & 7-8", "5-6"])
    expect(found(own.replace("3-4", not), held)).toBe(0);
  expect(found(`${own} pick your volume`, held)).toBe(0);
});

test("Amazon's listing of a manga sold whole in one book, under its bare name", async () => {
  const { amazonOffers } = await load();
  const page = "Look Back, Vol. 1";
  const whole = { authors: "Tatsuki Fujimoto" };
  const found = (title: string, w?: typeof whole) =>
    amazonOffers(
      [{ asin: "B000000002", title, extracted_price: 9.99 }],
      "9781974734641",
      page,
      null,
      w,
    ).length;
  expect(found("Look Back", whole)).toBe(1);
  expect(found("Look Back by Tatsuki Fujimoto (Paperback)", whole)).toBe(1);
  expect(found("Look Back")).toBe(0);
  expect(found("Look Back in Anger", whole)).toBe(0);
  expect(found("Look Back [Blu-ray]", whole)).toBe(0);
});

// ---------- from SerpApi's saved answers of 2026-12-24 to 27 ----------

const sellers = (asin: string) =>
  `https://www.amazon.com/gp/offer-listing/${asin}/ref=sr_1_1_olp`;
const vizbig = (hardcover: object) => ({
  asin: "1421522454",
  title: "Vagabond (VIZBIG Edition), Vol. 3",
  link_clean: "https://www.amazon.com/Vagabond/dp/1421522454/",
  extracted_price: 18.74,
  purchase_options: [
    {
      type: "Paperback",
      extracted_primary_price: 18.74,
      more_buying_choices_link: sellers("1421522454"),
    },
    { type: "Hardcover", extracted_primary_price: 32.4, ...hardcover },
  ],
});
const DEFINITIVE = "Vagabond Definitive Edition, Vol. 3";

test("a deluxe book filed as another edition's hardcover gets that price", async () => {
  const { amazonOffers } = await load();
  const found = (hardcover: object, title = DEFINITIVE) =>
    amazonOffers([vizbig(hardcover)], "9781974755202", title).map((o) => [
      o.format,
      o.priceCents,
      o.url,
    ]);
  const own = [["print", 3240, "https://www.amazon.com/dp/1974755207"]];
  // named by its own code, or with no code given
  expect(found({ more_buying_choices_link: sellers("1974755207") })).toEqual(
    own,
  );
  expect(found({})).toEqual(own);
  // another book's hardcover, another number, or a page that isn't a deluxe
  expect(found({ more_buying_choices_link: sellers("1974700000") })).toEqual(
    [],
  );
  expect(found({}, "Vagabond Definitive Edition, Vol. 4")).toEqual([]);
  expect(found({}, "Real Definitive Edition, Vol. 3")).toEqual([]);
  expect(found({ extracted_primary_price: undefined })).toEqual([]);
});

test("a plain volume filed as another book's paperback gets that price", async () => {
  const { amazonOffers } = await load();
  const offers = amazonOffers(
    [
      {
        asin: "1646516397",
        title: "Parasyte Full Color Collection 1",
        extracted_price: 14.51,
        purchase_options: [
          {
            type: "Hardcover",
            extracted_primary_price: 14.51,
            more_buying_choices_link: sellers("1646516397"),
          },
          { type: "Kindle", extracted_primary_price: 0 },
          {
            type: "Paperback",
            extracted_primary_price: 8.24,
            more_buying_choices_link: sellers("1612620736"),
          },
        ],
      },
    ],
    "9781612620732",
    "Parasyte, Vol. 1",
  );
  expect(offers.map((o) => o.priceCents)).toEqual([824]);
});

test("a book with no copy on sale isn't given its Kindle price", async () => {
  const { amazonOffers } = await load();
  const [offer] = amazonOffers(
    [
      {
        asin: "1634428129",
        title: "March Comes in Like a Lion, Volume 1 (Sangatsu no Lion)",
        extracted_price: 7.99,
        purchase_options: [
          { type: "Paperback" },
          { type: "Kindle", extracted_primary_price: 7.99 },
        ],
      },
    ],
    "9781634428125",
    "March Comes in Like a Lion, Vol. 1",
  );
  expect(offer?.format).toBe("ebook");
});

test("a 979 book, which has no ISBN-10, is known by its whole title", async () => {
  const { amazonOffers } = await load();
  const found = (listed: string, title: string) =>
    amazonOffers(
      [
        {
          asin: "B0FX82VXJD",
          title: listed,
          extracted_price: 12.11,
          purchase_options: [
            { type: "Paperback", extracted_primary_price: 12.11 },
          ],
        },
      ],
      "9798888774489",
      title,
    ).length;
  expect(found("Gachiakuta 11", "Gachiakuta 11")).toBe(1);
  expect(found("Gachiakuta 11", "Gachiakuta, Vol. 11")).toBe(1);
  const dai = "Dai Dark Deluxe Edition 1 (Vol. 1-3 Hardcover Omnibus)";
  expect(found(dai, "Dai Dark Deluxe 1")).toBe(1);
  expect(found("Gachiakuta 11 (Paperback)", "Gachiakuta 11")).toBe(1);
  expect(found("Gachiakuta 11 (Gachiakuta)", "Gachiakuta 11")).toBe(1);
  expect(found("[Oshi no Ko] 14", "[Oshi No Ko], Vol. 14")).toBe(1);
  expect(found("Spice & Wolf 5", "Spice and Wolf, Vol. 5")).toBe(1);
  expect(found("Solo Leveling 3", "Solo Leveling Light Novel, Vol. 3")).toBe(0);
  expect(found("Dai Dark Deluxe 1 (Vol. 4-6)", "Dai Dark Deluxe 1")).toBe(0);
  expect(found(dai, "Dai Dark, Vol. 1")).toBe(0);
  expect(found(dai, "Dai Dark Deluxe 2")).toBe(0);
  for (const not of [
    "Gachiakuta 12",
    "Gachiakuta",
    "Gachiakuta Manga Series 11-Book Collection Set (Vol.1 to Vol.11)",
    "Gachiakuta 11 (Spanish Edition)",
    "Gachiakuta Zero 11",
    "Gachiakuta 10 & 11",
    "Gachiakuta 11 (Vol. 1-11)",
    "Gachiakuta 11 (11 Books)",
    "Gachiakuta 11 (Volume 12)",
    "Gachiakuta 11 (Special Edition)",
    "Gachiakuta 11 [Turkish Edition]",
    "Gachiakuta 11 (Art Book)",
    "Gachiakuta 11 (Blu-ray)",
    "Gachiakuta 11 (한국어판)",
    "Gachiakuta 11 (Русское издание)",
  ])
    expect([not, found(not, "Gachiakuta 11")]).toEqual([not, 0]);
  // a 978 book has its ISBN-10, so its title alone is held to more
  const { amazonOffers: again } = await load();
  expect(
    again(
      [{ asin: "B0FX82VXJD", title: "Gachiakuta 11", extracted_price: 12 }],
      "9781974720712",
      "Gachiakuta 11",
    ),
  ).toEqual([]);
});

test("a hardcover with no code counts only for a book made in hardcover", async () => {
  const { amazonOffers } = await load();
  const found = (rows: object[], title = DEFINITIVE) =>
    amazonOffers(rows, "9781974755202", title).map((o) => o.priceCents);
  // the same listing twice is still one price
  expect(found([vizbig({}), vizbig({})])).toEqual([3240]);
  const named = (title: string) => [{ ...vizbig({}), title }];
  expect(
    found(
      named("Fruits Basket Ultimate Edition, Vol. 2"),
      "Fruits Basket Collector's Edition, Vol. 2",
    ),
  ).toEqual([]);
  expect(found(named("Vagabond Omnibus, Vol. 3 (Spanish Edition)"))).toEqual(
    [],
  );
  // a link we can't read isn't no link
  expect(
    found([vizbig({ more_buying_choices_link: "https://www.amazon.com/x" })]),
  ).toEqual([]);
});

test("a paperback on sale behind the Kindle's price is found too", async () => {
  const { amazonOffers } = await load();
  const found = (
    asin: string,
    title: string,
    isbn13: string,
    price: number | undefined,
    code?: string,
  ) =>
    amazonOffers(
      [
        {
          asin,
          title,
          extracted_price: price,
          purchase_options: [
            { type: "Kindle", extracted_primary_price: price ?? 7 },
            {
              type: "Paperback",
              extracted_primary_price: 9,
              ...(code && { more_buying_choices_link: sellers(code) }),
            },
          ],
        },
      ],
      isbn13,
      title,
    ).map((o) => [o.format, o.priceCents]);
  const chainsaw = ["1974720713", "Chainsaw Man, Vol. 6", "9781974720712"];
  const [asin, title, isbn13] = chainsaw as [string, string, string];
  const both = [
    ["ebook", 700],
    ["print", 900],
  ];
  expect(found(asin, title, isbn13, 7)).toEqual(both);
  expect(found(asin, title, isbn13, 7, asin)).toEqual(both);
  expect(found(asin, title, isbn13, undefined)).toEqual([["print", 900]]);
  expect(found(asin, title, isbn13, 0)).toEqual([["print", 900]]);
  // another book's paperback
  expect(found(asin, title, isbn13, 7, "1974700000")).toEqual([both[0]]);
  expect(found("B0FX82VXJD", "Gachiakuta 11", "9798888774489", 7)).toEqual(
    both,
  );
});

test("a sold-out omnibus isn't given the deluxe hardcover's price", async () => {
  const { amazonOffers } = await load();
  const found = (price: number | undefined, options: object[]) =>
    amazonOffers(
      [{ ...vizbig({}), extracted_price: price, purchase_options: options }],
      "9781421522456",
      "Vagabond VIZBIG Edition, Vol. 3",
    ).map((o) => [o.format, o.priceCents]);
  const hardcover = { type: "Hardcover", extracted_primary_price: 32.4 };
  expect(found(undefined, [{ type: "Paperback" }, hardcover])).toEqual([]);
  expect(found(undefined, [hardcover])).toEqual([]);
  expect(
    found(12.99, [
      { type: "Kindle", extracted_primary_price: 12.99 },
      { type: "Paperback" },
      hardcover,
    ]),
  ).toEqual([["ebook", 1299]]);
});

test("one odd row doesn't lose the search's other prices", async () => {
  const { amazonOffers } = await load();
  const good = vizbig({ more_buying_choices_link: sellers("1974755207") });
  for (const odd of [
    null,
    { asin: "B000000001", title: 5, extracted_price: 9 },
    { asin: "B000000001", purchase_options: [null] },
    { asin: "B000000001", purchase_options: "none" },
    {
      asin: "B000000001",
      purchase_options: [
        {
          type: "Paperback",
          extracted_primary_price: 9,
          more_buying_choices_link: 5,
        },
      ],
    },
  ])
    expect(
      amazonOffers([odd as never, good], "9781974755202", DEFINITIVE).map(
        (o) => o.priceCents,
      ),
    ).toEqual([3240]);
});

test("the book's own code beats a cheaper copy found by title", async () => {
  const { amazonOffers } = await load();
  const offers = amazonOffers(
    [
      {
        asin: "1421540185",
        title: "Fullmetal Alchemist (3-in-1 Edition), Vol. 2",
        extracted_price: 13,
        purchase_options: [
          { type: "Paperback", extracted_primary_price: 13 },
          {
            type: "Hardcover",
            extracted_primary_price: 17,
            more_buying_choices_link: sellers("1421599791"),
          },
        ],
      },
    ],
    "9781421599793",
    "Fullmetal Alchemist: Fullmetal Edition, Vol. 2",
  );
  expect(offers.map((o) => o.priceCents)).toEqual([1700]);
});

test("an audiobook's price isn't the book's", async () => {
  const { amazonOffers } = await load();
  expect(
    amazonOffers(
      [
        {
          asin: "B0FX82VXJD",
          title: "Gachiakuta 11",
          extracted_price: 14.99,
          purchase_options: [
            { type: "Audible Audiobook", extracted_primary_price: 14.99 },
          ],
        },
      ],
      "9798888774489",
      "Gachiakuta 11",
    ),
  ).toEqual([]);
});
