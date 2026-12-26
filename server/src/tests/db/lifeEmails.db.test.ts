// The emails beside the weekly one, sent from a real database
// (src/digest/lifeEmails.ts): to whom, once, and put back when one fails
import { applySetting } from "../../owner/siteSettings.js";
import {
  forgetLifeLooked,
  sendDueLifeEmails,
} from "../../digest/lifeEmails.js";
import type { Mail } from "../../digest/digestEmail.js";
import userQueries from "../../models/userQueries.js";
import { volumesKey } from "../../prices/volumesKey.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

// midday in New York: everyone's waking hours
const now = new Date("2027-01-20T17:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

async function reader(name: string, over: Record<string, unknown> = {}) {
  const id = (await userQueries.addUser(name, "a long password"))!;
  await prisma.user.update({
    where: { id },
    data: {
      recoveryEmail: `${name}@example.com`,
      emailCode: `${name}-code-abcdefghijklmnop`,
      emailConfirmed: true,
      weeklyEmail: true,
      createdAt: new Date(now.getTime() - DAY),
      prefs: { timeZone: "America/New_York" },
      ...over,
    },
  });
  return id;
}

let outbox: { to: string; mail: Mail }[];
const keep = async (to: string, mail: Mail) => {
  outbox.push({ to, mail });
};

beforeEach(async () => {
  // mail that sells carries a postal address: set, or nothing goes
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
  await emptyDb();
  forgetLifeLooked();
  outbox = [];
});
afterAll(closeDb);

test("a new reader is welcomed once; one with the weekly email off isn't", async () => {
  const id = await reader("newreader");
  await reader("quietreader", { weeklyEmail: false });
  await reader("unconfirmed", { emailConfirmed: false });
  const first = await sendDueLifeEmails(now, 10, keep);
  expect(first.sent).toBe(1);
  expect(outbox.map((o) => o.to)).toEqual(["newreader@example.com"]);
  expect(outbox[0]!.mail.subject).toBe("Welcome! What are you reading?");
  expect(await prisma.digestItem.findMany({ where: { userId: id } })).toEqual([
    expect.objectContaining({ item: "life:welcome" }),
  ]);
  // the next run, and the next day: not again
  forgetLifeLooked();
  await sendDueLifeEmails(new Date(now.getTime() + DAY / 2), 10, keep);
  expect(outbox).toHaveLength(1);
});

test("a mail that fails is put back, to go another day", async () => {
  const id = await reader("failreader");
  const result = await sendDueLifeEmails(now, 10, async () => {
    throw new Error("mail down");
  });
  expect(result.failed).toBe(1);
  expect(await prisma.digestItem.count({ where: { userId: id } })).toBe(0);
  forgetLifeLooked();
  await sendDueLifeEmails(now, 10, keep);
  expect(outbox).toHaveLength(1);
});

test("three days on with an empty shelf: the nudge to add a series", async () => {
  const id = await reader("slowstart", {
    createdAt: new Date(now.getTime() - 4 * DAY),
  });
  await prisma.digestItem.create({
    data: {
      userId: id,
      item: "life:welcome",
      sentAt: new Date(now.getTime() - 3 * DAY),
    },
  });
  await sendDueLifeEmails(now, 10, keep);
  expect(outbox.map((o) => o.mail.subject)).toEqual([
    "Already keep a manga list?",
  ]);
});

test("the nudge waits out their weekend, which is the weekly email's; a welcome doesn't", async () => {
  // Saturday noon in New York
  const saturday = new Date("2027-01-23T17:00:00Z");
  const id = await reader("weekendstart", {
    createdAt: new Date(saturday.getTime() - 4 * DAY),
    prefs: { timeZone: "America/New_York" },
  });
  await prisma.digestItem.create({
    data: {
      userId: id,
      item: "life:welcome",
      sentAt: new Date(saturday.getTime() - 3 * DAY),
    },
  });
  await reader("weekendjoiner", {
    createdAt: new Date(saturday.getTime() - 60 * 60_000),
    prefs: { timeZone: "America/New_York" },
  });
  await sendDueLifeEmails(saturday, 10, keep);
  expect(outbox.map((o) => o.to)).toEqual(["weekendjoiner@example.com"]);
  // Monday, and it goes
  outbox.length = 0;
  await sendDueLifeEmails(new Date(saturday.getTime() + 2 * DAY), 10, keep);
  expect(outbox.map((o) => o.mail.subject)).toEqual([
    "Already keep a manga list?",
  ]);
});

test("asleep: nothing goes until their morning", async () => {
  await reader("sleeper", { prefs: { timeZone: "Asia/Tokyo" } });
  // 2am in Tokyo
  await sendDueLifeEmails(new Date("2026-12-16T17:00:00Z"), 10, keep);
  expect(outbox).toEqual([]);
});

test("away a month with no visit on record: what's waiting for their shelf", async () => {
  const NAME = "Zzlife Away Manga";
  const key = volumesKey(NAME);
  await prisma.seriesVolumes.deleteMany({ where: { key } });
  await prisma.seriesVolumes.create({
    data: {
      key,
      volumes: [1, 2, 3].map((n) => ({
        volume: n,
        isbn13: `979999998000${n}`,
        title: `${NAME}, Vol. ${n}`,
        published: new Date(now.getTime() - (400 - n * 100) * DAY)
          .toISOString()
          .slice(0, 10),
      })),
    },
  });
  try {
    const id = await reader("gonereader", {
      createdAt: new Date(now.getTime() - 200 * DAY),
    });
    await prisma.digestItem.create({
      data: {
        userId: id,
        item: "life:welcome",
        sentAt: new Date(now.getTime() - 199 * DAY),
      },
    });
    await prisma.manga.create({
      data: {
        userId: id,
        name: NAME,
        volumesOwned: 1,
        updatedAt: new Date(now.getTime() - 60 * DAY),
      },
    });
    // visits counted only lately: nobody is "away" by their shelf yet
    const other = await reader("countstarter", { weeklyEmail: false });
    await prisma.userVisit.create({
      data: { userId: other, day: new Date(now.getTime() - 5 * DAY) },
    });
    await sendDueLifeEmails(now, 10, keep);
    expect(outbox).toEqual([]);
    // counted for months: their shelf's last change, 60 days ago, says away
    forgetLifeLooked();
    await prisma.userVisit.create({
      data: { userId: other, day: new Date(now.getTime() - 100 * DAY) },
    });
    await sendDueLifeEmails(now, 10, keep);
    expect(outbox.map((o) => o.mail.subject)).toEqual([
      `${NAME} Vols. 2-3 are out`,
    ]);
    expect(outbox[0]!.mail.html).toContain(
      "/prices/9799999980002?via=email-back",
    );
    // a visit lately: not away, nothing more
    forgetLifeLooked();
    outbox = [];
    await prisma.digestItem.deleteMany({
      where: { userId: id, item: "life:back" },
    });
    await prisma.userVisit.create({
      data: { userId: id, day: new Date(now.getTime() - 2 * DAY) },
    });
    await sendDueLifeEmails(now, 10, keep);
    expect(outbox).toEqual([]);
  } finally {
    await prisma.seriesVolumes.deleteMany({ where: { key } });
  }
});

test("what's out is by the reader's own day, not the server's", async () => {
  const NAME = "Zzlife Evening Manga";
  const key = volumesKey(NAME);
  // 5pm on the 20th in Los Angeles: the 21st already, by the server's clock
  const evening = new Date("2027-01-21T01:00:00Z");
  await prisma.seriesVolumes.deleteMany({ where: { key } });
  await prisma.seriesVolumes.create({
    data: {
      key,
      volumes: [
        { volume: 1, published: "2026-06-01" },
        { volume: 2, published: "2027-01-10" },
        // tomorrow, where they are
        { volume: 3, published: "2027-01-21" },
      ].map((v) => ({
        ...v,
        isbn13: `979999997000${v.volume}`,
        title: `${NAME}, Vol. ${v.volume}`,
      })),
    },
  });
  try {
    const id = await reader("eveningreader", {
      createdAt: new Date(evening.getTime() - 200 * DAY),
      prefs: { timeZone: "America/Los_Angeles" },
    });
    await prisma.manga.create({
      data: { userId: id, name: NAME, volumesOwned: 1 },
    });
    await prisma.userVisit.create({
      data: { userId: id, day: new Date(evening.getTime() - 40 * DAY) },
    });
    await sendDueLifeEmails(evening, 10, keep);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.mail.subject).toContain("Vol. 2");
    expect(outbox[0]!.mail.subject).not.toContain("2-3");
  } finally {
    await prisma.seriesVolumes.deleteMany({ where: { key } });
  }
});

