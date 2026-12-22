// The weekly email as it's sent (src/digest/digestEmail.ts)
import config from "../../config/config.js";
import { applySetting } from "../../owner/siteSettings.js";
import {
  backMail,
  confirmMail,
  digestMail,
  digestSubject,
  startMail,
  welcomeMail,
} from "../../digest/digestEmail.js";
import {
  emailTemplate,
  RESET_SUBJECT,
  resetText,
} from "../../util/email/emailTemplate.js";
import { shownOf } from "../../digest/digestRules.js";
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
    "Price drop: Vagabond Vol. 12, $10.99",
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
  expect(mail.text).toContain("$10.99 at Books-A-Million. Usually $14.99");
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
  expect(canada.subject).toBe("Price drop: Vagabond Vol. 12, CA$10.99");
  expect(canada.html).toContain("CA$10.99");
  expect(canada.text).toContain(
    "CA$10.99 at Books-A-Million. Usually CA$14.99",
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
  ).toBe("Vagabond Vol. 13 is $9.50, at your price");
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
  expect(mail.html).toContain(">used</span>");
  expect(mail.text).toContain("$9.50 used at Amazon");
  // 5 to a kind of price (MOST_PRICES): the other 4 are named
  expect(mail.html).toContain("and 4 more at your price");
  expect(mail.text).toContain("and 4 more at your price");
  applySetting("MAILING_ADDRESS", null);
});

const target = {
  key: "target:9781421520551:1000",
  isbn13: "9781421520551",
  title: "Vagabond, Vol. 13",
  cents: 950,
  targetCents: 1000,
  store: "Amazon",
  used: false,
};
// where the main button goes, and what it says
const buttonOf = (html: string) =>
  html.match(/href="([^"]+)"[^>]*font-size:18px[^>]*>([^<]+)<\/a>/)?.slice(1);

test("a long series name is cut in the subject, and its volume and news kept", () => {
  const series =
    "That Time I Got Reincarnated as a Slime: Trinity in Tempest (Light Novel)";
  const long = release({ series, novel: true, book: "Vols. 13-15" });
  const mail = digestMail(reader, { ...empty, out: [long] });
  expect(mail.subject).toBe("That Time I Got… (novel) Vols. 13-15 are out");
  // in full inside, in both its halves
  expect(mail.html).toContain(`>${series}</span>`);
  expect(mail.text).toContain(series);
  // the day is the last one's
  expect(mail.html).toContain("Vol.&nbsp;15 came out Nov&nbsp;17");
  expect(
    digestSubject({
      ...empty,
      drops: [{ ...drop, title: `${series}, Vol. 4` }],
    }),
  ).toBe("Price drop: That Time I Got… (novel) Vol. 4, $10.99");
});

test("a price they named comes before one we noticed", () => {
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
  const mail = digestMail(reader, {
    ...empty,
    targets: [target],
    drops: [drop],
  });
  expect(mail.subject).toBe("Vagabond Vol. 13 is $9.50, at your price");
  expect(mail.html.indexOf("At your price")).toBeLessThan(
    mail.html.indexOf("Cheaper than usual"),
  );
  // and they know how to name one
  expect(mail.html).not.toContain("apps.apple.com");
  applySetting("MAILING_ADDRESS", null);
});

test("one main button, with a short name, by what the news is", () => {
  const soon = release({ kind: "soon", book: "Vol. 9", day: "2026-12-08" });
  const isbn13 = "9781421520544";
  const buttons = (digest: Partial<Digest>) =>
    buttonOf(digestMail(reader, { ...empty, ...digest }).html);
  expect(buttons({ out: [release({})], soon: [soon] })).toEqual([
    expect.stringContaining("/shelf?tab=new&amp;via=email"),
    "See what's new",
  ]);
  expect(buttons({ soon: [soon] })).toEqual([
    expect.stringContaining("/calendar?via=email"),
    "See release dates",
  ]);
  // without a postal address a book alone isn't sold either
  expect(buttons({ out: [release({ isbn13 })] })![1]).toBe("See what's new");
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
  expect(buttons({ out: [release({ isbn13 })] })).toEqual([
    expect.stringContaining(`/prices/${isbn13}`),
    "See prices",
  ]);
  expect(buttons({ drops: [drop] })![1]).toBe("See prices");
  expect(buttons({ targets: [target, { ...target, key: "b" }] })![1]).toBe(
    "Open my To buy list",
  );
  expect(buttons({ drops: [drop, { ...drop, key: "b" }] })![1]).toBe(
    "Open my shelf",
  );
  applySetting("MAILING_ADDRESS", null);
});

