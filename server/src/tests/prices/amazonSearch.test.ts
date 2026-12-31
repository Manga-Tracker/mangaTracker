// Amazon's whole look at a book (prices/providers/serpapiStores.ts), with
// SerpApi faked: no search is spent. Built on its real answers of 2026-12-24
// to 31
import { jest } from "@jest/globals";

let answers: Record<string, object> = {};
let asked: string[] = [];
jest.unstable_mockModule("../../prices/providers/serpapiClient.js", () => ({
  serpApiEnabled: () => true,
  searchSerpApi: async (params: Record<string, string>) => {
    asked.push(params.engine!);
    const answer = answers[params.engine!];
    if (answer instanceof Error) throw answer;
    return answer ?? { error: "hasn't returned any results" };
  },
}));
const { amazonSearch, isbn13Of } =
  await import("../../prices/providers/serpapiStores.js");

const look = async (isbn13: string, title: string, given: typeof answers) => {
  answers = given;
  asked = [];
  const others: Record<string, number[]> = {};
  const offers = await amazonSearch.fetchOffers(
    isbn13,
    AbortSignal.timeout(5000),
    { isbn13, title },
    (other, copies) => (others[other] = copies.map((o) => o.priceCents)),
  );
  return {
    offers: offers.map((o) => `${o.format} ${o.condition} ${o.priceCents}`),
    urls: offers.map((o) => o.url),
    others,
    asked,
  };
};
const rows = (...organic_results: object[]) => ({
  amazon: { organic_results },
});
const sellers = (asin: string) =>
  `https://www.amazon.com/gp/offer-listing/${asin}/ref=sr_1_1_olp`;
const page = (asin: string, purchase_options: object) => ({
  amazon_product: { product_results: { asin }, purchase_options },
});

const JAGAAAN = ["9781419786389", "Jagaaan Volume 1"] as const;
const single = (over: object = {}) => ({
  single_offer: { extracted_price: 7.7, stock: "In Stock", ...over },
});

test("a book Amazon's search doesn't know is read from its own page", async () => {
  const found = await look(...JAGAAAN, page("1419786385", single()));
  expect(found.offers).toEqual(["print new 770"]);
  expect(found.urls[0]).toMatch(/^https:\/\/www\.amazon\.com\/dp\/1419786385/);
  expect(found.asked).toEqual(["amazon", "amazon_product"]);
});

test("only a new copy that can be bought counts on that page", async () => {
  const offersOf = async (options: object, asin = "1419786385") =>
    (await look(...JAGAAAN, page(asin, options))).offers;
  // Vagabond 34: the page's own price is a used copy's
  expect(
    await offersOf(single({ caption: "Used: Very Good", stock: "In stock" })),
  ).toEqual([]);
  expect(await offersOf(single({ caption: "Collectible: Good" }))).toEqual([]);
  expect(await offersOf(single({ stock: "Currently unavailable." }))).toEqual(
    [],
  );
  // both kinds: the new one
  expect(
    await offersOf({
      buy_used: { extracted_price: 4 },
      buy_new: { extracted_price: 9.5 },
    }),
  ).toEqual(["print new 950"]);
  // no stock said (Vagabond Definitive 4), still on sale
  expect(await offersOf(single({ stock: undefined }))).toEqual([
    "print new 770",
  ]);
  expect(await offersOf({})).toEqual([]);
  expect(await offersOf(single({ extracted_price: "7.70" }))).toEqual([]);
  // Amazon sent us to another book's page
  expect(await offersOf(single(), "1419786393")).toEqual([]);
  // no page at all
  expect((await look(...JAGAAAN, {})).offers).toEqual([]);
});

test('the page not answering is a plain failure, never "no price"', async () => {
  // a slow answer's own name would have both searches paid again in an hour
  const slow = Object.assign(new Error("slow"), { name: "TimeoutError" });
  await expect(
    look(...JAGAAAN, { amazon_product: slow }),
  ).rejects.toMatchObject({ name: "Error", cause: slow });
});

