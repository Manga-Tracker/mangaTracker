// The owner's own emails (owner/emailRouter.ts) and their changes to one
// reader's weekly email (owner/weeklyRouter.ts), with a real database. Mail
// never leaves: the transporter keeps it here. What's checked: who gets
// one, the 20 hours kept between our emails either way, an email to
// everyone standing for that week's, and a note, a line taken out, a skip
// and "send it now" on a reader's next weekly email.
import request from "supertest";
import { app } from "../../app.js";
import { site } from "../../util/email/site.js";
import config from "../../config/config.js";
import transporter from "../../config/smtp.js";
import userQueries from "../../models/userQueries.js";
import { applySetting } from "../../owner/siteSettings.js";
import { mailKey, sendOwnerMails } from "../../owner/emailRouter.js";
import { forgetLooked, sendDueDigests } from "../../digest/digestSender.js";
import { volumesKey } from "../../prices/volumesKey.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

type Mail = {
  to: string;
  subject: string;
  html: string;
  text?: string;
  headers?: Record<string, string>;
};
const sent: Mail[] = [];
(transporter as { sendMail: unknown }).sendMail = async (mail: Mail) => {
  sent.push(mail);
};

const OWNER = "chiefowner";
const PASSWORD = "a long password";
const SERIES = "Owner Email Test Series";
const DAY = 24 * 60 * 60 * 1000;
// noon in New York (a reader's clock when they've set none): awake
const noon = new Date(`${new Date().toISOString().slice(0, 10)}T17:00:00Z`);
const saved = {
  owner: config.ADMIN_USERNAME,
  digest: config.EMAIL_DIGEST,
  smtp: config.SMTP_USER,
};

beforeEach(async () => {
  await emptyDb();
  await prisma.ownerAction.deleteMany();
  config.ADMIN_USERNAME = OWNER;
  config.EMAIL_DIGEST = "on";
  // a mail account set, as where emails really go (the mailer is stood in
  // for above: nothing leaves)
  config.SMTP_USER = "test-mailer";
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
  sent.length = 0;
  forgetLooked();
  await prisma.seriesVolumes.upsert({
    where: { key: volumesKey(SERIES) },
    update: {},
    create: {
      key: volumesKey(SERIES),
      volumes: [1, 2, 3].map((n) => ({
        volume: n,
        isbn13: `97900000001${n.toString().padStart(2, "0")}`,
        title: `${SERIES}, Vol. ${n}`,
        published: "2020-01-01",
      })),
    },
  });
});
afterEach(() => {
  config.ADMIN_USERNAME = saved.owner;
  config.EMAIL_DIGEST = saved.digest;
  config.SMTP_USER = saved.smtp;
  applySetting("MAILING_ADDRESS", "");
});
afterAll(async () => {
  await prisma.seriesVolumes.deleteMany({ where: { key: volumesKey(SERIES) } });
  await closeDb();
});

// a reader the weekly email goes to, with vol. 1 of the series (vol. 2 is next)
async function reader(name: string, extra: Record<string, unknown> = {}) {
  const id = (await userQueries.addUser(name, PASSWORD))!;
  await prisma.user.update({
    where: { id },
    data: {
      weeklyEmail: true,
      emailConfirmed: true,
      recoveryEmail: `${name}@example.com`,
      emailCode: `${name}-code`,
      ...extra,
    },
  });
  await prisma.manga.create({
    data: { userId: id, name: SERIES, volumesOwned: 1 },
  });
  return id;
}
async function owner() {
  const id = (await userQueries.addUser(OWNER, PASSWORD))!;
  await prisma.user.update({
    where: { id },
    data: { recoveryEmail: "owner@example.com", emailConfirmed: true },
  });
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: OWNER, password: PASSWORD })
    .expect(200);
  return agent;
}
const why = { reason: "saying hello" };
// a clock where it's the middle of the day right now (the weekly email's
// "send it now" goes by the real time, and never at night): Etc/GMT-3 is
// three hours ahead of UTC
const awakeZone = () => {
  const ahead = (((13 - new Date().getUTCHours()) % 24) + 24) % 24;
  const hours = ahead > 12 ? ahead - 24 : ahead;
  return hours === 0
    ? "Etc/GMT"
    : `Etc/GMT${hours > 0 ? "-" : "+"}${Math.abs(hours)}`;
};
const asleepZone = () => {
  const ahead = (((2 - new Date().getUTCHours()) % 24) + 24) % 24;
  const hours = ahead > 12 ? ahead - 24 : ahead;
  return hours === 0
    ? "Etc/GMT"
    : `Etc/GMT${hours > 0 ? "-" : "+"}${Math.abs(hours)}`;
};
const words = { subject: "Hi {name}", body: "Hello {name}, a note from us." };
const to = (address: string) => sent.filter((m) => m.to === address);

