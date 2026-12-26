// The weekly email with a real database: switching it on, confirming the
// address, what's mailed and that nothing is mailed twice, and the
// unsubscribe link. No email is really sent: the test keeps what would have
// gone out.
import { applySetting } from "../../owner/siteSettings.js";
import { createHmac } from "node:crypto";
import config from "../../config/config.js";
import request from "supertest";
import { app } from "../../app.js";
import transporter from "../../config/smtp.js";
import {
  forgetConfirmsSent,
  forgetLooked,
  sendDueDigests,
} from "../../digest/digestSender.js";
import { shelfOf } from "../../digest/digestData.js";
import userQueries from "../../models/userQueries.js";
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

const SERIES = "Weekly Email Test Series";
const DAY = 24 * 60 * 60 * 1000;
// the coming Saturday, at 11am in California: when the weekly email goes
// (digestSender.ts weeklyEmailHour)
const now = (() => {
  const today = new Date(`${new Date().toISOString().slice(0, 10)}T19:00:00Z`);
  const toSaturday = (6 - today.getUTCDay() + 7) % 7;
  return new Date(today.getTime() + toSaturday * 24 * 60 * 60 * 1000);
})();
const day = (offset: number) =>
  new Date(now.getTime() + offset * DAY).toISOString().slice(0, 10);

beforeEach(async () => {
  // mail that sells carries a postal address: set, or nothing goes
  applySetting("MAILING_ADDRESS", "PO Box 1, Testville");
  sent.length = 0;
  forgetLooked();
  forgetConfirmsSent();
  await emptyDb();
  // the series' saved list: three volumes, the third out five days ago
  await prisma.seriesVolumes.upsert({
    where: { key: volumesKey(SERIES) },
    update: {},
    create: {
      key: volumesKey(SERIES),
      volumes: [-400, -200, -5].map((offset, i) => ({
        volume: i + 1,
        isbn13: `979000000000${i}`,
        title: `${SERIES}, Vol. ${i + 1}`,
        published: day(offset),
      })),
    },
  });
});
afterAll(async () => {
  await prisma.seriesVolumes.deleteMany({ where: { key: volumesKey(SERIES) } });
  await closeDb();
});

const EMAIL = "reader@example.com";
// a signed-in reader, who owns the first two volumes of the series
async function signedIn(email: string | null = EMAIL) {
  // made directly: sign-up only lets a handful through an hour
  const id = (await userQueries.addUser("reader", "a long password"))!;
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: "reader", password: "a long password" });
  const user = { id };
  if (email) await userQueries.updateAccount(user.id, { recoveryEmail: email });
  await prisma.manga.create({
    data: { userId: user.id, name: SERIES, volumesOwned: 2 },
  });
  return { agent, id: user.id };
}
const switchOn = (agent: ReturnType<typeof request.agent>, on = true) =>
  agent.post("/api/account/weekly-email").send({ on });
const lastMail = () => {
  const mail = sent.at(-1);
  if (!mail) throw new Error("No email was sent");
  return mail;
};
// the code in the last email's link of this kind
const codeIn = (kind: "confirm" | "unsubscribe") =>
  lastMail().html.match(new RegExp(`/email/${kind}/([\\w-]+)["?]`))?.[1] ?? "";

test("it needs an email saved first", async () => {
  const { agent } = await signedIn(null);
  const res = await switchOn(agent);
  expect(res.status).toBe(400);
  expect(sent).toEqual([]);
});

test("switching it on mails a confirm link, and nothing weekly until it's pressed", async () => {
  const { agent } = await signedIn();

  const res = await switchOn(agent);
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ weeklyEmail: true, emailConfirmed: false });
  expect(sent.map((m) => [m.to, m.subject])).toEqual([
    [EMAIL, "Confirm your email for Manga Tracker"],
  ]);

  // not confirmed: the weekly job passes them by
  expect(await sendDueDigests(now)).toMatchObject({ due: 0, sent: 0 });

  const confirmed = await request(app).post(
    `/api/email/confirm/${codeIn("confirm")}`,
  );
  expect(confirmed.status).toBe(200);
  // what its page says is on
  expect(confirmed.body).toEqual({ weekly: true });
  const account = await agent.get("/api/account");
  expect(account.body).toMatchObject({
    weeklyEmail: true,
    emailConfirmed: true,
  });
});

