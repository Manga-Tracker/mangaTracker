// eBay's shipping: read from each source, kept beside the price, and counted
// in what a reader pays wherever prices are compared
import {
  deliveredCents,
  isEbayStore,
  shippingFromOptions,
  shippingFromText,
} from "../../prices/shipping.js";
import { cheapestOfEach } from "../../prices/offerHelpers.js";
import { lowestBelievableNew } from "../../prices/stores/retailers.js";
import { browseOffers, type ItemSummary } from "../../prices/providers/ebay.js";
import { ebayCaOffers } from "../../prices/canada/canadaOffers.js";
import type { Offer } from "../../prices/types.js";

const offer = (
  store: string,
  priceCents: number,
  shippingCents?: number | null,
): Offer => ({
  store,
  format: "print",
  condition: "new",
  priceCents,
  currency: "USD",
  inStock: true,
  url: null,
  ...(shippingCents !== undefined && { shippingCents }),
});

test("eBay itself, eBay.ca and an eBay seller are eBay; others aren't", () => {
  expect(isEbayStore("eBay")).toBe(true);
  expect(isEbayStore("eBay.ca")).toBe(true);
  expect(isEbayStore("eBay - pele-onfyah")).toBe(true);
  expect(isEbayStore("Amazon")).toBe(false);
  expect(isEbayStore("Books-A-Million")).toBe(false);
});

test("a reader pays eBay's price plus shipping; other stores their price", () => {
  expect(deliveredCents(offer("eBay", 700, 450))).toBe(1150);
  expect(deliveredCents(offer("eBay", 700, 0))).toBe(700);
  expect(deliveredCents(offer("Amazon", 1000))).toBe(1000);
  // shipping at checkout, or never said: not known
  expect(deliveredCents(offer("eBay", 700, null))).toBeNull();
  expect(deliveredCents(offer("eBay.ca", 900))).toBeNull();
});

test("shipping read from SerpApi's eBay and Google Shopping text", () => {
  expect(shippingFromText("Free shipping")).toBe(0);
  expect(shippingFromText("Free delivery by Dec 5")).toBe(0);
  expect(shippingFromText("+$4.99 shipping")).toBe(499);
  expect(shippingFromText("+C $5.00 shipping")).toBe(500);
  expect(shippingFromText("$3.50 delivery")).toBe(350);
  expect(shippingFromText("Shipping not specified")).toBeNull();
  expect(shippingFromText("Get it today ($17)")).toBeNull();
  // free only on a bigger order, or free returns with paid shipping: not free
  expect(shippingFromText("Free delivery over $35")).toBeNull();
  expect(shippingFromText("Free returns · $5.99 shipping")).toBeNull();
  expect(shippingFromText(undefined)).toBeNull();
});

test("eBay's API: the cheapest option with a cost; a calculated one without is unknown", () => {
  const fixed = (value: string, currency = "USD") => ({
    shippingCostType: "FIXED",
    shippingCost: { value, currency },
  });
  expect(shippingFromOptions([fixed("5.25"), fixed("3.99")], "USD")).toBe(399);
  expect(shippingFromOptions([fixed("0.00")], "USD")).toBe(0);
  expect(
    shippingFromOptions([{ shippingCostType: "CALCULATED" }], "USD"),
  ).toBeNull();
  expect(shippingFromOptions(undefined, "USD")).toBeNull();
  // a calculated one, worked out for the place the search named
  const calculated = (value?: string) => ({
    shippingCostType: "CALCULATED",
    ...(value && { shippingCost: { value, currency: "USD" } }),
  });
  expect(shippingFromOptions([calculated("10.13")], "USD")).toBe(1013);
  expect(shippingFromOptions([calculated()], "USD")).toBeNull();
  expect(shippingFromOptions([calculated("10.13"), fixed("3.99")], "USD")).toBe(
    399,
  );
  expect(shippingFromOptions([calculated(), fixed("3.99")], "USD")).toBe(399);
  expect(shippingFromOptions([calculated("2.00"), fixed("3.99")], "USD")).toBe(
    200,
  );
  // a calculated cost of nothing is one eBay couldn't work out, not free
  expect(shippingFromOptions([calculated("0.00")], "USD")).toBeNull();
  expect(shippingFromOptions([calculated("0.00"), fixed("4.50")], "USD")).toBe(
    450,
  );
  // not a cost: empty, negative, not a number
  for (const bad of ["", " ", "-1.00", "abc"]) {
    const option = { shippingCost: { value: bad, currency: "USD" } };
    expect(shippingFromOptions([option], "USD")).toBeNull();
    expect(shippingFromOptions([option, fixed("3.99")], "USD")).toBe(399);
  }
  expect(shippingFromOptions([], "USD")).toBeNull();
  // a cost in another currency isn't this market's
  expect(shippingFromOptions([fixed("4.00", "GBP")], "USD")).toBeNull();
});

test("eBay's API keeps the listing's shipping beside its price", () => {
  const item = (over: Partial<ItemSummary>): ItemSummary => ({
    title: "Jujutsu Kaisen, Vol. 1",
    conditionId: "1000",
    price: { value: "7.00", currency: "USD" },
    itemWebUrl: "https://www.ebay.com/itm/1",
    ...over,
  });
  const [kept] = browseOffers(
    [
      item({
        shippingOptions: [
          {
            shippingCostType: "FIXED",
            shippingCost: { value: "4.50", currency: "USD" },
          },
        ],
      }),
    ],
    "Jujutsu Kaisen, Vol. 1",
    "US",
  );
  expect(kept).toMatchObject({ priceCents: 700, shippingCents: 450 });
});

test("of one store's listings, the cheapest with shipping counted is kept", () => {
  // $7 + $6 shipping loses to $9 shipped free
  const kept = cheapestOfEach([offer("eBay", 700, 600), offer("eBay", 900, 0)]);
  expect(kept.map((o) => o.priceCents)).toEqual([900]);
  // a listing whose shipping is known beats one whose isn't
  const known = cheapestOfEach([
    offer("eBay", 500, null),
    offer("eBay", 900, 200),
  ]);
  expect(known.map((o) => o.priceCents)).toEqual([900]);
});

test("the lowest price a reader can pay counts eBay's shipping", () => {
  // $7 + $5 on eBay is dearer than $10 at Amazon
  expect(
    lowestBelievableNew([offer("Amazon", 1000), offer("eBay", 700, 500)]),
  ).toBe(1000);
  // free shipping: the eBay copy is the lowest
  expect(
    lowestBelievableNew([offer("Amazon", 1000), offer("eBay", 700, 0)]),
  ).toBe(700);
  // shipping unknown: never the lowest
  expect(
    lowestBelievableNew([offer("Amazon", 1000), offer("eBay", 700, null)]),
  ).toBe(1000);
});

test("eBay.ca keeps its shipping from SerpApi's text", () => {
  const [kept] = ebayCaOffers(
    [
      {
        title: "Chainsaw Man, Vol. 1",
        product_id: "1",
        condition: "Brand New",
        price: { extracted: 12 },
        shipping: "+C $5.00 shipping",
      },
    ],
    "Chainsaw Man, Vol. 1",
  );
  expect(kept).toMatchObject({ priceCents: 1200, shippingCents: 500 });
});