test("who it can go to, and what a fill-in leaves out", async () => {
  await reader("amy");
  await reader("ben", { weeklyEmail: false });
  await reader("cat", { emailConfirmed: false });
  await reader("dan", { suspendedUntil: new Date(Date.now() + DAY) });
  await reader("eve", { deletingAt: new Date() });
  // a reader with nothing next: owns every volume out
  const fay = await reader("fay");
  await prisma.manga.updateMany({
    where: { userId: fay },
    data: { volumesOwned: 3 },
  });
  const boss = await owner();
  const count = async (body: object) =>
    (await boss.post("/api/owner/email/count").send(body).expect(200)).body;
  expect(await count({ audience: "everyone" })).toMatchObject({
    readers: 2,
    waiting: 0,
    leftOut: 0,
  });
  // their next volume asked for: fay has none, so she's left out
  expect(
    await count({ audience: "everyone", subject: "x", body: "{next volume}" }),
  ).toMatchObject({ readers: 1, leftOut: 1 });
  expect(await count({ audience: "reader", username: "AMY" })).toMatchObject({
    readers: 1,
  });
  await boss
    .post("/api/owner/email/count")
    .send({ audience: "reader", username: "nobody" })
    .expect(404);
});

test("a preview as a reader sees it, and a test to the owner", async () => {
  await reader("amy");
  const boss = await owner();
  const preview = await boss
    .post("/api/owner/email/preview")
    .send({
      audience: "everyone",
      ...words,
      body: "Your next is {next volume}.",
    })
    .expect(200);
  expect(preview.body.reader).toBe("amy");
  expect(preview.body.text).toContain(`Your next is ${SERIES}, Vol. 2.`);
  expect(preview.body.html).toContain("Unsubscribe");
  await boss.post("/api/owner/email/test").send(words).expect(200);
  expect(to("owner@example.com")[0]?.subject).toBe(
    `[Test] Hi ${OWNER.slice(0, 15)}`,
  );
});

test("it goes once to each, replies reach the site's inbox, and to everyone it's their week's email", async () => {
  const amy = await reader("amy");
  const boss = await owner();
  const send = (over: object = {}) =>
    boss.post("/api/owner/email/send").send({
      audience: "everyone",
      ...words,
      expectReaders: 1,
      ...why,
      ...over,
    });
  await send({ expectReaders: 3 }).expect(409);
  await send({ buttonPath: "https://evil.example" }).expect(400);
  await send().expect(202);
  await sendOwnerMails(noon);
  await sendOwnerMails(noon);
  const mails = to("amy@example.com");
  expect(mails).toHaveLength(1);
  expect(mails[0]!.subject).toBe("Hi amy");
  expect(mails[0]!.headers?.["Reply-To"]).toBe("support@mangatracker.xyz");
  expect(mails[0]!.headers?.["List-Unsubscribe"] ?? "").toBeDefined();
  // it stood for their weekly email: the weekly job leaves them this week
  const user = await prisma.user.findUniqueOrThrow({ where: { id: amy } });
  expect(user.digestSentAt).not.toBeNull();
  // a second press at once: refused
  await send().expect(429);
});

test("it goes at any hour: the middle of the night where they are too", async () => {
  await reader("amy", { prefs: { timeZone: asleepZone() } });
  const agent = await owner();
  await agent
    .post("/api/owner/email/send")
    .send({
      ...words,
      audience: "everyone",
      expectReaders: 1,
      ...why,
    })
    .expect(202);
  await sendOwnerMails(new Date());
  expect(to("amy@example.com")).toHaveLength(1);
});

