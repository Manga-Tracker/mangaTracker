// Resend's notices about sent email: only signed ones are read, and only a
// bounce for good or a spam complaint stops the weekly email
import { createHmac } from "node:crypto";
import { addressesToStop, signedByResend } from "../../digest/emailEvents.js";

const SECRET = `whsec_${Buffer.from("a test signing key").toString("base64")}`;
const sign = (id: string, timestamp: string, body: string, secret = SECRET) =>
  `v1,${createHmac("sha256", Buffer.from(secret.slice(6), "base64"))
    .update(`${id}.${timestamp}.${body}`)
    .digest("base64")}`;

test("a body Resend signed is read; anything else isn't", () => {
  const body = '{"type":"email.bounced"}';
  const now = Date.now();
  const ts = String(Math.floor(now / 1000));
  const headers = {
    id: "msg_1",
    timestamp: ts,
    signature: sign("msg_1", ts, body),
  };
  expect(signedByResend(body, headers, SECRET, now)).toBe(true);
  // one of several signatures may match
  expect(
    signedByResend(
      body,
      { ...headers, signature: `v1,bm90IGl0 ${headers.signature}` },
      SECRET,
      now,
    ),
  ).toBe(true);
  // changed, unsigned, signed with another key, or an old one replayed
  expect(signedByResend(`${body} `, headers, SECRET, now)).toBe(false);
  expect(signedByResend(body, { ...headers, signature: "" }, SECRET, now)).toBe(
    false,
  );
  const other = `whsec_${Buffer.from("someone else").toString("base64")}`;
  expect(
    signedByResend(
      body,
      { ...headers, signature: sign("msg_1", ts, body, other) },
      SECRET,
      now,
    ),
  ).toBe(false);
  expect(signedByResend(body, headers, SECRET, now + 10 * 60_000)).toBe(false);
});

test("a bounce for good or a complaint stops it; a passing bounce doesn't", () => {
  const to = ["Reader@Example.com"];
  expect(addressesToStop({ type: "email.complained", data: { to } })).toEqual([
    "reader@example.com",
  ]);
  expect(
    addressesToStop({
      type: "email.bounced",
      data: { to, bounce: { type: "Permanent" } },
    }),
  ).toEqual(["reader@example.com"]);
  expect(
    addressesToStop({
      type: "email.bounced",
      data: { to, bounce: { type: "Transient" } },
    }),
  ).toEqual([]);
  // Resend couldn't tell: a working address isn't cut off on a guess
  expect(
    addressesToStop({
      type: "email.bounced",
      data: { to, bounce: { type: "Undetermined" } },
    }),
  ).toEqual([]);
  // a bounce that says nothing of its kind: taken as for good
  expect(addressesToStop({ type: "email.bounced", data: { to } })).toEqual([
    "reader@example.com",
  ]);
  // nor one whose kind isn't words: read as no kind, never a crash
  expect(
    addressesToStop({
      type: "email.bounced",
      data: { to, bounce: { type: 5 as unknown as string } },
    }),
  ).toEqual(["reader@example.com"]);
  expect(addressesToStop({ type: "email.delivered", data: { to } })).toEqual(
    [],
  );
});