test("away by their visits: told once, and not if the weekly email just went", async () => {
  const NAME = "Zzlife Visit Manga";
  const key = volumesKey(NAME);
  await prisma.seriesVolumes.deleteMany({ where: { key } });
  await prisma.seriesVolumes.create({
    data: {
      key,
      volumes: [1, 2].map((n) => ({
        volume: n,
        isbn13: `979999997000${n}`,
        title: `${NAME}, Vol. ${n}`,
        published: new Date(now.getTime() - (300 - n * 100) * DAY)
          .toISOString()
          .slice(0, 10),
      })),
    },
  });
  try {
    const id = await reader("visitgone", {
      createdAt: new Date(now.getTime() - 300 * DAY),
      digestSentAt: new Date(now.getTime() - 2 * DAY),
    });
    await prisma.digestItem.create({
      data: {
        userId: id,
        item: "life:welcome",
        sentAt: new Date(now.getTime() - 299 * DAY),
      },
    });
    await prisma.manga.create({
      data: { userId: id, name: NAME, volumesOwned: 1 },
    });
    await prisma.userVisit.create({
      data: { userId: id, day: new Date(now.getTime() - 45 * DAY) },
    });
    // the weekly email went two days ago: not this week
    await sendDueLifeEmails(now, 10, keep);
    expect(outbox).toEqual([]);
    forgetLifeLooked();
    await prisma.user.update({
      where: { id },
      data: { digestSentAt: new Date(now.getTime() - 9 * DAY) },
    });
    await sendDueLifeEmails(now, 10, keep);
    expect(outbox.map((o) => o.mail.subject)).toEqual([
      `${NAME} Vol. 2 is out`,
    ]);
    // told: not again
    forgetLifeLooked();
    await sendDueLifeEmails(now, 10, keep);
    expect(outbox).toHaveLength(1);
  } finally {
    await prisma.seriesVolumes.deleteMany({ where: { key } });
  }
});