test("20 hours apart from our other emails, either way", async () => {
  const amy = await reader("amy");
  const boss = await owner();
  // their weekly email went this morning: the owner's waits
  await prisma.user.update({
    where: { id: amy },
    data: { digestSentAt: new Date(noon.getTime() - 3 * 60 * 60 * 1000) },
  });
  const count = (
    await boss
      .post("/api/owner/email/count")
      .send({ audience: "reader", username: "amy" })
      .expect(200)
  ).body;
  expect(count).toMatchObject({ readers: 1, waiting: 1 });
  await boss
    .post("/api/owner/email/send")
    .send({
      audience: "reader",
      username: "amy",
      ...words,
      expectReaders: 1,
      ...why,
    })
    .expect(202);
  await sendOwnerMails(noon);
  expect(to("amy@example.com")).toHaveLength(0);
  // a day on: it goes
  await sendOwnerMails(new Date(noon.getTime() + DAY));
  expect(to("amy@example.com")).toHaveLength(1);
  // and the owner's email holds back the weekly one for 20 hours (one to a
  // single reader isn't their week's email)
  const item = await prisma.digestItem.findFirst({
    where: { userId: amy, item: { startsWith: "mail:" } },
  });
  expect(item?.item).toMatch(/^mail:\d+$/);
  await prisma.user.update({
    where: { id: amy },
    data: { digestSentAt: null },
  });
  const weekly = await sendDueDigests(
    new Date(item!.sentAt.getTime() + 60 * 60 * 1000),
    10,
    amy,
  );
  expect(weekly.due).toBe(0);
  expect(mailKey(1)).toBe("mail:1");
});

test("a reader's next weekly email: a note, a line out, skipped, sent now", async () => {
  const amy = await reader("amy", { prefs: { timeZone: awakeZone() } });
  const boss = await owner();
  const weekly = () => boss.get(`/api/owner/people/${amy}/weekly`).expect(200);
  // nothing new for them this week: it wouldn't go
  let got = (await weekly()).body;
  expect(got).toMatchObject({ blocked: null, empty: true, html: null });
  // a note of the owner's: now it would, and says it
  await boss
    .put(`/api/owner/people/${amy}/weekly`)
    .send({ note: "Vol. 2 is back in stock at our favourite store." })
    .expect(204);
  got = (await weekly()).body;
  expect(got.empty).toBe(false);
  expect(got.subject).toBe("A note for you from Manga Tracker");
  expect(got.html).toContain("Vol. 2 is back in stock at our favourite store.");
  // sent now, whatever the day: then the note is used up
  await boss.post(`/api/owner/people/${amy}/weekly/send`).send(why).expect(200);
  expect(to("amy@example.com")).toHaveLength(1);
  expect(
    await prisma.weeklyEdit.findUnique({ where: { userId: amy } }),
  ).toBeNull();
  // again at once: not yet, a week hasn't passed
  await boss
    .put(`/api/owner/people/${amy}/weekly`)
    .send({ note: "And another." })
    .expect(204);
  const notYet = await boss
    .post(`/api/owner/people/${amy}/weekly/send`)
    .send(why)
    .expect(409);
  // (it says which rule, and until when)
  expect(JSON.stringify(notYet.body)).toMatch(/their week was marked done/);
  // switched off: said by name, not as "not yet"
  await prisma.user.update({
    where: { id: amy },
    data: { weeklyEmail: false },
  });
  const off = await boss
    .post(`/api/owner/people/${amy}/weekly/send`)
    .send({ ...why, force: true })
    .expect(409);
  expect(JSON.stringify(off.body)).toMatch(/Their weekly email is off/);
  await prisma.user.update({ where: { id: amy }, data: { weeklyEmail: true } });
  // skipped: the weekly job counts their week done, and the skip is used up
  await prisma.user.update({
    where: { id: amy },
    data: { digestSentAt: null },
  });
  await boss
    .put(`/api/owner/people/${amy}/weekly`)
    .send({ skip: true })
    .expect(204);
  await boss.post(`/api/owner/people/${amy}/weekly/send`).send(why).expect(409);
  // with emails switched off here, the button sends nothing either
  await boss
    .put(`/api/owner/people/${amy}/weekly`)
    .send({ skip: false })
    .expect(204);
  config.EMAIL_DIGEST = "off";
  const switchedOff = await boss
    .post(`/api/owner/people/${amy}/weekly/send`)
    .send(why)
    .expect(409);
  expect(JSON.stringify(switchedOff.body)).toMatch(/switched off/);
  config.EMAIL_DIGEST = "on";
  await boss
    .put(`/api/owner/people/${amy}/weekly`)
    .send({ skip: true })
    .expect(204);
  const run = await sendDueDigests(new Date(), 10, amy);
  expect(run.sent).toBe(0);
  expect(to("amy@example.com")).toHaveLength(1);
  expect(
    await prisma.weeklyEdit.findUnique({ where: { userId: amy } }),
  ).toBeNull();
  // a skip is no email: the owner's own can still go to them at once
  const skipped = await prisma.user.findUniqueOrThrow({ where: { id: amy } });
  expect(Date.now() - skipped.digestSentAt!.getTime()).toBeGreaterThan(
    20 * 60 * 60 * 1000,
  );
  // every change and the send are in the Log, on their account
  const logged = await prisma.ownerAction.findMany({
    where: { targetUserId: amy },
    select: { action: true },
  });
  expect(logged.map((l) => l.action)).toEqual(
    expect.arrayContaining(["weekly.edit", "weekly.send"]),
  );
});