test("a confirmed reader is mailed their news once, and not again", async () => {
  const { agent, id } = await signedIn();
  await switchOn(agent);
  await request(app).post(`/api/email/confirm/${codeIn("confirm")}`);
  sent.length = 0;

  expect(await sendDueDigests(now)).toMatchObject({ sent: 1, failed: 0 });
  const mail = lastMail();
  expect(mail.to).toBe(EMAIL);
  expect(mail.subject).toBe(`${SERIES} Vol. 3 is out`);
  // straight to the volume's prices, saying it came from the email
  expect(mail.html).toMatch(/\/prices\/97\d{11}\?via=email/);
  expect(mail.text).toContain("OUT NOW");
  // every link is to the site: no store is linked from an email
  expect(mail.html).not.toMatch(/amazon|ebay|booksamillion/i);
  expect(codeIn("unsubscribe")).toMatch(/^[\w-]{20,40}$/);

  const series = await prisma.manga.findFirstOrThrow({ where: { userId: id } });
  // what was mailed (not "chose:weekly", their own switch)
  const told = await prisma.digestItem.findMany({
    where: { userId: id, NOT: { item: { startsWith: "chose:" } } },
  });
  // (and that prices are in it, said the first time)
  expect(told.map((t) => t.item).sort()).toEqual([
    "note:prices",
    `out:${series.id}:3`,
  ]);

  // the same hour, the next day, and a week on: nothing new to say
  expect(await sendDueDigests(now)).toMatchObject({ sent: 0 });
  forgetLooked();
  const nextWeek = new Date(now.getTime() + 8 * DAY);
  expect(await sendDueDigests(nextWeek)).toMatchObject({ sent: 0, quiet: 1 });
  expect(sent).toHaveLength(1);
});

test("a reader with no news gets no email", async () => {
  const { agent, id } = await signedIn();
  // they own all three: nothing is new for them
  await prisma.manga.updateMany({
    where: { userId: id },
    data: { volumesOwned: 3 },
  });
  await switchOn(agent);
  await request(app).post(`/api/email/confirm/${codeIn("confirm")}`);
  sent.length = 0;

  expect(await sendDueDigests(now)).toMatchObject({ sent: 0, quiet: 1 });
  expect(sent).toEqual([]);
});

test("the unsubscribe link works without signing in, and stops the email", async () => {
  const { agent } = await signedIn();
  await switchOn(agent);
  await request(app).post(`/api/email/confirm/${codeIn("confirm")}`);
  await sendDueDigests(now);
  const code = codeIn("unsubscribe");

  // as an inbox's one-click button sends it: a form post, no cookies
  const res = await request(app)
    .post(`/api/email/unsubscribe/${code}`)
    .type("form")
    .send("List-Unsubscribe=One-Click");
  expect(res.status).toBe(204);
  const account = await agent.get("/api/account");
  expect(account.body.weeklyEmail).toBe(false);

  // a code nobody has
  const unknown = await request(app).post(
    "/api/email/unsubscribe/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  );
  expect(unknown.status).toBe(404);
});

test("a new address has to be confirmed again, and the old links stop", async () => {
  const { agent } = await signedIn();
  await switchOn(agent);
  const oldCode = codeIn("confirm");
  await request(app).post(`/api/email/confirm/${oldCode}`);
  sent.length = 0;

  const changed = await agent.patch("/api/account").send({
    recoveryEmail: "new@example.com",
    currentPassword: "a long password",
  });
  expect(changed.body).toMatchObject({
    weeklyEmail: true,
    emailConfirmed: false,
  });
  // the new address is asked, at once
  expect(sent.map((m) => m.to)).toEqual(["new@example.com"]);
  expect(codeIn("confirm")).not.toBe(oldCode);
  const old = await request(app).post(`/api/email/confirm/${oldCode}`);
  expect(old.status).toBe(404);
  expect(await sendDueDigests(now)).toMatchObject({ due: 0 });

  // taking the address away switches the weekly email off
  const removed = await agent
    .patch("/api/account")
    .send({ recoveryEmail: null, currentPassword: "a long password" });
  expect(removed.body).toMatchObject({ weeklyEmail: false });
});

test("at most so many a run, and each reader once a week", async () => {
  // two confirmed readers, both with news
  const ids: number[] = [];
  for (const name of ["first", "second"]) {
    const id = (await userQueries.addUser(name, "a long password"))!;
    await userQueries.updateAccount(id, {
      recoveryEmail: `${name}@example.com`,
    });
    await userQueries.setWeeklyEmail(id, true);
    await prisma.user.update({ where: { id }, data: { emailConfirmed: true } });
    await prisma.manga.create({
      data: { userId: id, name: SERIES, volumesOwned: 2 },
    });
    ids.push(id);
  }
  // one a run: the other waits for the next
  expect(await sendDueDigests(now, 1)).toMatchObject({ due: 2, sent: 1 });
  expect(await sendDueDigests(now, 1)).toMatchObject({ due: 1, sent: 1 });
  expect(sent).toHaveLength(2);
  // three days on: neither is due; eight days on, both are again
  forgetLooked();
  expect(
    await sendDueDigests(new Date(now.getTime() + 3 * DAY), 10),
  ).toMatchObject({ due: 0 });
  forgetLooked();
  const nextWeek = await sendDueDigests(new Date(now.getTime() + 8 * DAY), 10);
  expect(nextWeek.due).toBe(2);
});

test("a confirm link that couldn't be sent is said so, and can be sent again", async () => {
  const { agent } = await signedIn();
  const send = (transporter as { sendMail: unknown }).sendMail;
  (transporter as { sendMail: unknown }).sendMail = async () => {
    throw new Error("mail service down");
  };
  try {
    const res = await switchOn(agent);
    // the setting is saved; the page is told the link didn't go
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      weeklyEmail: true,
      emailConfirmed: false,
      confirmNotSent: true,
    });
    // a new address while it's down: the same
    const changed = await agent.patch("/api/account").send({
      recoveryEmail: "new@example.com",
      currentPassword: "a long password",
    });
    expect(changed.body.confirmNotSent).toBe(true);
  } finally {
    (transporter as { sendMail: unknown }).sendMail = send;
  }
  // working again: sent, and nothing said about it failing
  const again = await switchOn(agent);
  expect(again.body.confirmNotSent).toBeUndefined();
  expect(sent.map((m) => m.to)).toEqual(["new@example.com"]);
});