test("no mailing address in Settings: still sent, with no prices or address", async () => {
  await reader("noaddress");
  applySetting("MAILING_ADDRESS", null);
  expect((await sendDueLifeEmails(now, 10, keep)).sent).toBe(1);
  expect(outbox[0]!.mail.html).not.toContain("/prices/");
  expect(outbox[0]!.mail.html).not.toContain("PO Box");
});

test("the address is at the foot of each email", async () => {
  await reader("footreader");
  await sendDueLifeEmails(now, 10, keep);
  expect(outbox[0]!.mail.html).toContain("PO Box 1, Testville");
  expect(outbox[0]!.mail.text).toContain("PO Box 1, Testville");
});

test("never to a reader suspended, closing their account, or unconfirmed", async () => {
  await reader("suspended", { suspendedUntil: new Date(now.getTime() + DAY) });
  await reader("closing", { deletingAt: new Date(now.getTime() + DAY) });
  await reader("unconfirmd", { emailConfirmed: false });
  await reader("nocode", { emailCode: null });
  await sendDueLifeEmails(now, 10, keep);
  expect(outbox).toEqual([]);
});

test("two readers in one run: each mail to its own reader, with their own name", async () => {
  await reader("firstone");
  await reader("secondone");
  await sendDueLifeEmails(now, 10, keep);
  expect(outbox).toHaveLength(2);
  for (const { to, mail } of outbox) {
    const name = to.split("@")[0]!;
    expect(mail.text).toContain(`Hi ${name}, welcome`);
    expect(mail.html).toContain(`/email/unsubscribe/${name}-code-`);
    const other = name === "firstone" ? "secondone" : "firstone";
    expect(mail.html).not.toContain(other);
  }
});

