// Reading Canadian results, shaped like real SerpApi answers for Chainsaw Man Vol. 1
import {
  believableOffers,
  ebayCaOffers,
  shoppingOffers,
} from "../../prices/canada/canadaOffers.js";
import { isKnownCanadaShop } from "../../prices/canada/canadaLinks.js";
import { buyableNow, knownShopsFirst } from "../../prices/stores/storeLinks.js";

const TITLE = "Chainsaw Man, Vol. 1";

describe("Google Shopping, Canada", () => {
  const offers = shoppingOffers(
    [
      {
        source: "Amazon CA",
        title: "Chainsaw Man - Vol. 1",
        extracted_price: 15.99,
        product_link: "a",
      },
      {
        source: "Indigo Books & Music",
        title: "Chainsaw Man, Vol. 1",
        extracted_price: 13.95,
      },
      {
        source: "eBay - otouta_86",
        title: "Chainsaw Man Vol.1-23 Manga Comics【japanese Origin",
        extracted_price: 20.94,
      },
      {
        source: "Amazon CA",
        title: "Chainsaw Man 1 (Jump Comics)",
        extracted_price: 23.64,
      },
      {
        source: "Bookbot.com",
        title: "Chainsaw Man, Vol. 1",
        extracted_price: 8.9,
      },
    ],
    TITLE,
  );
  const stores = offers.map((o) => `${o.store} ${o.priceCents}`);

  test("keeps the single English volume from each store, in Canadian dollars", () => {
    expect(stores).toEqual(
      expect.arrayContaining(["Amazon.ca 1599", "Indigo Books & Music 1395"]),
    );
    expect(offers.every((o) => o.currency === "CAD")).toBe(true);
  });

  test("with Amazon.ca and Indigo there, a shop nobody knows goes", () => {
    const withBookbot = [
      ...offers,
      ...shoppingOffers(
        [
          {
            source: "Bookbot",
            title: TITLE,
            extracted_price: 9,
            link: "https://bookbot.example/x",
          },
        ] as never,
        TITLE,
      ),
    ];
    // kept when found, pushed out once Canada's stores are first
    expect(withBookbot.some((o) => o.store === "Bookbot")).toBe(true);
    expect(
      knownShopsFirst(withBookbot, isKnownCanadaShop, buyableNow).some(
        (o) => o.store === "Bookbot",
      ),
    ).toBe(false);
  });

  test("drops sets and Japanese editions", () => {
    expect(stores.some((s) => s.includes("2094") || s.includes("2364"))).toBe(
      false,
    );
  });
});

describe("eBay.ca", () => {
  test("a price is the book's own: shipping is never added", () => {
    const offers = ebayCaOffers(
      [
        {
          title: "Chainsaw Man, Vol. 1",
          product_id: "1",
          condition: "Pre-Owned",
          price: { extracted: 10.35 },
        },
        {
          title: "Chainsaw Man, Vol. 1",
          product_id: "2",
          condition: "Brand New",
          price: { extracted: 12 },
        },
        {
          title: "Chainsaw Man, Vol. 1",
          product_id: "3",
          price: { extracted: 11 },
        },
      ],
      TITLE,
    );
    expect(offers.map((o) => [o.condition, o.priceCents, o.url])).toEqual(
      expect.arrayContaining([
        ["used", 1035, "https://www.ebay.ca/itm/1"],
        ["new", 1200, "https://www.ebay.ca/itm/2"],
      ]),
    );
    expect(offers).toHaveLength(2);
  });
});

test("cheapest first, without new copies we don't believe", () => {
  const sorted = believableOffers([
    {
      store: "Indigo",
      format: "print",
      condition: "new",
      priceCents: 1395,
      currency: "CAD",
      inStock: true,
      url: null,
    },
    {
      store: "Amazon.ca",
      format: "print",
      condition: "new",
      priceCents: 1599,
      currency: "CAD",
      inStock: true,
      url: null,
    },
    {
      store: "Odd Seller",
      format: "print",
      condition: "new",
      priceCents: 200,
      currency: "CAD",
      inStock: true,
      url: null,
    },
  ]);
  expect(sorted.map((o) => o.store)).toEqual(["Indigo", "Amazon.ca"]);
});

describe("Google Shopping, Canada: straight to the store", () => {
  const GOOGLE = "https://www.google.ca/search?ibp=oshop&q=x";
  const kept = (rows: object[]) =>
    shoppingOffers(rows as never, TITLE).map((o) => o.store);

  test("the anime on disc and stores selling from Japan go", () => {
    expect(
      kept([
        {
          source: "Solaris Japan",
          title: "Chainsaw Man Vol. 1 Blu-ray Limited Edition",
          extracted_price: 40,
          link: "https://solarisjapan.com/products/x",
        },
        {
          source: "Mercari Japan",
          title: "Chainsaw Man, Vol. 1",
          extracted_price: 9,
          link: "https://jp.mercari.com/item/x",
        },
      ]),
    ).toEqual([]);
  });

  test("a shop we can't send people straight to goes; its own link keeps it", () => {
    expect(
      kept([
        {
          source: "Some Shop",
          title: "Chainsaw Man, Vol. 1",
          extracted_price: 12,
          product_link: GOOGLE,
        },
        {
          source: "Another Shop",
          title: "Chainsaw Man, Vol. 1",
          extracted_price: 13,
          link: "https://anothershop.example/csm1",
        },
      ]),
    ).toEqual(["Another Shop"]);
  });
});