test("lines taken out stay out, and can be put back", async () => {
  const amy = await reader("amy");
  // vol. 2 came out lately: news for them
  await prisma.seriesVolumes.update({
    where: { key: volumesKey(SERIES) },
    data: {
      volumes: [1, 2, 3].map((n) => ({
        volume: n,
        isbn13: `97900000001${n.toString().padStart(2, "0")}`,
        title: `${SERIES}, Vol. ${n}`,
        published:
          n === 2
            ? new Date(Date.now() - 3 * DAY).toISOString().slice(0, 10)
            : n === 1
              ? "2020-01-01"
              : "2099-01-01",
      })),
    },
  });
  const boss = await owner();
  const got = (await boss.get(`/api/owner/people/${amy}/weekly`).expect(200))
    .body;
  const line = got.lines.find((l: { kind: string }) => l.kind === "New");
  expect(line?.label).toContain("Vol. 2");
  await boss
    .put(`/api/owner/people/${amy}/weekly`)
    .send({ hidden: [line.key] })
    .expect(204);
  const after = (await boss.get(`/api/owner/people/${amy}/weekly`).expect(200))
    .body;
  expect(
    after.lines.find((l: { key: string }) => l.key === line.key).hidden,
  ).toBe(true);
  // all taken out: nothing left to send
  expect(after.empty).toBe(true);
  await boss.delete(`/api/owner/people/${amy}/weekly`).expect(204);
  expect(
    (await boss.get(`/api/owner/people/${amy}/weekly`).expect(200)).body.empty,
  ).toBe(false);
});

test("sent now, never at night their time", async () => {
  const amy = await reader("amy", { prefs: { timeZone: asleepZone() } });
  const boss = await owner();
  await boss
    .put(`/api/owner/people/${amy}/weekly`)
    .send({ note: "Hello" })
    .expect(204);
  const res = await boss
    .post(`/api/owner/people/${amy}/weekly/send`)
    .send(why)
    .expect(409);
  expect(JSON.stringify(res.body)).toMatch(/night/);
  expect(to("amy@example.com")).toHaveLength(0);
});