test("not within a day of their weekly email, and the day's mail is counted with it", async () => {
  const id = await reader("justmailed", {
    createdAt: new Date(now.getTime() - 4 * DAY),
    digestSentAt: new Date(now.getTime() - 10 * 60 * 60 * 1000),
  });
  // welcomed, with the day-3 nudge due
  await prisma.digestItem.create({
    data: {
      userId: id,
      item: "life:welcome",
      sentAt: new Date(now.getTime() - 3 * DAY),
    },
  });
  await sendDueLifeEmails(now, 10, keep);
  expect(outbox).toEqual([]);
  // a day on: it goes, and counted in the weekly email's share of the day
  forgetLifeLooked();
  await prisma.user.update({
    where: { id },
    data: { digestSentAt: new Date(now.getTime() - 21 * 60 * 60 * 1000) },
  });
  await sendDueLifeEmails(now, 10, keep);
  expect(outbox.map((o) => o.to)).toEqual(["justmailed@example.com"]);
  const day = now.toISOString().slice(0, 10);
  const share = await prisma.$queryRaw<{ calls: number }[]>`
    SELECT calls FROM api_usage WHERE provider = ${`weekly-email:${day}`}`;
  expect(share.map((r) => Number(r.calls))).toEqual([1]);
});

test("away with nothing out for them: noted, and their shelf isn't read again for a week", async () => {
  const id = await reader("awaynothing", {
    createdAt: new Date(now.getTime() - 300 * DAY),
    digestSentAt: new Date(now.getTime() - 30 * DAY),
  });
  await prisma.digestItem.create({
    data: {
      userId: id,
      item: "life:welcome",
      sentAt: new Date(now.getTime() - 299 * DAY),
    },
  });
  await prisma.userVisit.create({
    data: { userId: id, day: new Date(now.getTime() - 45 * DAY) },
  });
  await sendDueLifeEmails(now, 10, keep);
  expect(outbox).toEqual([]);
  const checked = await prisma.digestItem.findUnique({
    where: { userId_item: { userId: id, item: "checked:back" } },
  });
  expect(checked?.sentAt).toEqual(now);
  // a restart (nothing kept in memory): still not looked at again this week
  forgetLifeLooked();
  const again = await sendDueLifeEmails(
    new Date(now.getTime() + 2 * DAY),
    10,
    keep,
  );
  expect(again.due).toBe(0);
});

test("just signed up: the welcome goes now, whatever their hour", async () => {
  // 2 a.m. in Tokyo: the hourly run waits for their morning
  const id = await reader("nightowl", { prefs: { timeZone: "Asia/Tokyo" } });
  await sendDueLifeEmails(now, 10, keep);
  expect(outbox).toEqual([]);
  // on the site this minute (welcomeNow): sent
  await sendDueLifeEmails(now, 1, keep, id);
  expect(outbox.map((o) => o.mail.subject)).toEqual([
    "Welcome! What are you reading?",
  ]);
  // and only once
  await sendDueLifeEmails(now, 1, keep, id);
  expect(outbox).toHaveLength(1);
});

test("sent at once, only a welcome: a day-3 nudge waits for the hourly run", async () => {
  // 2 a.m. in Tokyo, and the nudge is due
  const id = await reader("latenight", {
    createdAt: new Date(now.getTime() - 4 * DAY),
    prefs: { timeZone: "Asia/Tokyo" },
  });
  await prisma.digestItem.create({
    data: {
      userId: id,
      item: "life:welcome",
      sentAt: new Date(now.getTime() - 3 * DAY),
    },
  });
  await sendDueLifeEmails(now, 1, keep, id, "welcome");
  expect(outbox).toEqual([]);
});

const MINUTE = 60_000;
const at = (minutes: number) => new Date(now.getTime() + minutes * MINUTE);

test("half an hour to add their series: a run that comes too early costs nothing", async () => {
  const id = await reader("justjoined", { createdAt: now });
  // confirmed at five minutes: not yet
  await sendDueLifeEmails(at(5), 1, keep, id, "welcome");
  await sendDueLifeEmails(at(20), 10, keep);
  expect(outbox).toEqual([]);
  // the next hourly run, with what they added by then
  await prisma.manga.create({ data: { userId: id, name: "Zz Welcome" } });
  await sendDueLifeEmails(at(80), 10, keep);
  expect(outbox.map((o) => o.mail.subject)).toEqual([
    "Welcome! Which volume is next?",
  ]);
});