test("no second search for a book it knows, sold out or not", async () => {
  // Dorohedoro 10: only the Kindle edition is on sale
  const kindle = await look(
    "9781421568324",
    "Dorohedoro, Vol. 10",
    rows({
      asin: "B00KC2GI9O",
      title: "Dorohedoro, Vol. 10",
      link_clean:
        "https://www.amazon.com/Dorohedoro-Vol-10-ebook/dp/B00KC2GI9O/",
      extracted_price: 8.99,
    }),
  );
  expect(kindle.offers).toEqual(["ebook new 899"]);
  expect(kindle.asked).toEqual(["amazon"]);
  // Vagabond 34: its own row, with no price
  const none = await look(
    "9781421549309",
    "Vagabond, Vol. 34",
    rows({ asin: "1421549301", title: "Vagabond, Vol. 34 (34)" }),
  );
  expect(none.offers).toEqual([]);
  expect(none.asked).toEqual(["amazon"]);
  // a 979 book has no code to open a page by
  const no10 = await look("9798902096511", "Some Manga, Vol. 1", {});
  expect(no10.asked).toEqual(["amazon"]);
});

const vizbig3 = (hardcover: object = {}) => ({
  asin: "1421522454",
  title: "Vagabond (VIZBIG Edition), Vol. 3",
  extracted_price: 18.74,
  purchase_options: [
    {
      type: "Paperback",
      extracted_primary_price: 18.74,
      more_buying_choices_link: sellers("1421522454"),
    },
    {
      type: "Hardcover",
      extracted_primary_price: 32.4,
      more_buying_choices_link: sellers("1974755207"),
      ...hardcover,
    },
  ],
});

test("the other format's price goes to its own book, both ways round", async () => {
  const paperback = await look(
    "9781421522456",
    "Vagabond (VIZBIG Edition), Vol. 3",
    rows(vizbig3()),
  );
  expect(paperback.offers).toEqual(["print new 1874"]);
  expect(paperback.others).toEqual({ "9781974755202": [3240] });
  const hardcover = await look(
    "9781974755202",
    "Vagabond Definitive Edition, Vol. 3",
    rows(vizbig3()),
  );
  expect(hardcover.offers).toEqual(["print new 3240"]);
  expect(hardcover.others).toEqual({ "9781421522456": [1874] });
  expect(hardcover.asked).toEqual(["amazon"]);
});

test("another book's price needs its own code, and never a Kindle's", async () => {
  const othersOf = async (row: object) =>
    (
      await look(
        "9781421522456",
        "Vagabond (VIZBIG Edition), Vol. 3",
        rows(row),
      )
    ).others;
  // VIZBIG 2 and 4: Amazon gives the hardcover no code
  expect(
    await othersOf(vizbig3({ more_buying_choices_link: undefined })),
  ).toEqual({});
  expect(
    await othersOf(
      vizbig3({ more_buying_choices_link: sellers("B0CB7NDKQV") }),
    ),
  ).toEqual({});
  expect(
    await othersOf(vizbig3({ type: "Kindle", extracted_primary_price: 9.99 })),
  ).toEqual({});
  expect(
    await othersOf(vizbig3({ extracted_primary_price: undefined })),
  ).toEqual({});
  // a set's price isn't a volume's
  expect(await othersOf(vizbig3({ extracted_primary_price: 250 }))).toEqual({});
  // a row whose price another code claims isn't taken for the row's own
  expect(
    await othersOf({
      asin: "1974700000",
      title: "Something else",
      extracted_price: 12,
      purchase_options: [
        {
          type: "Paperback",
          extracted_primary_price: 12,
          more_buying_choices_link: sellers("1974755207"),
        },
      ],
    }),
  ).toEqual({ "9781974755202": [1200] });
});

test("an ISBN-10 and its ISBN-13", () => {
  expect(isbn13Of("1419786385")).toBe("9781419786389");
  expect(isbn13Of("159116978X")).toBe("9781591169789");
  for (const not of ["1419786384", "B00KC2GI9O", "", "14197863855"])
    expect(isbn13Of(not)).toBeNull();
});