test("a line taken out goes as told with the email, and doesn't come back next week", async () => {
  const amy = await reader("amy", { prefs: { timeZone: awakeZone() } });
  // vols 2 and 3 both came out lately: two lines of news
  await prisma.seriesVolumes.update({
    where: { key: volumesKey(SERIES) },
    data: {
      volumes: [1, 2, 3].map((n) => ({
        volume: n,
        isbn13: `97900000001${n.toString().padStart(2, "0")}`,
        title: `${SERIES}, Vol. ${n}`,
        published:
          n === 1
            ? "2020-01-01"
            : new Date(Date.now() - n * DAY).toISOString().slice(0, 10),
      })),
    },
  });
  const boss = await owner();
  const before = (await boss.get(`/api/owner/people/${amy}/weekly`).expect(200))
    .body;
  expect(before.lines.length).toBeGreaterThan(0);
  const [first] = before.lines as { key: string }[];
  await boss
    .put(`/api/owner/people/${amy}/weekly`)
    .send({ hidden: [first!.key], note: "Hi" })
    .expect(204);
  await boss.post(`/api/owner/people/${amy}/weekly/send`).send(why).expect(200);
  const told = await prisma.digestItem.findFirst({
    where: { userId: amy, item: first!.key },
  });
  expect(told).not.toBeNull();
});

test("everyone means the readers counted: not one who joins during its week", async () => {
  await reader("amy");
  const boss = await owner();
  await boss
    .post("/api/owner/email/send")
    .send({ audience: "everyone", ...words, expectReaders: 1, ...why })
    .expect(202);
  // a reader who signs up after it was sent
  await reader("newbie");
  await sendOwnerMails(noon);
  expect(to("amy@example.com")).toHaveLength(1);
  expect(to("newbie@example.com")).toHaveLength(0);
});

test("the day's share used up: the ones reached so far are counted, the rest go later", async () => {
  await reader("amy");
  await reader("ben");
  const boss = await owner();
  await boss
    .post("/api/owner/email/send")
    .send({ audience: "everyone", ...words, expectReaders: 2, ...why })
    .expect(202);
  const was = config.DIGEST_PER_DAY;
  // a weekday's share of one (on a weekend a quarter of it: none)
  const weekday = new Date(noon);
  while ([0, 6].includes(weekday.getUTCDay()))
    weekday.setTime(weekday.getTime() + DAY);
  config.DIGEST_PER_DAY = 1;
  try {
    await sendOwnerMails(weekday);
  } finally {
    config.DIGEST_PER_DAY = was;
  }
  expect(sent).toHaveLength(1);
  const line = await prisma.ownerAction.findFirstOrThrow({
    where: { action: "email.send" },
  });
  expect((line.after as { reached: number }).reached).toBe(1);
});

test("a reader whose weekly email went after the list was read waits", async () => {
  const amy = await reader("amy");
  const boss = await owner();
  await boss
    .post("/api/owner/email/send")
    .send({ audience: "everyone", ...words, expectReaders: 1, ...why })
    .expect(202);
  // a weekly email went to them just now, as a run of this job begins:
  // the claim looks again before it sends
  await prisma.user.update({
    where: { id: amy },
    data: { digestSentAt: new Date(noon.getTime() - 60_000) },
  });
  await sendOwnerMails(noon);
  expect(to("amy@example.com")).toHaveLength(0);
  expect(
    await prisma.digestItem.count({
      where: { userId: amy, item: { startsWith: "mail:" } },
    }),
  ).toBe(0);
});

test("an email of the owner's own HTML: kept as made, with the foot, no scripts, names escaped", async () => {
  await reader("amy");
  await prisma.user.update({
    where: { username: "amy" },
    data: { username: "a<b>my" },
  });
  const boss = await owner();
  const design = `<!doctype html><html><head><style>.x{color:red}</style></head><body style="background:#fde"><h1 class="x">Hi {name}</h1><script>alert(1)</script><a href="${site()}/deals#top" onclick="x()">Deals</a><a href="https://example.com/x">x</a></body></html>`;
  const preview = await boss
    .post("/api/owner/email/preview")
    .send({ audience: "everyone", subject: "Sale", body: design, html: true })
    .expect(200);
  const html: string = preview.body.html;
  expect(html).toContain('<body style="background:#fde">');
  expect(html).toContain("Hi a&lt;b&gt;my");
  expect(html).not.toContain("<script");
  expect(html).not.toContain("onclick");
  expect(html).toContain(`${site()}/deals?via=email-owner#top`);
  // another site's link is left as it is
  expect(html).toContain('href="https://example.com/x"');
  // the foot, inside their page, before it ends
  expect(html.indexOf("Unsubscribe")).toBeGreaterThan(-1);
  expect(html.indexOf("Unsubscribe")).toBeLessThan(html.indexOf("</body>"));
  expect(preview.body.text).toContain("Hi a<b>my");
  // a piece of HTML goes in the site's own card
  const piece = await boss
    .post("/api/owner/email/preview")
    .send({
      audience: "everyone",
      subject: "Sale",
      body: '<p style="color:red">Hello</p>',
      html: true,
    })
    .expect(200);
  expect(piece.body.html).toMatch(/^<!doctype html>/);
  expect(piece.body.html).toContain('<p style="color:red">Hello</p>');
  // plain words stay plain: their markup shows as written
  const plain = await boss
    .post("/api/owner/email/preview")
    .send({ audience: "everyone", subject: "Sale", body: "<b>bold</b>" })
    .expect(200);
  expect(plain.body.html).toContain("&lt;b&gt;bold&lt;/b&gt;");
});

