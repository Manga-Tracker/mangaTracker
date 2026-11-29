// The phone apps' stand-in for Turnstile. The website proves a person is
// there before a live price check (prices/human.ts); the apps can't run
// that, so instead they prove they're the real app on a real phone (Google
// Play Integrity on Android, Apple App Attest on iPhone: playIntegrity.ts,
// appAttest.ts) and earn a pass, good for an hour, that counts as a "yes".
//
// Challenges and passes are signed with APP_PASS_SECRET, so any server can
// check one without asking a database: "<random>.<expires>.<signature>".
// Without the secret there are no passes, and the apps get stored prices,
// as before
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import config from "../config/config.js";

// a challenge is answered within this; a pass lasts this
export const CHALLENGE_FOR_MS = 5 * 60 * 1000;
export const PASS_FOR_MS = 60 * 60 * 1000;

const sign = (secret: string, text: string) =>
  createHmac("sha256", secret).update(text).digest("base64url");

const same = (a: string, b: string) => {
  const one = Buffer.from(a);
  const other = Buffer.from(b);
  return one.length === other.length && timingSafeEqual(one, other);
};

// "<body>.<expires>.<signature>", or null without a secret
function stamp(kind: string, body: string, forMs: number, now: number) {
  const secret = config.APP_PASS_SECRET;
  if (!secret) return null;
  const expires = String(now + forMs);
  return `${body}.${expires}.${sign(secret, `${kind}:${body}.${expires}`)}`;
}

// the body of a good, unexpired one; null otherwise
function check(kind: string, value: unknown, now: number) {
  const secret = config.APP_PASS_SECRET;
  if (!secret || typeof value !== "string" || value.length > 300) return null;
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [body, expires, signature] = parts as [string, string, string];
  if (!same(signature, sign(secret, `${kind}:${body}.${expires}`))) return null;
  if (!(Number(expires) > now)) return null;
  return body;
}

export const newChallenge = (now = Date.now()) =>
  stamp(
    "challenge",
    randomBytes(18).toString("base64url"),
    CHALLENGE_FOR_MS,
    now,
  );
export const challengeOk = (value: unknown, now = Date.now()) =>
  check("challenge", value, now) !== null;

// a pass for a platform that proved itself ("android", "ios", or "dev" on a
// local run)
export const newPass = (platform: string, now = Date.now()) =>
  stamp("pass", platform, PASS_FOR_MS, now);
export const passOk = (value: unknown, now = Date.now()) =>
  check("pass", value, now) !== null;

// the pass a request carries (the X-App-Pass header): a live price check
// counts it as a person, as a passed Turnstile (pricesController.ts)
export const carriesAppPass = (req: {
  get(name: string): string | undefined;
}) => passOk(req.get("x-app-pass"));