test("the weekly email has one still picture, by the kind of week", () => {
  const soon = release({ kind: "soon" });
  const art = (digest: Partial<Digest>) =>
    digestMail(reader, { ...empty, ...digest }).html.match(
      /\/email\/(?!name)[\w-]+\.(?:png|gif)/g,
    );
  expect(art({ out: [release({})], soon: [soon], drops: [drop] })).toEqual([
    "/email/weekly-out.png",
  ]);
  expect(art({ soon: [soon] })).toEqual(["/email/weekly-soon.png"]);
  expect(art({ drops: [drop] })).toEqual(["/email/weekly-prices.png"]);
});

test("the confirm email only confirms: nothing in it sells the weekly email", () => {
  for (const address of [null, "PO Box 1, Testville"]) {
    applySetting("MAILING_ADDRESS", address);
    for (const weekly of [true, false]) {
      const { subject, html, text } = confirmMail({ ...reader, weekly });
      expect(subject).toBe("Confirm your email for Manga Tracker");
      expect(html).toContain(">Confirm my email</a>");
      for (const half of [html, text]) {
        expect(half).toContain("was added to your Manga Tracker account");
        expect(half).not.toMatch(/weekly email|next volume|Vol\. |price|tip/i);
        // its page asks about the weekly email, when that waits for it
        expect(half.includes(`${reader.code}?weekly`)).toBe(weekly);
      }
    }
  }
  applySetting("MAILING_ADDRESS", null);
});

test("the emails an account needs: whole name, whole link, no picture but Kenji on the confirm one", () => {
  const username = "reader482913";
  const token = "a1".repeat(32);
  const address = confirmMail({ ...reader, username, weekly: false });
  const reset = {
    subject: RESET_SUBJECT,
    html: emailTemplate({
      emailType: "resetPassword",
      resetToken: token,
      username,
    }),
    text: resetText(token, username),
  };
  for (const [mail, path, pictures] of [
    [
      address,
      `/email/confirm/${reader.code}`,
      ["/email/name.png", "/email/weekly-soon.png"],
    ],
    [reset, `/reset-password/${token}`, ["/email/name.png"]],
  ] as const) {
    expect(mail.html).toContain(`Hi ${username}, `);
    expect(mail.text).toContain(`Hi ${username}, `);
    // the button, and the same link written out
    expect(mail.html.split(`${path}"`)).toHaveLength(3);
    expect(mail.html).toContain(`${path}</a>`);
    expect(mail.text).toContain(path);
    expect(mail.html.match(/\/email\/[\w-]+\.(?:png|gif)/g)).toEqual(pictures);
    expect(mail.html + mail.text).not.toMatch(/weekly email|\u2014/);
  }
  expect(reset.subject).toBe("Reset your Manga Tracker password");
  for (const half of [reset.html, reset.text]) {
    expect(half).toContain("15 minutes");
    expect(half).toContain("Your password stays the same.");
  }
});

test("a price's subject keeps its volume, however the catalog writes it", () => {
  const said = (title: string) =>
    digestSubject({ ...empty, drops: [{ ...drop, title }] });
  expect(
    said("That Time I Got Reincarnated as a Slime, Vol. 4 (light novel)"),
  ).toMatch(/^Price drop: That Time I Got.*… \(novel\) Vol\. 4, \$10\.99$/);
  expect(said("Frieren: Beyond Journey's End Volume 10")).toMatch(
    /^Price drop: Frieren.* Volume 10, \$10\.99$/,
  );
  expect(said("I See You, Aizawa-San! Vol. 1")).toBe(
    "Price drop: I See You, Aizawa-San! Vol. 1, $10.99",
  );
  expect(said("Vagabond, VIZBIG 12")).toBe(
    "Price drop: Vagabond VIZBIG 12, $10.99",
  );
  expect(said("Monster 3")).toBe("Price drop: Monster 3, $10.99");
});

