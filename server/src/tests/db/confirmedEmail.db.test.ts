// An email only counts once confirmed, with a real database: signing in with
// it, an unconfirmed one let go after 48 hours, and mailing its confirm link
// again. No email is really sent: the test keeps what would have gone out.
import request from "supertest";
import { app } from "../../app.js";
import transporter from "../../config/smtp.js";
import { forgetConfirmsSent, inboxOf } from "../../digest/digestSender.js";
import userQueries from "../../models/userQueries.js";
import { closeDb, emptyDb, prisma } from "./testDb.js";

type Mail = { to: string; subject: string; html: string };
const sent: Mail[] = [];
(transporter as { sendMail: unknown }).sendMail = async (mail: Mail) => {
  sent.push(mail);
};

beforeEach(async () => {
  sent.length = 0;
  forgetConfirmsSent();
  await emptyDb();
});
afterAll(closeDb);

const PASSWORD = "a long password";
const EMAIL = "reader@example.com";
const HOUR = 60 * 60_000;

// a signed-in reader, made directly (sign-ups are limited to 5 an hour)
async function reader(name: string, email?: string) {
  const id = (await userQueries.addUser(name, PASSWORD))!;
  if (email) await userQueries.updateAccount(id, { recoveryEmail: email });
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: name, password: PASSWORD });
  return { agent, id };
}
const confirm = (id: number) =>
  prisma.user.update({ where: { id }, data: { emailConfirmed: true } });
// the address was saved this many hours ago
const addedHoursAgo = (id: number, hours: number) =>
  prisma.user.update({
    where: { id },
    data: { emailAddedAt: new Date(Date.now() - hours * HOUR) },
  });
const signIn = (username: string, password = PASSWORD) =>
  request(app).post("/api/auth/login").send({ username, password });

test("signing in with an email works only once it's confirmed", async () => {
  const { id } = await reader("reader", EMAIL);

  const early = await signIn(EMAIL);
  const wrongName = await signIn("nosuchreader");
  expect(early.status).toBe(401);
  // the same answer as any wrong name: it says nothing about the address
  expect(early.body).toEqual(wrongName.body);

  await confirm(id);
  expect((await signIn(EMAIL)).status).toBe(200);
  // in any capitals, and the username still works
  expect((await signIn("Reader@Example.com")).status).toBe(200);
  expect((await signIn("reader")).status).toBe(200);
  // a wrong password with the email: refused as ever
  expect((await signIn(EMAIL, "not the password")).body).toEqual(
    wrongName.body,
  );
});

test("an unconfirmed address stays its account's for 48 hours, then can be taken", async () => {
  const holder = await reader("holder", EMAIL);
  const other = await reader("other");
  const save = () =>
    other.agent.patch("/api/account").send({ recoveryEmail: EMAIL });

  await addedHoursAgo(holder.id, 47);
  const early = await save();
  expect(early.status).toBe(409);
  expect(early.body.error[0].msg).toBe(
    "That email is already on another account.",
  );

  await addedHoursAgo(holder.id, 49);
  sent.length = 0;
  const later = await save();
  expect(later.status).toBe(200);
  expect(later.body).toMatchObject({
    recoveryEmail: EMAIL,
    emailConfirmed: false,
  });
  // the new account is asked to confirm it
  expect(sent.map((m) => m.to)).toEqual([EMAIL]);
  // and the old one no longer has it
  const before = await prisma.user.findUniqueOrThrow({
    where: { id: holder.id },
  });
  expect(before).toMatchObject({
    recoveryEmail: null,
    emailCode: null,
    emailConfirmed: false,
    weeklyEmail: false,
    emailAddedAt: null,
  });
});

test("a confirmed address is never taken, however old", async () => {
  const holder = await reader("holder", EMAIL);
  await confirm(holder.id);
  await addedHoursAgo(holder.id, 24 * 365);
  const other = await reader("other");
  const res = await other.agent
    .patch("/api/account")
    .send({ recoveryEmail: EMAIL });
  expect(res.status).toBe(409);
});

test("a save or sign-up that's refused never takes an address from anyone", async () => {
  const holder = await reader("holder", EMAIL);
  await addedHoursAgo(holder.id, 49);
  // a change of address without the password: refused, and the holder
  // keeps theirs
  const other = await reader("other", "other@example.com");
  await confirm(other.id);
  const refused = await other.agent
    .patch("/api/account")
    .send({ recoveryEmail: EMAIL });
  expect(refused.status).toBe(403);
  // a sign-up with a taken username: refused the same way
  const signUp = await request(app)
    .post("/api/auth/signup")
    .send({ username: "holder", password: PASSWORD, email: EMAIL });
  expect(signUp.status).toBe(409);
  const kept = await prisma.user.findUniqueOrThrow({
    where: { id: holder.id },
  });
  expect(kept.recoveryEmail).toBe(EMAIL);
});