// On by default for an address, waiting for the press on its link
const SUBJECT = "Confirm your email for Manga Tracker";
const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

test("signing up with an email: the weekly email is on, its link is mailed, and nothing weekly until it's pressed", async () => {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/signup").send({
    username: "newreader",
    password: "a long password",
    email: "newreader@example.com",
  });
  expect(res.status).toBe(201);
  // mailed without holding up the sign-up
  await settle();
  expect(sent.map((m) => [m.to, m.subject])).toEqual([
    ["newreader@example.com", SUBJECT],
  ]);
  const account = await agent.get("/api/account");
  expect(account.body).toMatchObject({
    weeklyEmail: true,
    emailConfirmed: false,
  });
  expect(await sendDueDigests(now)).toMatchObject({ due: 0, sent: 0 });
});

test("signing up without an email: no weekly email and nothing mailed", async () => {
  const agent = request.agent(app);
  await agent
    .post("/api/auth/signup")
    .send({ username: "noemail", password: "a long password" });
  await settle();
  expect(sent).toEqual([]);
  const account = await agent.get("/api/account");
  expect(account.body).toMatchObject({ weeklyEmail: false });
});

test("a first address added in Settings turns it on and mails the link", async () => {
  const { agent } = await signedIn(null);
  const added = await agent
    .patch("/api/account")
    .send({ recoveryEmail: "later@example.com" });
  expect(added.body).toMatchObject({
    weeklyEmail: true,
    emailConfirmed: false,
  });
  expect(sent.map((m) => [m.to, m.subject])).toEqual([
    ["later@example.com", SUBJECT],
  ]);
});

test("switched off, a changed address keeps it off, and is only asked to confirm the address", async () => {
  const { agent } = await signedIn();
  await switchOn(agent, false);
  sent.length = 0;
  const changed = await agent.patch("/api/account").send({
    recoveryEmail: "moved@example.com",
    currentPassword: "a long password",
  });
  expect(changed.body).toMatchObject({
    weeklyEmail: false,
    emailConfirmed: false,
  });
  expect(sent.map((m) => [m.to, m.subject])).toEqual([
    ["moved@example.com", "Confirm your email for Manga Tracker"],
  ]);
  // pressed: the address counts, and the weekly email stays off
  const alone = await request(app).post(
    `/api/email/confirm/${codeIn("confirm")}`,
  );
  expect(alone.body).toEqual({ weekly: false });
  expect((await agent.get("/api/account")).body).toMatchObject({
    weeklyEmail: false,
    emailConfirmed: true,
  });
});