test("the welcome is for the shelf they have", async () => {
  const one = await reader("oneseries");
  const { id: manga } = await prisma.manga.create({
    data: { userId: one, name: "Zz Welcome" },
  });
  const set = await reader("allset");
  await prisma.manga.create({
    data: { userId: set, name: "Zz Welcome", volumesOwned: 2 },
  });
  await sendDueLifeEmails(now, 10, keep);
  const mailTo = (name: string) =>
    outbox.find((o) => o.to === `${name}@example.com`)!.mail;
  expect(mailTo("oneseries").html).toContain(`/details/${manga}?via=`);
  // volumes marked: the welcome names their own shelf (welcomePicks.ts)
  const allset = mailTo("allset");
  expect(allset.subject).toBe("Welcome! Good pick, allset");
  expect(allset.text).toContain("Welcome, allset");
  expect(allset.text).toContain(
    "Good pick. Zz Welcome is a great place to start.",
  );
});

test("release checks off: no welcome until they're on", async () => {
  const id = await reader("nochecks", {
    prefs: { timeZone: "America/New_York", releaseChecks: "off" },
  });
  await sendDueLifeEmails(now, 10, keep);
  expect(outbox).toEqual([]);
  expect(await prisma.digestItem.count({ where: { userId: id } })).toBe(0);
  await prisma.user.update({
    where: { id },
    data: { prefs: { timeZone: "America/New_York" } },
  });
  forgetLifeLooked();
  await sendDueLifeEmails(now, 10, keep);
  expect(outbox).toHaveLength(1);
});

test("joined in the last two hours: the regular run welcomes them at night too, later it waits", async () => {
  // 2 a.m. in Tokyo, 40 minutes after they joined: they're up
  const at = new Date("2026-12-18T17:00:00Z");
  await reader("owl", {
    prefs: { timeZone: "Asia/Tokyo" },
    createdAt: new Date(at.getTime() - 40 * 60_000),
  });
  // three hours on, at night still: waits for their morning
  await reader("late", {
    prefs: { timeZone: "Asia/Tokyo" },
    createdAt: new Date(at.getTime() - 3 * 60 * 60_000),
  });
  await sendDueLifeEmails(at, 10, keep);
  expect(outbox.map((o) => o.to)).toEqual(["owl@example.com"]);
});

test("the quarter-hourly welcome run sends only welcomes, and a just-joined reader is looked at again next run", async () => {
  const at = new Date("2026-12-18T17:00:00Z");
  // joined 20 minutes ago: too soon; then 35 minutes: welcomed
  const id = await reader("fresh", {
    prefs: { timeZone: "Asia/Tokyo" },
    createdAt: new Date(at.getTime() - 20 * 60_000),
  });
  await sendDueLifeEmails(at, 10, keep, undefined, "welcome");
  expect(outbox).toEqual([]);
  await sendDueLifeEmails(
    new Date(at.getTime() + 15 * 60_000),
    10,
    keep,
    undefined,
    "welcome",
  );
  expect(outbox.map((o) => o.to)).toEqual(["fresh@example.com"]);
  expect(id).toBeGreaterThan(0);
});

test("the welcome's shelf: one series in two editions is one, a light novel is its own, covers match the names", async () => {
  const { welcomePicks } = await import("../../digest/welcomePicks.js");
  const id = await reader("picks");
  const t = (min: number) => new Date(now.getTime() - min * 60_000);
  for (const [name, lightNovel, at] of [
    ["Kingdom", false, 1],
    ["Kingdom", false, 2],
    ["Overlord", true, 3],
    ["Overlord", false, 4],
    ["Bleach", false, 5],
  ] as const)
    await prisma.manga.create({
      data: { userId: id, name, lightNovel, volumesOwned: 1, updatedAt: t(at) },
    });
  // on To buy, a book with no catalog row yet: left out
  await prisma.toBuy.create({ data: { userId: id, isbn13: "9780000000999" } });
  const picks = await welcomePicks({ id, prefs: { country: "ca" } });
  expect(picks.names).toEqual(["Kingdom", "Overlord Light Novel", "Overlord"]);
  expect(picks.covers.map((c) => c.name)).toEqual(picks.names);
  expect(picks.series).toBe(4);
  expect(picks.toBuy).toBeNull();
  expect(picks.country).toBe("ca");
});
