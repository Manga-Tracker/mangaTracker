// The weekly email as it's sent (src/digest/digestEmail.ts)
import { applySetting } from "../../owner/siteSettings.js";
import {
  confirmMail,
  digestMail,
  digestSubject,
} from "../../digest/digestEmail.js";
import type { Digest, ReleaseItem } from "../../digest/digestRules.js";

const release = (over: Partial<ReleaseItem>): ReleaseItem => ({
  key: "out:1:3",
  kind: "out",
  mangaId: 1,
  series: "Vagabond",
  book: "VIZBIG 3",
  day: "2026-11-17",
  ...over,
});
const drop = {
  key: "drop:9781421520544",
  kind: "drop" as const,
  isbn13: "9781421520544",
  title: "Vagabond, Vol. 12",
  cents: 1099,
  usualCents: 1499,
  store: "Books-A-Million",
};
const reader = { username: "collector", code: "abcdefghijklmnopqrstuvwxyz" };
const empty: Digest = { out: [], soon: [], drops: [] };

test("the subject names the first thing in it", () => {
  expect(digestSubject({ ...empty, out: [release({})] })).toBe(
    "Vagabond VIZBIG 3 is out",
  );
  const soon = release({ kind: "soon", book: "Vol. 9", day: "2026-12-08" });
  expect(digestSubject({ ...empty, soon: [soon] })).toBe(
    "Vagabond Vol. 9 comes out Dec 8",
  );
  expect(digestSubject({ ...empty, drops: [drop] })).toBe(
    "Price drop: Vagabond, Vol. 12, $10.99 (usually $14.99)",
  );
  expect(
    digestSubject({ out: [release({})], soon: [soon], drops: [drop] }),
  ).toBe("Vagabond VIZBIG 3 is out");
  // the count is of its own kind: two out, whatever else is coming
  expect(
    digestSubject({
      ...empty,
      out: [release({ book: "Vols. 3-4" }), release({})],
      soon: [soon],
    }),
  ).toBe("Vagabond Vols. 3-4 are out, and 1 more");
});

test("every link is to the site, and each email can be unsubscribed from", () => {
  const mail = digestMail(reader, {
    out: [release({})],
    soon: [],
    drops: [drop],
  });
  const links = [...mail.html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]!);
  expect(links.length).toBeGreaterThan(3);
  // the site's, and the app's two stores (never a shop's)
  const hosts = new Set(links.map((link) => new URL(link).host));
  expect(
    [...hosts].filter((h) => h !== "apps.apple.com" && h !== "play.google.com"),
  ).toHaveLength(1);
  expect(mail.html).toContain(`/email/unsubscribe/${reader.code}`);
  expect(mail.text).toContain(`/email/unsubscribe/${reader.code}`);
  expect(mail.text).toContain("$10.99 at Books-A-Million, usually $14.99");
});

test("a series name is never read as HTML", () => {
  const named = release({ series: `<img src=x onerror="alert(1)">` });
  const mail = digestMail(reader, { ...empty, out: [named] });
  expect(mail.html).not.toContain("<img src=x");
  expect(mail.html).not.toContain('onerror="');
  expect(mail.html).toContain("&lt;img");
});

test("only so many lines of a kind: the rest are a link to the site", () => {
  const many = Array.from({ length: 12 }, (_, i) =>
    release({ key: `out:${i}:1`, mangaId: i, series: `Series ${i}` }),
  );
  const mail = digestMail(reader, { ...empty, out: many });
  expect(mail.html).toContain(">Series 7<");
  expect(mail.html).not.toContain(">Series 8<");
  expect(mail.html).toContain("and 4 more for your shelf");
  // to the tab that lists them, in the plain-text email too
  expect(mail.html).toContain("/shelf?tab=new&amp;via=email");
  expect(mail.text).toContain("and 4 more for your shelf: http");
});

test("the confirm email carries its link", () => {
  const mail = confirmMail(reader);
  expect(mail.html).toContain(`/email/confirm/${reader.code}`);
  expect(mail.text).toContain(`/email/confirm/${reader.code}`);
});

test("a reader in Canada sees CA$, and prices are only mentioned with prices", () => {
  const canada = digestMail(
    { ...reader, country: "ca" },
    { ...empty, drops: [drop] },
  );
  expect(canada.subject).toBe(
    "Price drop: Vagabond, Vol. 12, CA$10.99 (usually CA$14.99)",
  );
  expect(canada.html).toContain("CA$10.99");
  expect(canada.text).toContain(
    "CA$10.99 at Books-A-Million, usually CA$14.99",
  );
  expect(canada.html).toContain("Prices were checked");
  const noPrices = digestMail(reader, { ...empty, out: [release({})] });
  expect(noPrices.html).not.toContain("Prices were checked");
});

test("no postal address: shelf news alone, nothing that sells", () => {
  applySetting("MAILING_ADDRESS", null);
  const plain = digestMail(reader, {
    ...empty,
    out: [release({ isbn13: "9781421520544" })],
  });
  // each volume to its series, not its prices; no app, no prices
  expect(plain.html).toContain("/details/1?via=email");
  expect(plain.html).not.toContain("/prices/");
  expect(plain.html).not.toContain("See prices");
  expect(plain.html).not.toContain("apps.apple.com");
  expect(plain.html).not.toMatch(/\$\d/);
});

test("with a postal address: each line goes to its book's prices", () => {
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
  const mail = digestMail(reader, {
    ...empty,
    out: [release({ isbn13: "9781421520544" })],
    targets: [
      {
        key: "target:9781421520551:1000",
        isbn13: "9781421520551",
        title: "Vagabond, Vol. 13",
        cents: 950,
        targetCents: 1000,
        store: "Amazon",
        used: false,
      },
    ],
  });
  expect(mail.html).toContain("/prices/9781421520544?via=email");
  expect(mail.html).toContain("See prices");
  expect(mail.html).toContain("At your price");
  expect(mail.html).toContain("/prices/9781421520551?via=email");
  expect(mail.text).toContain("AT YOUR PRICE");
  // a book with no ISBN known: its series' page, tagged too
  const noBook = digestMail(reader, { ...empty, out: [release({})] });
  expect(noBook.html).toContain("/details/1?via=email");
  expect(noBook.html).not.toContain("See prices");
  applySetting("MAILING_ADDRESS", null);
});

test("the subject names a price target when it's the only news", () => {
  expect(
    digestSubject({
      ...empty,
      targets: [
        {
          key: "t",
          isbn13: "9781421520551",
          title: "Vagabond, Vol. 13",
          cents: 950,
          targetCents: 1000,
          store: "Amazon",
          used: false,
        },
      ],
    }),
  ).toBe("Vagabond, Vol. 13 is $9.50, at your price");
});

test("a used copy says so in both versions, and no price target is dropped unsaid", () => {
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
  const targets = Array.from({ length: 9 }, (_, i) => ({
    key: `target:${i}`,
    isbn13: `978142152055${i}`,
    title: `Vagabond, Vol. ${i + 1}`,
    cents: 950,
    targetCents: 1000,
    store: "Amazon",
    used: true,
  }));
  const mail = digestMail(reader, { ...empty, targets });
  expect(mail.html).toContain("used at Amazon");
  expect(mail.text).toContain("$9.50 used at Amazon");
  expect(mail.html).toContain("and 1 more at your price");
  expect(mail.text).toContain("and 1 more at your price");
  applySetting("MAILING_ADDRESS", null);
});