test("only on their Saturday (or Sunday) morning to evening, their time", async () => {
  const { agent } = await signedIn();
  await switchOn(agent);
  await request(app).post(`/api/email/confirm/${codeIn("confirm")}`);
  sent.length = 0;
  const DAY_MS = 24 * 60 * 60 * 1000;
  // Friday: not yet
  const friday = new Date(now.getTime() - DAY_MS);
  expect(await sendDueDigests(friday)).toMatchObject({ sent: 0 });
  // Saturday, 6am in California: still asleep
  const early = new Date(now.getTime() - 5 * 60 * 60 * 1000);
  expect(await sendDueDigests(early)).toMatchObject({ sent: 0 });
  // in Tokyo it's Sunday 4am then: asleep too, by their own clock
  await prisma.user.updateMany({ data: { prefs: { timeZone: "Asia/Tokyo" } } });
  expect(await sendDueDigests(now)).toMatchObject({ sent: 0 });
  await prisma.user.updateMany({ data: { prefs: {} } });
  expect(await sendDueDigests(now)).toMatchObject({ sent: 1 });
});

test("the owner's send it anyway: past the rules about when, never past their yes", async () => {
  const { agent, id } = await signedIn();
  await switchOn(agent);
  await request(app).post(`/api/email/confirm/${codeIn("confirm")}`);
  sent.length = 0;
  // 4am where they are, a weekly email yesterday, a welcome an hour ago
  await prisma.user.update({
    where: { id },
    data: {
      prefs: { timeZone: "Asia/Tokyo" },
      digestSentAt: new Date(now.getTime() - DAY),
    },
  });
  await prisma.digestItem.create({
    data: {
      userId: id,
      item: "life:welcome",
      sentAt: new Date(now.getTime() - 60 * 60 * 1000),
    },
  });
  // sent now, as it was: not yet
  expect(await sendDueDigests(now, 1, id)).toMatchObject({ sent: 0 });
  // forced only counts for one reader: the hourly run is never forced
  expect(await sendDueDigests(now, 1, undefined, true)).toMatchObject({
    sent: 0,
  });
  expect(sent).toHaveLength(0);
  // anyway: it goes
  expect(await sendDueDigests(now, 1, id, true)).toMatchObject({ sent: 1 });
  expect(lastMail().subject).toBe(`${SERIES} Vol. 3 is out`);
  // switched off: not even forced
  await userQueries.setWeeklyEmail(id, false);
  expect(await sendDueDigests(now, 1, id, true)).toMatchObject({
    due: 0,
    sent: 0,
  });
  expect(sent).toHaveLength(1);
});

test("Resend's signed bounce notice stops the weekly email to that address", async () => {
  const { agent, id } = await signedIn();
  await switchOn(agent);
  const secret = `whsec_${Buffer.from("a test signing key").toString("base64")}`;
  const saved = config.RESEND_WEBHOOK_SECRET;
  Object.assign(config, { RESEND_WEBHOOK_SECRET: secret });
  try {
    const body = JSON.stringify({
      type: "email.bounced",
      data: { to: [EMAIL], bounce: { type: "Permanent" } },
    });
    const ts = String(Math.floor(Date.now() / 1000));
    const signature = `v1,${createHmac(
      "sha256",
      Buffer.from(secret.slice(6), "base64"),
    )
      .update(`msg_1.${ts}.${body}`)
      .digest("base64")}`;
    const post = (sig: string) =>
      request(app)
        .post("/api/email/events")
        .set("Content-Type", "application/json")
        .set("svix-id", "msg_1")
        .set("svix-timestamp", ts)
        .set("svix-signature", sig)
        .send(body);
    // unsigned: refused, nothing changes
    expect((await post("v1,bm9wZQ==")).status).toBe(401);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id } })).weeklyEmail,
    ).toBe(true);
    expect((await post(signature)).status).toBe(200);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id } })).weeklyEmail,
    ).toBe(false);
  } finally {
    Object.assign(config, { RESEND_WEBHOOK_SECRET: saved });
  }
});

