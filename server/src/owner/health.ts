// What the owner area's Health page shows: how long this server has been
// up, its server errors of the last day, the crawlers that asked it for
// things, the outside lookups used, and the background jobs. Errors and
// crawlers are counted in memory by this copy of the server, since it
// started (a restart begins again): enough to see trouble, never a record
// of anyone. Nothing about a reader is kept: a crawler by its name only,
// an error by the page's path (codes masked) and a message with anything
// personal taken out
import { prisma } from "../config/prisma.js";
import { jobs } from "../collector/fillShared.js";
import { unreadNow } from "../prices/bookTitles.js";

const startedAt = new Date();
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

// ---------- server errors ----------

type ErrorLine = { at: Date; where: string; message: string };
const errors: ErrorLine[] = [];
const MOST_ERRORS = 50;

// What an error says, safe to show: a database error by its kind and code
// only (its message can quote the values it was given: an email, a
// password's hash); anything else with addresses and long tokens masked
export function safeMessage(err: unknown) {
  const e = err as { name?: string; code?: string } | null;
  if (typeof e?.name === "string" && e.name.startsWith("PrismaClient"))
    return `${e.name}${e.code ? ` ${e.code}` : ""}`;
  return (err instanceof Error ? err.message : String(err ?? "unknown"))
    .replace(/\s+/g, " ")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/[A-Za-z0-9_\-+/=$.]{24,}/g, "[token]")
    .slice(0, 300);
}
// a path with its codes masked (a shared shelf's link)
export const safePath = (path: string) =>
  path
    .replace(
      /\/(share|u|cover\/shelf|verifytoken|resetPassword|confirm|unsubscribe)\/[^/]+/gi,
      "/$1/[code]",
    )
    .slice(0, 200);

// a 500 the API answered (middlewares/errorHandler.ts)
export function noteServerError(method: string, path: string, err: unknown) {
  errors.push({
    at: new Date(),
    where: `${method} ${safePath(path)}`,
    message: safeMessage(err),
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
  "Amazonbot",
  "Bytespider",
  "meta-externalagent",
  "facebookexternalhit",
  "Twitterbot",
  "Discordbot",
  "Slackbot",
  "WhatsApp",
  "Telegram",
  "Pinterest",
  "AhrefsBot",
  "SemrushBot",
  "KeenableBot",
  "PetalBot",
  "MJ12bot",
  "DotBot",
  "mangatracker-preview",
];
// a crawler's name from its user agent: a known one, else "Other" (a name
// read from what anyone sends could be made up anew each time, without end)
export function crawlerName(userAgent = "") {
  const lower = userAgent.toLowerCase();
  return KNOWN.find((name) => lower.includes(name.toLowerCase())) ?? "Other";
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
  // this month's counts of the outside services we ask, as kept for their
  // limits (models/apiAllowance.ts): one per service, or per day where the
  // limit is a day's ("ann:2026-12-15"). A visitor's own paid-search count
  // ("pd:...") isn't a service's
  const lookups = await prisma.apiUsage.findMany({
    where: { month, NOT: { provider: { startsWith: "pd:" } } },
    orderBy: { calls: "desc" },
    take: 200,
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
    // series whose page came out empty though a catalog had their books
    unread: unreadNow().map((u) => ({ ...u, at: u.at.toISOString() })),
    lookups: lookups.map((l) => ({ name: l.provider, calls: l.calls })),
    jobs: [...jobs.values()]
      .map((job) => ({
        name: job.name,
        running: job.running,
        paused: job.paused,
        lastEnd: job.lastEnd?.toISOString() ?? null,
        lastError: job.lastError && safeMessage(new Error(job.lastError)),
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}
