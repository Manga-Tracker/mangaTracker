// Sign in with Apple, given back when an account is deleted: Apple asks
// apps that offer it to revoke the account's tokens then (App Review
// 5.1.1(v)). At sign-in the app hands over Apple's one-time authorization
// code; it's exchanged here for a refresh token, kept with the account, and
// sent back to Apple to revoke it on deletion.
//
// Both need a "client secret": a short token signed with a Sign in with
// Apple key (config APPLE_SIGNIN_KEY_ID, APPLE_SIGNIN_KEY). Without the
// key, nothing is exchanged or revoked, and sign-in works as before.
// Nothing here throws: a failure is logged (never the tokens) and the
// account carries on
import { importPKCS8, SignJWT } from "jose";
import config from "../config/config.js";

const APPLE = "https://appleid.apple.com";

export const canRevoke = () =>
  Boolean(config.APPLE_SIGNIN_KEY_ID && config.APPLE_SIGNIN_KEY);

// The .p8 key's text as a PEM, however it was pasted into Railway: its line
// breaks written as \n, wrapped in quotes, or only the lines between
// "-----BEGIN PRIVATE KEY-----" and "-----END PRIVATE KEY-----" (the
// library refuses a key without them)
export function keyPem(raw: string) {
  const text = raw
    .trim()
    .replace(/^["']|["']$/g, "")
    .replace(/\\n/g, "\n");
  const body = text
    .replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const lines = body.match(/.{1,64}/g) ?? [];
  return [
    "-----BEGIN PRIVATE KEY-----",
    ...lines,
    "-----END PRIVATE KEY-----",
  ].join("\n");
}

// the client secret for this app (its bundle ID), good for five minutes
async function clientSecret(clientId: string) {
  const key = await importPKCS8(keyPem(config.APPLE_SIGNIN_KEY!), "ES256");
  return new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: config.APPLE_SIGNIN_KEY_ID! })
    .setIssuer(config.APPLE_TEAM_ID)
    .setIssuedAt()
    .setExpirationTime("5m")
    .setAudience(APPLE)
    .setSubject(clientId)
    .sign(key);
}

// the authorization code from a sign-in, swapped for Apple's refresh token.
// null when it can't be (no key, a used or old code, Apple not answering)
// (`redirectUri`: the website's sign-in, which must name the address
// Apple sent it back to)
async function refreshTokenOf(
  code: string,
  clientId: string,
  redirectUri?: string,
) {
  if (!canRevoke()) return null;
  try {
    const res = await fetch(`${APPLE}/auth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: await clientSecret(clientId),
        code,
        grant_type: "authorization_code",
        ...(redirectUri ? { redirect_uri: redirectUri } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error(`apple token exchange: ${res.status}`);
      return null;
    }
    const data = (await res.json()) as { refresh_token?: string };
    return data.refresh_token ?? null;
  } catch (e) {
    // (the error's own words name the step: the key, or reaching Apple;
    // never a token)
    console.error(
      "apple token exchange:",
      (e as Error).name,
      (e as Error).message.slice(0, 120),
    );
    return null;
  }
}

// the refresh token handed back to Apple. True when Apple took it
async function revoke(refreshToken: string, clientId: string) {
  if (!canRevoke()) return false;
  try {
    const res = await fetch(`${APPLE}/auth/revoke`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: await clientSecret(clientId),
        token: refreshToken,
        token_type_hint: "refresh_token",
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error(`apple revoke: ${res.status}`);
    return res.ok;
  } catch (e) {
    console.error(
      "apple revoke:",
      (e as Error).name,
      (e as Error).message.slice(0, 120),
    );
    return false;
  }
}

// one object, so the tests can put a stand-in in place of Apple
export const appleRevoke = { refreshTokenOf, revoke };
