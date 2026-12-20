// The emails beside the weekly one: which, when, and what they say
// (src/digest/lifeRules.ts, digestEmail.ts)
import {
  backlogOf,
  lifeEmailFor,
  lifeKey,
  type LifeReader,
} from "../../digest/lifeRules.js";
import { backMail, startMail, welcomeMail } from "../../digest/digestEmail.js";
import { applySetting } from "../../owner/siteSettings.js";
import { surelyOut, type DigestSeries } from "../../digest/digestRules.js";

const DAY = 24 * 60 * 60 * 1000;
// after the welcome and nudge shipped (lifeRules.ts LIFE_EMAILS_SINCE)
const now = new Date("2027-01-20T15:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * DAY);
const reader = (over: Partial<LifeReader> = {}): LifeReader => ({
  createdAt: ago(1),
  sent: new Map(),
  lastVisit: ago(0),
  digestSentAt: null,
  series: 0,
  toBuy: 0,
  backlog: [],
  ...over,
});
const line = { mangaId: 7, series: "Blue Box", from: 15, to: 17 };

test("a new reader is welcomed once, in their first two weeks", () => {
  expect(lifeEmailFor(reader(), now)).toBe("welcome");
  expect(lifeEmailFor(reader({ createdAt: ago(20) }), now)).toBeNull();
  expect(
    lifeEmailFor(
      reader({ sent: new Map([[lifeKey("welcome"), ago(0)]]) }),
      now,
    ),
  ).toBeNull();
});

test("three days on, a nudge only while something is still unwatched", () => {
  const welcomed = new Map([[lifeKey("welcome"), ago(3)]]);
  const base = { createdAt: ago(4), sent: welcomed };
  expect(lifeEmailFor(reader(base), now)).toBe("start");
  expect(lifeEmailFor(reader({ ...base, series: 3 }), now)).toBe("start");
  // shelf and prices both set: nothing to nudge
  expect(
    lifeEmailFor(reader({ ...base, series: 3, toBuy: 1 }), now),
  ).toBeNull();
  // never the day after the welcome
  expect(
    lifeEmailFor(
      reader({ ...base, sent: new Map([[lifeKey("welcome"), ago(1)]]) }),
      now,
    ),
  ).toBeNull();
  // once
  const both = new Map([...welcomed, [lifeKey("start"), ago(1)]]);
  expect(lifeEmailFor(reader({ ...base, sent: both }), now)).toBeNull();
});

test("away a month with volumes out: told, then not again for 90 days", () => {
  const away = {
    createdAt: ago(200),
    lastVisit: ago(40),
    backlog: [line],
    sent: new Map([[lifeKey("welcome"), ago(199)]]),
  };
  expect(lifeEmailFor(reader(away), now)).toBe("back");
  // nothing out for them: no email
  expect(lifeEmailFor(reader({ ...away, backlog: [] }), now)).toBeNull();
  // here lately
  expect(lifeEmailFor(reader({ ...away, lastVisit: ago(10) }), now)).toBeNull();
  // the weekly email went this week
  expect(
    lifeEmailFor(reader({ ...away, digestSentAt: ago(2) }), now),
  ).toBeNull();
  const told = new Map([...away.sent, [lifeKey("back"), ago(30)]]);
  expect(lifeEmailFor(reader({ ...away, sent: told }), now)).toBeNull();
  const longAgo = new Map([...away.sent, [lifeKey("back"), ago(100)]]);
  expect(lifeEmailFor(reader({ ...away, sent: longAgo }), now)).toBe("back");
});

test("the backlog: volumes out past where they are, unbroken, most first", () => {
  const series = (
    name: string,
    owned: number[],
    days: (string | null)[],
  ): DigestSeries => ({
    mangaId: name.length,
    name,
    readVolume: null,
    owned,
    line: null,
    seenVolume: null,
    hiddenVolumes: [],
    volumes: days.map((published, i) => ({
      volume: i + 1,
      isbn13: `97800000000${i}`,
      title: `${name} ${i + 1}`,
      published,
    })),
  });
  const today = "2026-12-16";
  const got = backlogOf(
    [
      series("Ab", [1], ["2020-01-01", "2026-10-01", "2026-11"]),
      series("Abcd", [1, 2, 3], ["2020", "2020", "2020", "2026-11-30"]),
      // the next one still to come: nothing
      series("Abcdef", [1], ["2020-01-01", "2027-01-05"]),
      // nothing of it yet: not theirs to hear about
      series("Abcdefgh", [], ["2020-01-01"]),
    ],
    today,
  );
  expect(got).toEqual([
    { mangaId: 2, series: "Ab", from: 2, to: 3, isbn13: "978000000001" },
    { mangaId: 4, series: "Abcd", from: 4, to: 4, isbn13: "978000000003" },
  ]);
});

test("the backlog says only what's certain, and nothing they've hidden", () => {
  const series = (over: Partial<DigestSeries>): DigestSeries => ({
    mangaId: 1,
    name: "Blue Box",
    readVolume: null,
    owned: [1],
    line: null,
    seenVolume: null,
    hiddenVolumes: [],
    volumes: ["2020-01-01", "2026-10-01", "2026-12"].map((published, i) => ({
      volume: i + 1,
      isbn13: `97800000000${i}`,
      title: `Blue Box ${i + 1}`,
      published,
    })),
    ...over,
  });
  const told = (over: Partial<DigestSeries>, today = "2026-12-16") =>
    backlogOf([series(over)], today)[0];
  // a month alone: out once the month is over, not from its 1st
  expect(told({})).toMatchObject({ from: 2, to: 2 });
  expect(told({}, "2027-01-02")).toMatchObject({ from: 2, to: 3 });
  // a date that can't be one says nothing
  for (const published of ["2026-00", "2026-13", "2099-00-01", "TBA", ""])
    expect(surelyOut(published, "2026-12-16")).toBe(false);
  expect(surelyOut("2025", "2026-12-16")).toBe(true);
  expect(surelyOut("2026", "2026-12-16")).toBe(false);
  // hidden, or seen on the site: never named, and they're still where they are
  expect(told({ hiddenVolumes: [2] })).toBeUndefined();
  expect(told({ seenVolume: 2 }, "2027-01-02")).toMatchObject({
    from: 3,
    to: 3,
    upTo: 1,
  });
});

const who = { username: "collector", code: "abcdefghijklmnopqrstuvwxyz" };

test("each email says where its links came from, and how to stop it", () => {
  for (const mail of [
    welcomeMail(who),
    startMail(who, "shelf"),
    backMail(who, [line]),
  ]) {
    expect(mail.html).toMatch(/\?via=email-(welcome|start|back)/);
    expect(mail.html).toContain(`/email/unsubscribe/${who.code}`);
    expect(mail.text).toContain("Unsubscribe:");
    // never a store's link: only the site's, and the app's stores
    for (const [, url] of mail.html.matchAll(/href="([^"]+)"/g))
      expect(url).toMatch(
        /^(https?:\/\/[^/]*(mangatracker|localhost)|https:\/\/apps\.apple\.com|https:\/\/play\.google\.com)/,
      );
  }
  expect(backMail(who, [line]).subject).toBe("Blue Box Vols. 15-17 are out");
  expect(
    backMail(who, [line, { ...line, mangaId: 8, from: 3, to: 3 }]).subject,
  ).toBe("Blue Box Vols. 15-17 are out, and 1 more series");
  expect(startMail(who, "shelf").subject).toMatch(/series/);
  // the price nudge only with a postal address; without, never the app
  applySetting("MAILING_ADDRESS", null);
  expect(startMail(who, "prices").html).not.toContain("apps.apple.com");
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
  expect(startMail(who, "prices").subject).toMatch(/price/);
});

test("a reader's name is never read as HTML", () => {
  const mail = welcomeMail({ ...who, username: "<b>x</b>" });
  expect(mail.html).not.toContain("<b>x</b>");
});

test("the day-3 nudge names their next volume and points to the app", () => {
  // the app pointed to only with a postal address set
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
  const mail = startMail(who, "prices", {
    name: "Blue Box Vol. 15",
    isbn13: "9781974700015",
  });
  expect(mail.html).toContain("Blue Box Vol. 15 is next for your shelf");
  expect(mail.subject).toBe("Name your price on Blue Box Vol. 15");
  expect(mail.html).toContain("apps.apple.com");
  expect(mail.html).toContain("play.google.com");
  expect(mail.text).toContain("Android: https://play.google.com");
  // no store links, no prices
  expect(mail.html).not.toContain("/prices/");
  // a welcome to a reader with series already doesn't ask for the first
  expect(welcomeMail(who, 3).html).toContain("Add the rest of your series");
  // the app, for both phones
  const welcome = welcomeMail(who);
  expect(welcome.html).toContain("apps.apple.com");
  expect(welcome.html).toContain("play.google.com");
  expect(welcome.html).toContain(">iPhone app<");
  expect(welcome.html).toContain(">Android app<");
  // without the address: the welcome is the account alone, no app
  applySetting("MAILING_ADDRESS", null);
  const plain = welcomeMail(who);
  expect(plain.html).not.toContain("apps.apple.com");
  expect(plain.html).not.toContain("Get price drops on your phone");
  expect(plain.html).toContain("Add your series");
});

test("readers who signed up before the welcome shipped aren't welcomed late", () => {
  const before = new Date("2026-12-10T12:00:00Z");
  expect(
    lifeEmailFor(
      {
        createdAt: before,
        sent: new Map(),
        lastVisit: null,
        digestSentAt: null,
        series: 0,
        toBuy: 0,
        backlog: [],
      },
      new Date("2026-12-18T12:00:00Z"),
    ),
  ).toBe(null);
});