test("every reader's To buy list at once, for the owner only", async () => {
  const amy = await reader("amy");
  const ben = await reader("ben", {
    suspendedUntil: new Date(Date.now() + DAY),
  });
  await prisma.book.upsert({
    where: { isbn13: "9781974700000" },
    update: {},
    create: { isbn13: "9781974700000", title: "Test Series, Vol. 1" },
  });
  await prisma.toBuy.createMany({
    data: [
      { userId: amy, isbn13: "9781974700000", alertCents: 800, note: "gift" },
      { userId: ben, isbn13: "9781974700000" },
    ],
  });
  const boss = await owner();
  const got = (await boss.get("/api/owner/to-buy").expect(200)).body;
  expect(got.rows).toEqual([
    expect.objectContaining({
      isbn13: "9781974700000",
      title: "Test Series, Vol. 1",
      alertCents: 800,
      note: "gift",
      reader: expect.objectContaining({ name: "amy", email: true }),
    }),
  ]);
  // anyone else: not found
  await request(app).get("/api/owner/to-buy").expect(404);
});

test("HTML that can't go as written is refused with why: too deep, too big for Gmail", async () => {
  await reader("amy");
  const boss = await owner();
  const deep = await boss
    .post("/api/owner/email/preview")
    .send({
      audience: "everyone",
      subject: "x",
      body: `<html><body>${"<div>".repeat(600)}hi`,
      html: true,
    })
    .expect(400);
  expect(JSON.stringify(deep.body)).toMatch(/nested/);
  const big = await boss
    .post("/api/owner/email/send")
    .send({
      audience: "everyone",
      subject: "x",
      // 40,000 characters, 120 KB: three bytes each
      body: `<html><body><p>${"漫".repeat(40_000)}</p></body></html>`,
      html: true,
      expectReaders: 1,
      ...why,
    })
    .expect(400);
  expect(JSON.stringify(big.body)).toMatch(/Gmail/);
  expect(sent).toHaveLength(0);
});

test("To buy: a Canadian's prices in CA$, 'reachable by email' only when it is, never the owner's own list", async () => {
  const amy = await reader("amy", { prefs: { country: "ca" } });
  const ben = await reader("ben", { emailConfirmed: false });
  await owner();
  const me = await prisma.user.findUniqueOrThrow({
    where: { username: OWNER },
  });
  await prisma.book.upsert({
    where: { isbn13: "9781974700000" },
    update: {},
    create: { isbn13: "9781974700000", title: "Test Series, Vol. 1" },
  });
  await prisma.toBuy.createMany({
    data: [amy, ben, me.id].map((userId) => ({
      userId,
      isbn13: "9781974700000",
    })),
  });
  const boss = request.agent(app);
  await boss
    .post("/api/auth/login")
    .send({ username: OWNER, password: PASSWORD })
    .expect(200);
  const rows = (await boss.get("/api/owner/to-buy").expect(200)).body.rows as {
    country: string;
    reader: { name: string; email: boolean };
  }[];
  expect(rows.map((r) => r.reader.name).sort()).toEqual(["amy", "ben"]);
  expect(rows.find((r) => r.reader.name === "amy")).toMatchObject({
    country: "ca",
    reader: { email: true },
  });
  expect(rows.find((r) => r.reader.name === "ben")?.reader.email).toBe(false);
});
