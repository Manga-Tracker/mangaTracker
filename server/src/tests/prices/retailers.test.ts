// Which "new" copies are believed. A wrong call either puts a fake price in
// the headline and history, or hides a real comic shop's copy
import {
  CAD_SCALE,
  dropUnlikelyNew,
  isRetailer,
  lowestBelievableNew,
  plausiblePrice,
} from "../../prices/stores/retailers.js";
import { knownShopsFirst } from "../../prices/stores/storeLinks.js";
import { needsGoogleShopping } from "../../prices/volumeService.js";
import { isDearResale } from "../../prices/stores/retailers.js";
import type { Offer } from "../../prices/types.js";

const offer = (
  store: string,
  priceCents: number,
  extra: Partial<Offer> = {},
): Offer => ({
  store,
  format: "print",
  condition: "new",
  priceCents,
  currency: "USD",
  inStock: true,
  url: null,
  ...extra,
});

describe("isRetailer", () => {
  test.each([
    "Barnes & Noble",
    "barnesandnoble.com",
    "Books A Million",
    "Books-A-Million",
    "Target",
    "kinokuniya.com",
    "Blackwell's",
    "Amazon.com",
  ])("%s is a big store", (store) => expect(isRetailer(store)).toBe(true));

  test.each([
    "Walmart - BooksXpress",
    "Amazon.com - Seller",
    "Green Cosmetics OÜ",
    "Third Eye Comics",
  ])("%s is not", (store) => expect(isRetailer(store)).toBe(false));
});

describe("dropUnlikelyNew", () => {
  const stores = (offers: Offer[]) => offers.map((o) => o.store);

  test("with no big store, an unknown seller's new copy under $6 goes", () => {
    // the real Dandadan Vol. 8 check
    const result = dropUnlikelyNew([
      offer("Green Cosmetics OÜ", 400),
      offer("AbeBooks.com", 467, { condition: "marketplace" }),
      offer("Google Play Books", 699, { format: "ebook" }),
    ]);
    expect(stores(result)).toEqual(["AbeBooks.com", "Google Play Books"]);
  });

  test("an unknown seller far under the big stores goes", () => {
    const result = dropUnlikelyNew([
      offer("Barnes & Noble", 1199),
      offer("Le Maschere Gioielli", 650),
    ]);
    expect(stores(result)).toEqual(["Barnes & Noble"]);
  });

  test("comic shops at normal prices stay", () => {
    const offers = [
      offer("Barnes & Noble", 1199),
      offer("Third Eye Comics", 999),
      offer("Boswell Books", 1199),
    ];
    expect(dropUnlikelyNew(offers)).toEqual(offers);
  });

  test("a big store's sale price is always believed", () => {
    expect(dropUnlikelyNew([offer("Target", 449)])).toHaveLength(1);
  });

  test("with no big store, the volume's usual new price is the yardstick", () => {
    // usually $11.99 new: a $6.50 "new" copy is too good to be true,
    // though it would pass the flat $6 floor
    const offers = [offer("Unknown Shop", 650), offer("Comic Shop", 1099)];
    expect(stores(dropUnlikelyNew(offers, 1199))).toEqual(["Comic Shop"]);
  });

  test("a big store in the check beats the history", () => {
    // B&N's half-off sale makes $6.50 believable today
    const offers = [offer("Barnes & Noble", 600), offer("Comic Shop", 650)];
    expect(dropUnlikelyNew(offers, 1199)).toEqual(offers);
  });

  test("a new eBay copy may go as low as a quarter of the big stores", () => {
    // its price is the book's own, without shipping
    const check = (cents: number, store = "eBay") =>
      stores(dropUnlikelyNew([offer("Amazon", 1200), offer(store, cents)]));
    expect(check(400)).toEqual(["Amazon", "eBay"]);
    expect(check(300)).toEqual(["Amazon", "eBay"]);
    expect(check(299)).toEqual(["Amazon"]);
    // another seller keeps the 60% floor
    expect(check(400, "Some Shop")).toEqual(["Amazon"]);
  });

  test("with no big store, a new eBay copy is judged by a quarter of the usual price", () => {
    const offers = [offer("eBay", 350)];
    expect(dropUnlikelyNew(offers, 1199)).toEqual(offers);
    expect(dropUnlikelyNew([offer("eBay", 250)], 1199)).toEqual([]);
    // eBay.ca, in Canadian dollars, the same
    const ca = [offer("eBay.ca", 500, { currency: "CAD" })];
    expect(dropUnlikelyNew(ca, 1699)).toEqual(ca);
  });

  test("cheap used and marketplace copies are never judged", () => {
    const offers = [
      offer("eBay", 300, { condition: "marketplace" }),
      offer("Some Shop", 350, { condition: "used" }),
    ];
    expect(dropUnlikelyNew(offers)).toEqual(offers);
  });
});