// confirmed readers with news, as many as named
async function confirmedReaders(names: string[]) {
  const ids: number[] = [];
  for (const name of names) {
    const id = (await userQueries.addUser(name, "a long password"))!;
    await userQueries.updateAccount(id, {
      recoveryEmail: `${name}@example.com`,
    });
    await userQueries.setWeeklyEmail(id, true);
    await prisma.user.update({ where: { id }, data: { emailConfirmed: true } });
    await prisma.manga.create({
      data: { userId: id, name: SERIES, volumesOwned: 2 },
    });
    ids.push(id);
  }
  return ids;
}
const dailyShareUsed = async () =>
  (
    await prisma.apiUsage.findFirst({
      where: { provider: { startsWith: "weekly-email:" } },
    })
  )?.calls ?? 0;

test("never more in a day than Resend's free plan leaves room for", async () => {
  const saved = config.DIGEST_PER_DAY;
  Object.assign(config, { DIGEST_PER_DAY: 2 });
  try {
    await confirmedReaders(["first", "second", "third"]);
    // three due, two places today, each run and later runs alike
    expect(await sendDueDigests(now, 10)).toMatchObject({ due: 3, sent: 2 });
    forgetLooked();
    expect(await sendDueDigests(now, 10)).toMatchObject({ sent: 0 });
    expect(sent).toHaveLength(2);
    expect(await dailyShareUsed()).toBe(2);
    // the next day (Sunday's catch-up) has places of its own
    forgetLooked();
    expect(
      await sendDueDigests(new Date(now.getTime() + DAY), 10),
    ).toMatchObject({ sent: 1 });
  } finally {
    Object.assign(config, { DIGEST_PER_DAY: saved });
  }
});

test("a mail that fails gives its place back, and is tried again", async () => {
  const [id] = await confirmedReaders(["first"]);
  const realSend = (transporter as { sendMail: unknown }).sendMail;
  (transporter as { sendMail: unknown }).sendMail = async () => {
    throw new Error("Resend is down");
  };
  try {
    expect(await sendDueDigests(now, 10)).toMatchObject({ sent: 0, failed: 1 });
  } finally {
    (transporter as { sendMail: unknown }).sendMail = realSend;
  }
  expect(await dailyShareUsed()).toBe(0);
  // their week isn't marked sent: the next look (Sunday) mails it
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id } })).digestSentAt,
  ).toBeNull();
  forgetLooked();
  expect(await sendDueDigests(now, 10)).toMatchObject({ sent: 1 });
});

test("a failed mail undoes only its own mark: never another server's", async () => {
  const [id] = await confirmedReaders(["first"]);
  // while this mail fails, another server sends theirs and marks them
  const theirs = new Date(now.getTime() + 1000);
  const realSend = (transporter as { sendMail: unknown }).sendMail;
  (transporter as { sendMail: unknown }).sendMail = async () => {
    await prisma.user.update({
      where: { id },
      data: { digestSentAt: theirs },
    });
    throw new Error("Resend is down");
  };
  try {
    expect(await sendDueDigests(now, 10)).toMatchObject({ failed: 1 });
  } finally {
    (transporter as { sendMail: unknown }).sendMail = realSend;
  }
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id } })).digestSentAt,
  ).toEqual(theirs);
});

test("a mail that went is never sent again, even if noting it fails", async () => {
  await confirmedReaders(["first"]);
  const realNote = prisma.$transaction;
  (prisma as { $transaction: unknown }).$transaction = async () => {
    throw new Error("the database hiccuped");
  };
  try {
    expect(await sendDueDigests(now, 10)).toMatchObject({ sent: 1, failed: 0 });
  } finally {
    (prisma as { $transaction: unknown }).$transaction = realNote;
  }
  // Sunday's catch-up: their week is already marked, nothing goes twice
  forgetLooked();
  expect(await sendDueDigests(new Date(now.getTime() + DAY), 10)).toMatchObject(
    { due: 0 },
  );
  expect(sent).toHaveLength(1);
});

test("another server marking the same reader first: this one sends nothing", async () => {
  const [id] = await confirmedReaders(["first"]);
  // between this run's read and its mark, another server marks them
  const realMark = prisma.user.updateMany;
  let first = true;
  (prisma.user as { updateMany: unknown }).updateMany = async (
    ...args: Parameters<typeof realMark>
  ) => {
    if (first) {
      first = false;
      await prisma.user.update({
        where: { id },
        data: { digestSentAt: new Date(now.getTime() - 1000) },
      });
    }
    return realMark(...args);
  };
  try {
    expect(await sendDueDigests(now, 10)).toMatchObject({ sent: 0 });
  } finally {
    (prisma.user as { updateMany: unknown }).updateMany = realMark;
  }
  expect(sent).toEqual([]);
  expect(await dailyShareUsed()).toBe(0);
});