test("nothing a reader or a store typed is read as HTML, in any email", () => {
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
  const bad = "<img src=x>";
  const who = { ...reader, username: bad };
  const line = { mangaId: 1, series: bad, from: 2, to: 3, isbn13: null };
  const prices = {
    ...empty,
    out: [release({ series: bad })],
    soon: [release({ series: bad, kind: "soon", day: "2026-12-08" })],
    drops: [{ ...drop, title: bad, store: bad }],
    targets: [
      { ...drop, kind: "target", title: bad, store: bad, targetCents: 1200 },
    ],
  } as unknown as Digest;
  const html = [
    digestMail(who, prices).html,
    backMail(who, [line]).html,
    confirmMail(who).html,
    confirmMail({ ...who, weekly: false }).html,
    startMail(who, "prices", { name: bad, isbn13: drop.isbn13 }).html,
    startMail(who, "shelf").html,
    welcomeMail(who).html,
    emailTemplate({
      emailType: "resetPassword",
      resetToken: "token",
      username: bad,
    }),
  ];
  applySetting("MAILING_ADDRESS", null);
  for (const each of html) expect(each).not.toContain(bad);
});

test("away, no postal address: no way to prices", () => {
  applySetting("MAILING_ADDRESS", null);
  const line = { mangaId: 1, series: "Blue Box", from: 2, to: 3 };
  const mail = backMail(reader, [{ ...line, isbn13: drop.isbn13 }]);
  expect(mail.html + mail.text).not.toMatch(/\/prices\/|See prices/);
});

test("every email the weekly yes covers can be stopped in one press", () => {
  const was = config.API_URL;
  config.API_URL = "https://api.example.com";
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
  const line = { mangaId: 1, series: "Blue Box", from: 2, to: 3 };
  const mails = [
    digestMail(reader, { ...empty, out: [release({})] }),
    backMail(reader, [line]),
    startMail(reader, "prices"),
    startMail(reader, "shelf"),
    welcomeMail(reader),
  ];
  config.API_URL = was;
  applySetting("MAILING_ADDRESS", null);
  for (const mail of mails) {
    expect(mail.headers?.["List-Unsubscribe"]).toContain(reader.code);
    expect(mail.headers?.["List-Unsubscribe-Post"]).toBe(
      "List-Unsubscribe=One-Click",
    );
    for (const half of [mail.html, mail.text])
      expect(half).toContain(`/email/unsubscribe/${reader.code}`);
  }
});

test("what to do if it wasn't them, and how to say no, are in both halves", () => {
  const weekly = confirmMail(reader);
  for (const half of [weekly.html, weekly.text]) {
    expect(half).toContain("Not you?");
  }
  const address = confirmMail({ ...reader, weekly: false });
  for (const half of [address.html, address.text])
    expect(half).toContain("Not you?");
  const reset = emailTemplate({
    emailType: "resetPassword",
    resetToken: "token",
    username: "collector",
  });
  for (const half of [reset, resetText("token", "collector")]) {
    expect(half).toContain("/reset-password/token");
    expect(half).toContain("Didn't ask for this?");
    expect(half).toContain("15 minutes");
  }
});