describe("overpriced new copies", () => {
  const stores = (offers: Offer[], usual?: number) =>
    dropUnlikelyNew(offers, usual).map((o) => o.store);
  const used = (store: string, cents: number) =>
    offer(store, cents, { condition: "marketplace" });

  test("a fashion site's $42 goes when a big store sells it for $10", () => {
    expect(stores([offer("Editorialist", 4200), offer("Amazon", 999)])).toEqual(
      ["Amazon"],
    );
  });

  test("with no big store, the other copies are the yardstick", () => {
    const offers = [
      offer("Editorialist", 4200),
      used("AbeBooks.com", 800),
      used("eBay", 1200),
      used("Mercari", 900),
    ];
    expect(stores(offers)).not.toContain("Editorialist");
    expect(stores(offers)).toHaveLength(3);
  });

  test("a price a bit above the rest stays", () => {
    const offers = [offer("Comic Shop", 1600), offer("Amazon", 999)];
    expect(stores(offers)).toContain("Comic Shop");
  });

  test("a deluxe edition stays when everything costs about that", () => {
    const offers = [
      offer("Comic Shop", 4500),
      used("AbeBooks.com", 3200),
      used("eBay", 3800),
    ];
    expect(stores(offers)).toContain("Comic Shop");
    expect(
      stores([offer("Comic Shop", 6000), offer("Barnes & Noble", 4400)]),
    ).toContain("Comic Shop");
  });

  test("nothing to compare it to: only over a normal volume's range goes", () => {
    expect(stores([offer("Comic Shop", 1400)])).toEqual(["Comic Shop"]);
    expect(stores([offer("Editorialist", 4200)])).toEqual([]);
    expect(
      stores([offer("Editorialist", 4200), used("eBay", 800)]),
    ).not.toContain("Editorialist");
  });

  test("its own past prices can't vouch for it", () => {
    expect(stores([offer("Editorialist", 4200)], 4200)).toEqual([]);
  });

  test("big stores are always believed, and only new copies are judged", () => {
    expect(
      stores([offer("Amazon", 26999), offer("Walmart", 999)]),
    ).toHaveLength(2);
    // (a used copy; a reseller's new one that dear is judged, below)
    expect(
      stores([
        offer("eBay", 9000, { condition: "used" }),
        offer("Amazon", 999),
      ]),
    ).toContain("eBay");
    expect(stores([used("eBay", 7000), offer("Amazon", 999)])).toContain(
      "eBay",
    );
  });

  test("cheap used copies can't make a real new copy look too dear", () => {
    const result = dropUnlikelyNew([
      offer("ThriftBooks", 450, { condition: "used" }),
      offer("eBay", 500, { condition: "used" }),
      offer("Comic Shop", 1199),
    ]);
    expect(stores(result)).toEqual(["ThriftBooks", "eBay", "Comic Shop"]);
  });

  test("ebooks don't count as the other copies", () => {
    const offers = [
      offer("Comic Shop", 1400),
      offer("Kindle", 500, { format: "ebook" }),
      offer("Kobo", 500, { format: "ebook" }),
    ];
    expect(stores(offers)).toContain("Comic Shop");
  });
});

describe("lowestBelievableNew", () => {
  test("skips a fake low price and anything that isn't new print", () => {
    const low = lowestBelievableNew([
      offer("Barnes & Noble", 1099),
      offer("Green Cosmetics OÜ", 400),
      offer("ThriftBooks", 300, { condition: "used" }),
      offer("Kindle", 500, { format: "ebook" }),
    ]);
    expect(low).toBe(1099);
  });

  test("nothing believable leaves no price", () => {
    expect(lowestBelievableNew([offer("Green Cosmetics OÜ", 400)])).toBeNull();
    expect(
      lowestBelievableNew([offer("ThriftBooks", 300, { condition: "used" })]),
    ).toBeNull();
  });
});

// Canadian prices run higher: the rules written in dollars are 1.4 times as
// much for them, so a real CA$90 deluxe edition isn't thrown out
describe("Canadian dollars", () => {
  const cad = (store: string, priceCents: number): Offer => ({
    store,
    format: "print",
    condition: "new",
    priceCents,
    currency: "CAD",
    inStock: true,
    url: null,
  });

  test("the plausible range is scaled", () => {
    expect(plausiblePrice(9000)).toBe(false);
    expect(plausiblePrice(9000, CAD_SCALE)).toBe(true);
    expect(plausiblePrice(11_000, CAD_SCALE)).toBe(false);
  });

  test("an unknown seller's CA$45 copy needs no vouching, as a $32 one doesn't", () => {
    // under 1.4 × $35: a normal volume's price in Canada
    const offers = [cad("Some Shop", 4500)];
    expect(dropUnlikelyNew(offers)).toEqual(offers);
    // the same number in US dollars is over $35 with nothing to vouch for it
    expect(dropUnlikelyNew([{ ...offers[0]!, currency: "USD" }])).toEqual([]);
  });
});