test("a shelf's series carry the covers the site would look for", async () => {
  const { id } = await signedIn();
  const cover = (n: number) =>
    `https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/bx${n}.jpg`;
  const asked = (key: "name" | "u", value: string) =>
    `/api/prices/cover/series?${key}=${encodeURIComponent(value)}&w=220`;
  await prisma.manga.create({
    data: { userId: id, name: "Cover Test", image: cover(1) },
  });
  await prisma.manga.create({
    data: { userId: id, name: "Cover Test", lightNovel: true },
  });
  const saved = {
    info: { name: "Cover Test Official", coverUrl: cover(2), altNames: [] },
  };
  await prisma.seriesInfo.upsert({
    where: { slug: "cover-test" },
    update: saved,
    create: { slug: "cover-test", ...saved },
  });
  await prisma.seriesInfo.upsert({
    where: { slug: "cover-test-light-novel" },
    update: saved,
    create: { slug: "cover-test-light-novel", ...saved },
  });
  try {
    const shelf = await shelfOf(id);
    const [manga, novel] = shelf.filter((s) => s.name === "Cover Test");
    expect(manga!.seriesCovers).toEqual([
      asked("name", "Cover Test"),
      asked("name", "Cover Test Official"),
      asked("u", cover(1)),
      asked("u", cover(2)),
    ]);
    // a light novel asks for the novel's cover, never the manga's, even when
    // its saved row still holds the manga's answer
    expect([manga!.novel, novel!.novel]).toEqual([false, true]);
    expect(novel!.seriesCovers).toHaveLength(1);
    expect(novel!.seriesCovers![0]).not.toBe(asked("name", "Cover Test"));
  } finally {
    await prisma.seriesInfo.deleteMany({
      where: { slug: { in: ["cover-test", "cover-test-light-novel"] } },
    });
  }
});

test("prices in it are said once to each reader, the first time", async () => {
  const { agent, id } = await signedIn();
  await switchOn(agent);
  await request(app).post(`/api/email/confirm/${codeIn("confirm")}`);
  sent.length = 0;
  expect((await sendDueDigests(now)).sent).toBe(1);
  expect(sent[0]!.text).toContain("can show good prices");
  expect(
    await prisma.digestItem.count({
      where: { userId: id, item: "note:prices" },
    }),
  ).toBe(1);
  // more news another week: not said again
  await prisma.digestItem.deleteMany({
    where: { userId: id, item: { not: "note:prices" } },
  });
  await prisma.user.update({ where: { id }, data: { digestSentAt: null } });
  forgetLooked();
  sent.length = 0;
  expect((await sendDueDigests(now)).sent).toBe(1);
  expect(sent[0]!.text).not.toContain("can show good prices");
});

test("the address alone confirmed, on the weekly email's own page: that email stays off", async () => {
  const { agent, id } = await signedIn();
  await switchOn(agent);
  const alone = await request(app)
    .post(`/api/email/confirm/${codeIn("confirm")}`)
    .send({ weekly: false });
  expect(alone.body).toEqual({ weekly: false });
  expect(await prisma.user.findUnique({ where: { id } })).toMatchObject({
    emailConfirmed: true,
    weeklyEmail: false,
  });
  // their own choice: never switched on for them later
  expect(
    await prisma.digestItem.count({
      where: { userId: id, item: "chose:weekly" },
    }),
  ).toBe(1);
  expect(await sendDueDigests(now)).toMatchObject({ due: 0, sent: 0 });
});

test("the same link, the other choice: the last one pressed holds", async () => {
  const { agent, id } = await signedIn();
  await switchOn(agent);
  const link = `/api/email/confirm/${codeIn("confirm")}`;
  const press = async (body?: object) =>
    (await request(app).post(link).send(body)).body;
  expect(await press({ weekly: false })).toEqual({ weekly: false });
  // not asked (an older page), or no real answer: left as it is
  expect(await press()).toEqual({ weekly: false });
  expect(await press({ weekly: "true" })).toEqual({ weekly: false });
  expect(await press({ weekly: true })).toEqual({ weekly: true });
  // only opening it changes nothing (a mail scanner does)
  await request(app).get(link);
  expect(await prisma.user.findUnique({ where: { id } })).toMatchObject({
    emailConfirmed: true,
    weeklyEmail: true,
  });
});
