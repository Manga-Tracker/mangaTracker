// What Resend tells us about our emails after they leave: an address that
// bounced for good, or a reader who marked one as spam. Either way the
// weekly email to that address stops: inboxes (Gmail, Yahoo) send everyone's
// mail to spam when a sender keeps mailing dead addresses or people who
// complained. Their account and address stay as they are; they can switch
// the weekly email on again in Settings.
//
// Set up in Resend: Webhooks, Add endpoint,
// https://api.mangatracker.xyz/api/email/events, events email.bounced and
// email.complained; its signing secret goes in RESEND_WEBHOOK_SECRET.
// Resend signs each call (Svix's scheme): only a call it signed is read.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import config from "../config/config.js";
import { prisma } from "../config/prisma.js";

// a signed call older (or newer) than this is refused: a replayed one
const SIGNED_WITHIN_S = 5 * 60;

// Whether Resend signed this body. `secret` is "whsec_<base64 key>"; the
// signature header lists "v1,<base64>" entries, any of which may match
export function signedByResend(
  body: string,
  headers: { id?: string; timestamp?: string; signature?: string },
  secret: string,
  now = Date.now(),
) {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) return false;
  const at = Number(timestamp);
  if (!Number.isFinite(at) || Math.abs(now / 1000 - at) > SIGNED_WITHIN_S)
    return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key)
    .update(`${id}.${timestamp}.${body}`)
    .digest();
  return signature.split(" ").some((entry) => {
    const [version, value] = entry.split(",");
    if (version !== "v1" || !value) return false;
    const given = Buffer.from(value, "base64");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

type ResendEvent = {
  type?: string;
  data?: { to?: string[] | string; bounce?: { type?: string } };
};

// The addresses whose weekly email stops for this event: a complaint, or a
// bounce for good ("Permanent": no such address). "Transient" (a full inbox,
// a server down for a while) and "Undetermined" (Resend couldn't tell) leave
// it on: a working address is never cut off on a guess. A bounce with no
// type at all (or one that isn't words) is taken as for good
export function addressesToStop(event: ResendEvent): string[] {
  const type: unknown = event.data?.bounce?.type;
  const bounce = typeof type === "string" ? type.toLowerCase() : undefined;
  const stops =
    event.type === "email.complained" ||
    (event.type === "email.bounced" && (!bounce || bounce === "permanent"));
  if (!stops) return [];
  const to = event.data?.to;
  return (Array.isArray(to) ? to : to ? [to] : [])
    .filter((address) => typeof address === "string")
    .map((address) => address.trim().toLowerCase())
    .filter(Boolean);
}

// POST /api/email/events, with the raw body (app.ts): Resend's call
export async function resendEvents(req: Request, res: Response) {
  const secret = config.RESEND_WEBHOOK_SECRET;
  if (!secret) return void res.sendStatus(404);
  const body = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : "";
  const signed = signedByResend(
    body,
    {
      id: req.header("svix-id"),
      timestamp: req.header("svix-timestamp"),
      signature: req.header("svix-signature"),
    },
    secret,
  );
  if (!signed) return void res.sendStatus(401);
  let event: ResendEvent;
  try {
    event = JSON.parse(body) as ResendEvent;
  } catch {
    return void res.sendStatus(400);
  }
  const addresses = addressesToStop(event);
  if (addresses.length) {
    const stopping = await prisma.user.findMany({
      where: { recoveryEmail: { in: addresses } },
      select: { id: true },
    });
    const { count } = await prisma.user.updateMany({
      where: { recoveryEmail: { in: addresses }, weeklyEmail: true },
      data: { weeklyEmail: false },
    });
    // noted, so it's never switched back on for them (emailConsent.ts)
    if (stopping.length)
      await prisma.digestItem.createMany({
        data: stopping.map((u) => ({
          userId: u.id,
          item: "stopped:weekly",
          sentAt: new Date(),
        })),
        skipDuplicates: true,
      });
    if (count)
      console.log(
        `weekly email stopped for ${count} account(s): ${event.type}`,
      );
  }
  // told: Resend doesn't send it again
  res.sendStatus(200);
}