describe("a reseller's copy above any new copy's ceiling", () => {
  const dear = offer("eBay", 10_000, { condition: "marketplace" });
  test("stays where nobody sells the book new", () => {
    expect(dropUnlikelyNew([dear])).toEqual([dear]);
    const used = offer("eBay", 6499, { condition: "used" });
    expect(dropUnlikelyNew([dear, used])).toEqual([dear, used]);
    // and is never the new price
    expect(lowestBelievableNew([dear])).toBeNull();
  });
  test("goes beside a new copy at a normal price", () => {
    const store = offer("Barnes & Noble", 1999);
    expect(dropUnlikelyNew([dear, store])).toEqual([store]);
    // (an out-of-stock one sells nothing)
    const gone = offer("Barnes & Noble", 1999, { inStock: false });
    expect(dropUnlikelyNew([dear, gone])).toContain(dear);
  });
  test("a new copy we don't believe doesn't hide it", () => {
    expect(dropUnlikelyNew([dear, offer("Green Cosmetics OÜ", 400)])).toEqual([
      dear,
    ]);
    expect(dropUnlikelyNew([dear, offer("eBay", 500)], 3000)).toEqual([dear]);
    // (one we do believe, from any seller, does)
    const real = offer("eBay", 1999);
    expect(dropUnlikelyNew([dear, real])).toEqual([real]);
  });
  test("it vouches for nobody's dear new copy", () => {
    const used = offer("eBay", 5000, { condition: "used" });
    expect(
      dropUnlikelyNew([dear, offer("Third Eye Comics", 6000), used]),
    ).toEqual([dear, used]);
  });
  test("only a new print copy at a normal price hides it", () => {
    const beside = (other: Offer) => dropUnlikelyNew([dear, other]);
    expect(beside(offer("Barnes & Noble", 8000))).toContain(dear);
    expect(beside(offer("Kindle", 699, { format: "ebook" }))).toContain(dear);
    expect(beside(offer("eBay", 2000, { format: "omnibus" }))).toContain(dear);
    // a dear set, and a copy at the ceiling, aren't it
    const store = offer("Barnes & Noble", 1999);
    const set = offer("eBay", 10_000, {
      condition: "marketplace",
      format: "set",
    });
    expect(dropUnlikelyNew([set, store])).toEqual([set, store]);
    const atTop = offer("eBay", 7500, { condition: "marketplace" });
    expect(dropUnlikelyNew([atTop, store])).toEqual([atTop, store]);
    const over = offer("eBay", 7501, { condition: "marketplace" });
    expect(dropUnlikelyNew([over, store])).toEqual([store]);
  });
  test("in Canadian dollars, the ceiling is CA$105", () => {
    const cad = (store: string, cents: number, extra: Partial<Offer> = {}) =>
      offer(store, cents, { currency: "CAD", ...extra });
    const indigo = cad("Indigo", 1500);
    const at = cad("eBay.ca", 10_500, { condition: "marketplace" });
    const over = cad("eBay.ca", 10_600, { condition: "marketplace" });
    expect(dropUnlikelyNew([at, indigo])).toEqual([at, indigo]);
    expect(dropUnlikelyNew([over, indigo])).toEqual([indigo]);
    const dearNew = cad("Indigo", 9000);
    expect(dropUnlikelyNew([over, dearNew])).toEqual([dearNew]);
  });
  test("a resold copy at a normal price is left alone", () => {
    const resold = offer("Mercari", 3000, { condition: "marketplace" });
    const store = offer("Barnes & Noble", 1999);
    expect(dropUnlikelyNew([resold, store])).toEqual([resold, store]);
  });
});

describe("a reseller's dear copy is a price and nothing more", () => {
  const dear = offer("eBay", 10_000, { condition: "marketplace" });
  test("it hides nobody's cheaper copy", () => {
    const mercari = offer("Mercari", 3500, { condition: "marketplace" });
    expect(knownShopsFirst([dear, mercari])).toEqual([dear, mercari]);
    // (a used eBay copy still does, as ever)
    const used = offer("eBay", 9000, { condition: "used" });
    expect(knownShopsFirst([used, mercari])).toEqual([used]);
  });
  test("Google Shopping is still asked: a store may sell it for less", () => {
    const found = [dear].filter((o) => !isDearResale(o));
    expect(needsGoogleShopping(found)).toBe(true);
    const used = offer("eBay", 9000, { condition: "used" });
    expect(needsGoogleShopping([used].filter((o) => !isDearResale(o)))).toBe(
      false,
    );
  });
  test("which copies it is", () => {
    expect(isDearResale(dear)).toBe(true);
    expect(
      isDearResale(offer("eBay", 7500, { condition: "marketplace" })),
    ).toBe(false);
    expect(isDearResale(offer("eBay", 10_000, { condition: "used" }))).toBe(
      false,
    );
    const cad = { condition: "marketplace", currency: "CAD" };
    expect(isDearResale(offer("eBay.ca", 10_500, cad))).toBe(false);
    expect(isDearResale(offer("eBay.ca", 10_501, cad))).toBe(true);
  });
});
