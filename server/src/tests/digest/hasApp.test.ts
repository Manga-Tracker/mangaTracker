// Who has the phone app, for the emails that offer it (digest/hasApp.ts),
// and what those emails say to someone who does: never "download it"
import { applySetting } from "../../owner/siteSettings.js";
import { hasApp } from "../../digest/hasApp.js";
import { digestMail, startMail } from "../../digest/digestEmail.js";

const STORES = ["apps.apple.com", "play.google.com"];

test("seen in the app, or a phone with its alerts", () => {
  expect(hasApp({ appSeenAt: null, pushSubscriptions: [] })).toBe(false);
  expect(hasApp({ appSeenAt: new Date(), pushSubscriptions: [] })).toBe(true);
  // not opened in two months: maybe removed, so offered again
  const long = new Date(Date.now() - 61 * 24 * 60 * 60_000);
  expect(hasApp({ appSeenAt: long, pushSubscriptions: [] })).toBe(false);
  expect(
    hasApp({
      appSeenAt: null,
      pushSubscriptions: [{ endpoint: "ExponentPushToken[abcdefghij123]" }],
    }),
  ).toBe(true);
  // a browser's alerts are the website's, not the app's
  expect(
    hasApp({
      appSeenAt: null,
      pushSubscriptions: [{ endpoint: "https://fcm.googleapis.com/x/y" }],
    }),
  ).toBe(false);
});

describe("with prices in emails", () => {
  beforeAll(() => applySetting("MAILING_ADDRESS", "PO Box 1, Testville"));
  afterAll(() => applySetting("MAILING_ADDRESS", null));

  const drops = [
    {
      key: "drop:9781421510521",
      kind: "drop" as const,
      isbn13: "9781421510521",
      title: "D.Gray-man, Vol. 4",
      cents: 699,
      usualCents: 999,
      store: "eBay",
    },
  ];
  const weekly = (app: boolean) =>
    digestMail(
      { username: "carlos", code: "c", hasApp: app },
      { out: [], soon: [], drops, targets: [] },
    );
  const nudge = (app: boolean) =>
    startMail({ username: "carlos", code: "c", hasApp: app }, "prices", {
      name: "D.Gray-man Vol. 4",
      isbn13: "9781421510521",
    });

  test("the weekly email's app tip: the stores only for someone without it", () => {
    for (const store of STORES) {
      expect(weekly(false).html).toContain(store);
      expect(weekly(false).text).toContain(store);
      expect(weekly(true).html).not.toContain(store);
      expect(weekly(true).text).not.toContain(store);
    }
    expect(weekly(true).html).toContain("app on your phone");
  });

  test("the price nudge: their volume's prices in place of the stores", () => {
    for (const store of STORES) {
      expect(nudge(false).html).toContain(store);
      expect(nudge(true).html).not.toContain(store);
      expect(nudge(true).text).not.toContain(store);
    }
    expect(nudge(true).html).toContain(">See its prices</a>");
    expect(nudge(true).html).toContain("/prices/9781421510521");
    expect(nudge(true).text).toContain("See its prices: ");
    // no volume to name: their To buy list
    const plain = startMail(
      { username: "carlos", code: "c", hasApp: true },
      "prices",
    );
    expect(plain.html).toContain(">Open my To buy list</a>");
  });
});
