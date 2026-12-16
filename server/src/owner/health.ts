// What the owner area's Health page shows: how long this server has been
// up, its server errors of the last day, the crawlers that asked it for
// things, the outside lookups used, and the background jobs. Errors and
// crawlers are counted in memory by this copy of the server, since it
// started (a restart begins again): enough to see trouble, never a record
// of anyone. Nothing about a reader is kept: a crawler by its name only,
// an error by the page's path (no query, no body)
import { prisma } from "../config/prisma.js";
import { jobs } from "../collector/fillShared.js";

const startedAt = new Date();
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

// ---------- server errors ----------

type ErrorLine = { at: Date; where: string; message: string };
const errors: ErrorLine[] = [];
const MOST_ERRORS = 50;

// a 500 the API answered (middlewares/errorHandler.ts)
export function noteServerError(method: string, path: string, err: unknown) {
  const message = (
    err instanceof Error ? err.message : String(err ?? "unknown")
  )
    .replace(/\s+/g, " ")
    .slice(0, 300);
  errors.push({
    at: new Date(),
    where: `${method} ${path}`.slice(0, 200),
    message,
  });
  if (errors.length > MOST_ERRORS) errors.shift();
}

// ---------- crawlers ----------

// counts by crawler and by the hour, for the last day
const crawlerHours = new Map<number, Map<string, number>>();
const KNOWN = [
  "Googlebot",
  "bingbot",
  "Applebot",
  "DuckDuckBot",
  "YandexBot",
  "Baiduspider",
  "GPTBot",
  "ClaudeBot",
  "PerplexityBot",
  "facebookexternalhit",
  "Twitterbot",
  "Discordbot",
  "Slackbot",
  "WhatsApp",
  "Telegram",
  "Pinterest",
  "AhrefsBot",
  "SemrushBot",
  "mangatracker-preview",
];
// a crawler's name from its user agent: a known one, else the first word
// ending in "bot", else "Other"
export function crawlerName(userAgent = "") {
  const known = KNOWN.find((name) =>
    userAgent.toLowerCase().includes(name.toLowerCase()),
  );
  if (known) return known;
  return /([A-Za-z][\w-]{1,30}bot)\b/i.exec(userAgent)?.[1] ?? "Other";
}

export function noteCrawler(userAgent: string | undefined, now = Date.now()) {
  const hour = Math.floor(now / HOUR_MS);
  const counts = crawlerHours.get(hour) ?? new Map<string, number>();
  const name = crawlerName(userAgent);
  counts.set(name, (counts.get(name) ?? 0) + 1);
  crawlerHours.set(hour, counts);
  // only the last day's hours are kept
  for (const h of crawlerHours.keys())
    if (h <= hour - 24) crawlerHours.delete(h);
}

// ---------- the page ----------

export async function healthNow(now = new Date()) {
  const since = now.getTime() - DAY_MS;
  const crawlers = new Map<string, number>();
  for (const [hour, counts] of crawlerHours)
    if (hour * HOUR_MS >= since - HOUR_MS)
      for (const [name, n] of counts)
        crawlers.set(name, (crawlers.get(name) ?? 0) + n);
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const lookups = await prisma.apiUsage.findMany({
    where: { month },
    orderBy: { calls: "desc" },
    take: 60,
  });
  const recent = errors.filter((e) => e.at.getTime() >= since);
  return {
    startedAt: startedAt.toISOString(),
    upMinutes: Math.floor((now.getTime() - startedAt.getTime()) / 60_000),
    errorsToday: recent.length,
    errors: recent
      .slice(-20)
      .reverse()
      .map((e) => ({ ...e, at: e.at.toISOString() })),
    crawlers: [...crawlers]
      .map(([name, requests]) => ({ name, requests }))
      .sort((a, b) => b.requests - a.requests),
    // this month's counts of the outside services we ask, as kept for
    // their limits (models/apiAllowance.ts): one per service, or per day
    // where the limit is a day's ("ann:2026-12-15")
    lookups: lookups
      // a visitor's own paid-search count isn't the service's
      .filter((l) => !l.provider.startsWith("pd:"))
      .map((l) => ({ name: l.provider, calls: l.calls })),
    jobs: [...jobs.values()]
      .map((job) => ({
        name: job.name,
        running: job.running,
        paused: job.paused,
        lastEnd: job.lastEnd?.toISOString() ?? null,
        lastError: job.lastError,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}