test("a price they named, alone: its book leads, with its cover", () => {
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
  const target = {
    key: "target:1:800",
    isbn13: "9781421598673",
    title: "Blue Box, Vol. 14 (light novel)",
    cents: 799,
    targetCents: 800,
    store: "Better World Books",
    used: true,
    coverUrl: "/api/prices/cover/9781421598673",
  };
  const mail = digestMail(reader, { ...empty, targets: [target] });
  const two = digestMail(reader, {
    ...empty,
    targets: [target, { ...target, title: "No volume here" }],
  });
  // a title that says no volume: its line, as it was
  const odd = digestMail(reader, {
    ...empty,
    targets: [{ ...target, title: "No volume here" }],
  });
  const beside = digestMail(reader, {
    ...empty,
    out: [release({})],
    targets: [target],
  });
  applySetting("MAILING_ADDRESS", null);
  const cover = "/api/prices/cover/9781421598673";
  expect(mail.html).toContain(cover);
  expect(mail.html).toContain(">Vol. 14</span>");
  expect(mail.html).toContain("$7.99");
  expect(mail.html).toContain("Your price:");
  expect(mail.html).toContain(">See prices</a>");
  expect(mail.html).not.toContain("t your price</h2>");
  expect(two.html).toContain("Also at your price</h2>");
  expect(odd.html).toContain(">At your price</h2>");
  expect(odd.html).toContain("No volume here");
  // beside other news it's a price row, pictured small as every price is
  // (with the tag at its end), not the big leading cover
  expect(beside.html).toContain(cover);
});

// every price is pictured like the email's other books: its cover, the
// series with the volume big under it ("Volume 4" said as "Vol. 4"), where
// it is, and the price on its tag at the end of the row
test("a price drop is a book's row: cover, words, then its tag", () => {
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
  const drop = {
    key: "drop:9781421510521",
    kind: "drop" as const,
    isbn13: "9781421510521",
    title: "D.Gray-man, Volume 4",
    cents: 699,
    usualCents: 999,
    store: "eBay",
    coverUrl: "/api/prices/cover/9781421510521",
  };
  const { html, text } = digestMail(reader, { ...empty, drops: [drop] });
  applySetting("MAILING_ADDRESS", null);
  expect(html).toContain("/api/prices/cover/9781421510521");
  expect(html).toContain(">D.Gray-man</span>");
  expect(html).toContain(">Vol. 4</span>");
  expect(html).toContain("Usually\u00a0$9.99");
  // the cover, then the words, then the tag
  const row = html.slice(html.indexOf("/api/prices/cover/9781421510521"));
  expect(row.indexOf(">Vol. 4<")).toBeGreaterThan(0);
  expect(row.indexOf(">Vol. 4<")).toBeLessThan(row.indexOf("$6.99"));
  expect(text).toContain("D.Gray-man, Volume 4: $6.99 at eBay");
});

// prices come 5 to a kind (MOST_PRICES): the rest wait, and aren't told
test("a long run of prices shows 5, and says how many more", () => {
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
  const drops = Array.from({ length: 7 }, (_, i) => ({
    key: `drop:${i}`,
    kind: "drop" as const,
    isbn13: `97814215100${String(i).padStart(2, "0")}`,
    title: `Monster, Vol. ${i + 1}`,
    cents: 699,
    usualCents: 999,
    store: "eBay",
  }));
  const { html, text } = digestMail(reader, { ...empty, drops });
  applySetting("MAILING_ADDRESS", null);
  expect(html.match(/>Monster<\/span>/g)).toHaveLength(5);
  expect(html).toContain("and 2 more price drops");
  expect(text).toContain("and 2 more price drops");
  expect(shownOf({ ...empty, drops }).drops).toHaveLength(5);
});

test("the email says once that prices are in it, and only when they are", () => {
  const news = { ...empty, out: [release({})], tellPrices: true };
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
  const told = digestMail(reader, news);
  const later = digestMail(reader, { ...news, tellPrices: false });
  applySetting("MAILING_ADDRESS", null);
  const without = digestMail(reader, news);
  for (const half of [told.html, told.text])
    expect(half).toContain("can show good prices on volumes you might want");
  for (const mail of [later, without])
    expect(mail.html + mail.text).not.toContain("can show good prices");
});