describe("Google Shopping, Canada: stores and formats", () => {
  const GOOGLE = "https://www.google.ca/search?ibp=oshop&q=x";
  test("Walmart.ca, not shown yet, is never kept, even with its own link", () => {
    const kept = shoppingOffers(
      [
        {
          source: "Walmart.ca",
          title: TITLE,
          extracted_price: 12,
          link: "https://www.walmart.ca/en/ip/x",
        },
        {
          source: "Some Shop",
          title: TITLE,
          extracted_price: 13,
          link: "https://shop.example/x",
        },
      ] as never,
      TITLE,
    ).map((o) => o.store);
    expect(kept).toEqual(["Some Shop"]);
  });

  test("a Kindle copy at Amazon.ca is an ebook, never a print copy", () => {
    const rows = shoppingOffers(
      [
        {
          source: "Amazon CA",
          title: "Chainsaw Man, Vol. 1 Kindle Edition",
          extracted_price: 7.99,
          product_link: GOOGLE,
        },
      ] as never,
      TITLE,
    );
    // an ebook with only Google's page: it can't be sent to the print
    // ISBN's search, so it isn't kept (and never counted as print)
    expect(rows).toEqual([]);
  });
});

describe("Canadian links", () => {
  const ISBN = "9781974709939";
  const GOOGLE = "https://www.google.ca/search?ibp=oshop&q=x";

  test("Google rows go to the store's own search, never to Google", async () => {
    const { canadaOfferLink } =
      await import("../../prices/canada/canadaLinks.js");
    const link = (store: string, format = "print") =>
      canadaOfferLink({ store, url: GOOGLE, format } as never, ISBN).url;
    expect(link("Indigo Books & Music")).toBe(
      `https://www.indigo.ca/search?q=${ISBN}`,
    );
    expect(link("Amazon.ca")).toContain("amazon.ca");
    expect(link("Amazon.ca", "ebook")).toBeNull();
    expect(link("eBay - seller")).toContain("ebay.ca");
    // an ebook's ISBN isn't the print one; a shop we don't know
    expect(link("Indigo Books & Music", "ebook")).toBeNull();
    expect(link("Some Shop")).toBeNull();
    // a store's own link stays as it is
    expect(
      canadaOfferLink(
        { store: "Some Shop", url: "https://shop.example/x", format: "print" },
        ISBN,
      ).url,
    ).toBe("https://shop.example/x");
  });
});

// a book its publisher names by its volumes ("…, Book 2" holds 3 and 4)
describe("a book named by the volumes it holds, in Canada", () => {
  const page = "Booty Royale: Never Go Down Without a Fight!, Book 2";
  const held = { from: 3, to: 4, book: 2, byRun: true };
  const own = "Booty Royale: Never Go Down Without a Fight! Vols. 3-4";
  const shop = (title: string, h?: typeof held) =>
    shoppingOffers(
      [{ source: "Indigo Books & Music", title, extracted_price: 24.99 }],
      page,
      h,
    ).length;
  const ebay = (title: string, h?: typeof held) =>
    ebayCaOffers(
      [{ title, product_id: "1", price: { extracted: 24.99 } }],
      page,
      h,
    ).length;

  test("its own listing is its price", () => {
    expect([shop(own, held), ebay(own, held)]).toEqual([1, 1]);
  });
  test("another book's, and its own without its volumes known, aren't", () => {
    const other = own.replace("3-4", "5-6");
    expect([shop(other, held), ebay(other, held)]).toEqual([0, 0]);
    expect([shop(own), ebay(own)]).toEqual([0, 0]);
  });
  test("nor the novel's", () => {
    expect(shop(`${own} (Light Novel)`, held)).toBe(0);
  });
});

test("a manga sold whole in one book is found under its bare name, in Canada", () => {
  const whole = { authors: "Tatsuki Fujimoto" };
  const shop = (title: string, w?: typeof whole) =>
    shoppingOffers(
      [{ source: "Indigo Books & Music", title, extracted_price: 15 }],
      "Look Back, Vol. 1",
      null,
      w,
    ).length;
  expect(shop("Look Back by Tatsuki Fujimoto", whole)).toBe(1);
  expect(shop("Look Back by Tatsuki Fujimoto")).toBe(0);
  expect(shop("Look Back in Anger", whole)).toBe(0);
});