test("signing up takes an address left unconfirmed past 48 hours, not before", async () => {
  const holder = await reader("holder", EMAIL);
  const signUp = (username: string) =>
    request(app)
      .post("/api/auth/signup")
      .send({ username, password: PASSWORD, email: EMAIL });

  expect((await signUp("firstnew")).status).toBe(409);
  await addedHoursAgo(holder.id, 49);
  expect((await signUp("secondnew")).status).toBe(201);
  const taker = await prisma.user.findUniqueOrThrow({
    where: { username: "secondnew" },
  });
  expect(taker.recoveryEmail).toBe(EMAIL);
  expect(taker.emailAddedAt).not.toBeNull();
});

test("the confirm link can be mailed again, without holding the address longer", async () => {
  const none = await reader("noemail");
  const noAddress = await none.agent.post("/api/account/email/resend");
  expect(noAddress.status).toBe(400);
  expect(noAddress.body.error[0].msg).toBe("Save an email first.");

  const { agent, id } = await reader("reader", EMAIL);
  await addedHoursAgo(id, 40);
  sent.length = 0;
  const res = await agent.post("/api/account/email/resend");
  expect(res.status).toBe(204);
  expect(sent.map((m) => m.to)).toEqual([EMAIL]);
  const user = await prisma.user.findUniqueOrThrow({ where: { id } });
  // still from when it was saved: sending again never restarts the 48 hours
  expect(Date.now() - user.emailAddedAt!.getTime()).toBeGreaterThan(39 * HOUR);

  // the link in it confirms the address
  const code = sent[0]!.html.match(/\/email\/confirm\/([\w-]+)["?]/)?.[1];
  expect((await request(app).post(`/api/email/confirm/${code}`)).status).toBe(
    200,
  );
  const done = await agent.post("/api/account/email/resend");
  expect(done.status).toBe(400);
  expect(done.body.error[0].msg).toBe("Your email is confirmed already.");
});

test("a confirm link that couldn't be mailed again is said so", async () => {
  const { agent } = await reader("reader", EMAIL);
  const send = (transporter as { sendMail: unknown }).sendMail;
  (transporter as { sendMail: unknown }).sendMail = async () => {
    throw new Error("mail service down");
  };
  try {
    const res = await agent.post("/api/account/email/resend");
    expect(res.status).toBe(502);
    expect(res.body.error[0].msg).toBe(
      "The email didn't send. Try again in a bit.",
    );
  } finally {
    (transporter as { sendMail: unknown }).sendMail = send;
  }
});

test("an account sends one inbox a few confirm links a day; nobody else's tries use up a reader's own", async () => {
  const first = await reader("first", EMAIL);
  sent.length = 0;
  for (let i = 0; i < 3; i++)
    expect((await first.agent.post("/api/account/email/resend")).status).toBe(
      204,
    );
  // a fourth, the weekly email's switch, or the same inbox written another
  // way: refused before anything is saved, saying when to try again
  const fourth = await first.agent.post("/api/account/email/resend");
  expect(fourth.status).toBe(429);
  expect(fourth.body.error[0].msg).toMatch(/tomorrow/);
  const weekly = await first.agent
    .post("/api/account/weekly-email")
    .send({ on: true });
  expect(weekly.status).toBe(429);
  const respelled = await first.agent.patch("/api/account").send({
    recoveryEmail: "Reader+again@example.com",
    currentPassword: PASSWORD,
  });
  expect(respelled.status).toBe(429);
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id: first.id } }))
      .recoveryEmail,
  ).toBe(EMAIL);
  expect(sent).toHaveLength(3);
  // saving the same address again mails nothing, so it isn't refused
  const same = await first.agent
    .patch("/api/account")
    .send({ recoveryEmail: EMAIL, currentPassword: PASSWORD });
  expect(same.status).toBe(200);

  // the inbox's owner on their own account still gets theirs
  await prisma.user.update({
    where: { id: first.id },
    data: { recoveryEmail: null },
  });
  const owner = await reader("owner");
  const saved = await owner.agent
    .patch("/api/account")
    .send({ recoveryEmail: EMAIL });
  expect(saved.status).toBe(200);
  expect(saved.body.confirmNotSent).toBeUndefined();
  expect(sent).toHaveLength(4);
});

test("one inbox however it's written counts as one for the daily few", () => {
  expect(inboxOf(" Reader+news@Gmail.com ")).toBe("reader@gmail.com");
  expect(inboxOf("r.e.ader@googlemail.com")).toBe("reader@gmail.com");
  // dots matter outside Gmail; a +tag is dropped everywhere
  expect(inboxOf("r.eader+x@example.com")).toBe("r.eader@example.com");
});