// a price's title split into series and volume only when it's plainly one
// volume: a run or a special edition keeps its whole title (never "Vol. s.
// 1-3", never a special edition's price shown as the plain volume's)
test("a run or a subtitled edition keeps its whole title, still pictured", () => {
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
  const row = (title: string) =>
    digestMail(reader, {
      ...empty,
      drops: [
        {
          key: `drop:${title}`,
          kind: "drop" as const,
          isbn13: "9781421510521",
          title,
          cents: 699,
          usualCents: 999,
          store: "eBay",
        },
      ],
    }).html;
  const run = row("Berserk Deluxe, Vols. 1-3");
  const special = row("Spy x Family, Vol. 12: Special Edition");
  const plainOne = row("D.Gray-man, Volume 4");
  applySetting("MAILING_ADDRESS", null);
  expect(run).toContain(">Berserk Deluxe, Vols. 1-3</span>");
  expect(run).not.toContain("Vol. s");
  expect(special).toContain(">Spy x Family, Vol. 12: Special Edition</span>");
  expect(special).not.toContain(">Vol. 12</span>");
  expect(plainOne).toContain(">Vol. 4</span>");
  // each still a row with its tag at the end
  for (const html of [run, special, plainOne])
    expect(html).toContain('width="82" align="right"');
});

test("a link's source goes before any #part, where the site can see it", async () => {
  const { from } = await import("../../digest/digestEmail.js");
  expect(from("https://x.test/deals#top", "email-owner")).toBe(
    "https://x.test/deals?via=email-owner#top",
  );
  expect(from("https://x.test/a?b=1#c")).toBe(
    "https://x.test/a?b=1&via=email#c",
  );
  expect(from("https://x.test/a")).toBe("https://x.test/a?via=email");
});

describe("the welcome that names their shelf (Sick picks)", () => {
  const picks = {
    names: [
      "Monster Guild: the Dark Lord's Comeback!",
      "Kingdom",
      "D.Gray-man",
    ],
    covers: [
      { name: "Monster Guild: the Dark Lord's Comeback!", url: null },
      { name: "Kingdom", url: "https://mangatracker.xyz/api/prices/cover/1" },
      { name: "D.Gray-man", url: null },
    ],
    series: 6,
    loved: { name: "Kingdom", score: 90 } as {
      name: string;
      score: number;
    } | null,
    toBuy: {
      isbn13: "9781974761319",
      title: "Kingdom, Vol. 3",
      alertCents: null as number | null,
    },
    country: "us" as "us" | "ca",
  };
  // prices in emails: a postal address set (each test that has none says so)
  beforeEach(() => applySetting("MAILING_ADDRESS", "PO Box 1, Testville"));
  afterEach(() => applySetting("MAILING_ADDRESS", null));
  const mail = (
    over: Partial<typeof picks> = {},
    { username = "carlos", hasApp = true } = {},
  ) =>
    welcomeMail(
      { username, code: "code-1", hasApp },
      { kind: "ready" },
      { ...picks, ...over },
    );

  test("welcomes them by name over their own shelf, and says what's good about it", () => {
    const m = mail();
    expect(m.subject).toBe("Welcome! Sick picks, carlos");
    expect(m.text).toContain("Welcome, carlos");
    expect(m.text).toContain(
      "Monster Guild, Kingdom, D.Gray-man and 3 more on one shelf. You know your manga. And Kingdom? Readers give it 9 out of 10. Good company to be in.",
    );
    // their covers, a drawn one for none, the rest as a spine
    expect(m.html).toContain("https://mangatracker.xyz/api/prices/cover/1");
    expect(m.html).toContain(">+3</td>");
    // a standalone inbox preview
    expect(m.html).toContain(
      "Monster Guild, Kingdom, D.Gray-man and 3 more, on one shelf.",
    );
  });

  test("the price on their To buy book: with the app and a postal address only", () => {
    const m = mail();
    expect(m.text).toContain("Kingdom Vol. 3 is on your To buy list.");
    expect(m.text).toContain("Name your price: ");
    expect(m.html).toContain("/to-buy?alert=9781974761319");
    // without the app, or without an address: what's new, no price asked
    expect(mail({}, { hasApp: false }).html).not.toContain("/to-buy?alert=");
    applySetting("MAILING_ADDRESS", "");
    try {
      expect(mail().html).not.toContain("/to-buy?alert=");
      expect(
        mail({ toBuy: { ...picks.toBuy, alertCents: 999 } }).text,
      ).not.toContain("$9.99");
    } finally {
      applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
    }
  });

  test("a price they named, in their own dollars", () => {
    const named = { toBuy: { ...picks.toBuy, alertCents: 999 } };
    expect(mail(named).text).toContain(
      "We're watching Kingdom Vol. 3 for $9.99 or less.",
    );
    expect(mail({ ...named, country: "ca" }).text).toContain("CA$9.99");
  });

  test("one series: a good pick, not 'you know your manga'; a made-up name: welcome aboard", () => {
    const one = mail({
      names: ["Kingdom"],
      covers: [{ name: "Kingdom", url: null }],
      series: 1,
      loved: null,
    });
    expect(one.subject).toBe("Welcome! Good pick, carlos");
    expect(one.text).toContain("Good pick. Kingdom is a great place to start.");
    expect(one.text).not.toContain("You know your manga");
    expect(mail({}, { username: "reader123456" }).text).toContain(
      "Welcome aboard",
    );
  });

  test("names that would read the same are told apart; a long one keeps its volume", () => {
    const m = mail({
      names: ["Overlord Light Novel", "Overlord", "Kingdom"],
      covers: [],
      loved: null,
      toBuy: {
        ...picks.toBuy,
        title: "The Rising of the Shield Hero, Vol. 13",
      },
    });
    expect(m.text).toContain(
      "Overlord (light novel), Overlord, Kingdom and 3 more",
    );
    expect(m.text).toMatch(
      /The Rising of the.* Vol\. 13 is on your To buy list/,
    );
    expect(m.text).not.toContain("……");
    expect(mail({ series: 4 }).text).toContain("and one more");
  });

  test("an empty shelf or no volumes marked still gets its own welcome", () => {
    expect(
      welcomeMail({ username: "carlos", code: "c" }, { kind: "empty" }, picks)
        .subject,
    ).toBe("Welcome! What are you reading?");
  });
});

