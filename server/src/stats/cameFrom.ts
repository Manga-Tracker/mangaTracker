// Where a reader first came from, kept once, on their first day, for the
// owner's page about them (owner/people.ts). The site sends what its first
// page saw (client lib/firstVisit.ts): the site that linked to it (its name
// only, never the page), a link's utm_ tags, and the page they landed on.
// The phone app is known by its header. Nothing here is shown to anyone else
import { prisma } from "../config/prisma.js";

export type CameFrom = {
  // "web", the Google Play app ("play"), or the phone app ("ios", "android")
  via: "web" | "play" | "ios" | "android";
  site?: string;
  source?: string;
  medium?: string;
  campaign?: string;
  landing?: string;
};

// only on the first day: an older account's "first visit" is a guess
const FIRST_DAY_MS = 24 * 60 * 60_000;
const OUR_SITES = /(^|\.)mangatracker\.xyz$|^localhost$/;

// a tag as a word or few: letters, numbers, - _ . and spaces, cut short
const tag = (v: unknown, most = 60) => {
  if (typeof v !== "string") return undefined;
  const t = v
    .replace(/[^\w .-]/g, "")
    .trim()
    .slice(0, most);
  return t || undefined;
};

// what the site sent, made safe to keep: the linking site's name, never its
// page; the landing page's path, never its query
export function cleanCameFrom(said: unknown): CameFrom | null {
  if (!said || typeof said !== "object") return null;
  const s = said as Record<string, unknown>;
  let site: string | undefined;
  let via: CameFrom["via"] = "web";
  if (typeof s.referrer === "string" && s.referrer) {
    if (s.referrer.startsWith("android-app://")) via = "play";
    else
      try {
        const host = new URL(s.referrer).hostname.replace(/^www\./, "");
        if (host && !OUR_SITES.test(host)) site = tag(host, 80);
      } catch {
        // not a web address: nothing kept
      }
  }
  let landing: string | undefined;
  if (typeof s.landing === "string" && s.landing.startsWith("/"))
    landing = s.landing.split(/[?#]/)[0]!.slice(0, 120);
  const out: CameFrom = {
    via,
    site,
    source: tag(s.source),
    medium: tag(s.medium),
    campaign: tag(s.campaign),
    landing,
  };
  return Object.fromEntries(
    Object.entries(out).filter(([, v]) => v !== undefined),
  ) as CameFrom;
}

// kept once, and only on their first day; never again after
export async function noteCameFrom(
  userId: number,
  cameFrom: CameFrom,
  now = new Date(),
) {
  try {
    await prisma.user.updateMany({
      where: {
        id: userId,
        cameFromAt: null,
        createdAt: { gte: new Date(now.getTime() - FIRST_DAY_MS) },
      },
      data: { cameFrom, cameFromAt: now },
    });
  } catch (e) {
    console.error(
      "Where a reader came from wasn't kept:",
      e instanceof Error ? e.message : e,
    );
  }
}

// the People table's few words: the app, the linking site, a link's tag, or
// "Direct" (typed in, a bookmark, or a site that hides itself)
export function cameFromShort(c: CameFrom | null): string | null {
  if (!c) return null;
  if (c.via === "ios") return "iPhone app";
  if (c.via === "android") return "Android app";
  if (c.via === "play") return "Google Play app";
  return c.site ?? (c.source ? `tag: ${c.source}` : "Direct");
}

// how the owner reads it: "reddit.com · utm reddit / post · landed on /after-anime/x"
export function cameFromSaid(c: CameFrom | null): string | null {
  if (!c) return null;
  const how =
    c.via === "ios"
      ? "iPhone app"
      : c.via === "android"
        ? "Android app"
        : c.via === "play"
          ? "Google Play app"
          : c.site
            ? c.site
            : "typed in or no referrer";
  const tags = [c.source, c.medium, c.campaign].filter(Boolean).join(" / ");
  return [how, tags && `tagged ${tags}`, c.landing && `landed on ${c.landing}`]
    .filter(Boolean)
    .join(" · ");
}