describe("shelf-only mode: nothing about prices in any email", () => {
  beforeEach(() => applySetting("MAILING_ADDRESS", "PO Box 1, Testville"));
  afterEach(() => applySetting("MAILING_ADDRESS", null));

  test("the weekly email is their shelf's news alone: no prices, no price tip", () => {
    const news: Digest = {
      out: [release({ isbn13: "9781421520544" })],
      soon: [],
      drops: [],
    };
    const priced = digestMail(reader, news);
    const shelfOnly = digestMail({ ...reader, shelfOnly: true }, news);
    expect(priced.text).toContain("/prices/");
    expect(shelfOnly.text).not.toContain("/prices/");
    expect(shelfOnly.text).not.toMatch(/Name your price|price/i);
  });

  test("the day-3 email never asks for a price", () => {
    const m = startMail(
      { ...reader, shelfOnly: true, hasApp: true },
      "prices",
      { name: "Kingdom Vol. 3", isbn13: "9781974761319" },
    );
    expect(m.subject).not.toMatch(/price/i);
    expect(m.text).not.toMatch(/Name your price|\/prices\//);
  });

  test("the welcome names their shelf, never their To buy price", () => {
    const picks = {
      names: ["Kingdom"],
      covers: [{ name: "Kingdom", url: null }],
      series: 1,
      loved: null,
      toBuy: {
        isbn13: "9781974761319",
        title: "Kingdom, Vol. 3",
        alertCents: 999,
      },
      country: "us" as const,
    };
    const m = welcomeMail(
      { ...reader, hasApp: true, shelfOnly: true },
      { kind: "ready" },
      picks,
    );
    expect(m.text).toContain("Good pick. Kingdom is a great place to start.");
    expect(m.text).not.toMatch(/to-buy|\$9\.99|Name your price/);
  });
});

test("shelf-only mode: the away-a-month email sends each volume to its series", () => {
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
  try {
    const line = {
      mangaId: 1,
      series: "Vagabond",
      from: 37,
      to: 38,
      isbn13: "9781421520544",
    };
    expect(backMail(reader, [line]).text).toContain("/prices/");
    const m = backMail({ ...reader, shelfOnly: true }, [line]);
    expect(m.text).not.toContain("/prices/");
    expect(m.text).not.toMatch(/See prices/);
  } finally {
    applySetting("MAILING_ADDRESS", null);
  }
});
