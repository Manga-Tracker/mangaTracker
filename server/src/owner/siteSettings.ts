// The site's switches and limits the owner changes from the owner area's
// Settings, over what Railway's variables say: no deploy needed. Saved in
// site_settings and laid over `config` once at startup (server.ts, before
// any job starts) and again whenever one is changed. Keys, passwords and
// affiliate IDs are never here: they stay in Railway.
//
// `applies`: "now" for one read each time it's used (a limit, a rule);
// "restart" for a job's on/off, which is only looked at when the server
// starts (Settings offers the restart). The site's notice and maintenance
// mode aren't config: they're read here (siteNotice, readOnly)
import { endOfPacificDay } from "./pacificDay.js";
import config from "../config/config.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../config/prisma.js";
import { jobs, pauseAtStart } from "../collector/fillShared.js";

type Kind =
  | { type: "switch" }
  | { type: "choice"; choices: readonly string[] }
  | { type: "number"; min: number; max: number }
  | { type: "text"; max: number };

export type SettingDef = Kind & {
  key: string;
  group: string;
  name: string;
  help: string;
  applies: "now" | "restart";
};

// "on"/"off" switches whose unset value means "on in production"
const onOff = { type: "switch" } as const;
const count = (max: number) => ({ type: "number", min: 0, max }) as const;

export const SETTINGS: SettingDef[] = [
  // ---- what the site does ----
  {
    key: "SITE_NOTICE",
    group: "Notice",
    name: "Notice at the top of every page",
    help: "One line every visitor to the website sees, under the header. Empty: none. (The phone apps show it once they are updated to.)",
    type: "text",
    max: 200,
    applies: "now",
  },
  {
    key: "SITE_NOTICE_TONE",
    group: "Notice",
    name: "How it looks",
    help: "Info is calm; warning stands out.",
    type: "choice",
    choices: ["info", "warning"],
    applies: "now",
  },
  {
    key: "READ_ONLY",
    group: "Notice",
    name: "Read-only mode",
    help: "On: readers can look but not change anything (for maintenance). The owner area still works.",
    ...onOff,
    applies: "now",
  },
  // ---- the phone apps (they read these at start: /api/site/app) ----
  {
    key: "APP_MIN_IOS",
    group: "Phone apps",
    name: "Oldest iPhone app that may be used",
    help: 'A version like "3.0.7": the iPhone app is numbered on its own (as App Store Connect shows it). Older ones are asked to update. Never above the version in the App Store, or every iPhone is locked out. Empty: any.',
    type: "text",
    max: 20,
    applies: "now",
  },
  {
    key: "APP_MIN_ANDROID",
    group: "Phone apps",
    name: "Oldest Android app that may be used",
    help: 'A version like "3.0.10", as Google Play shows it. Older ones are asked to update. Never above the version in Google Play, or every Android phone is locked out. Empty: any.',
    type: "text",
    max: 20,
    applies: "now",
  },
  {
    key: "APP_NOTICE",
    group: "Phone apps",
    name: "Notice in the phone apps",
    help: "One line the apps show along the foot of the screen, until a reader closes it. Empty: the website's notice, if any.",
    type: "text",
    max: 200,
    applies: "now",
  },
  {
    key: "MAILING_ADDRESS",
    group: "Email",
    name: "Mailing address in emails",
    help: "Optional. Without it, emails are shelf news and account basics only, nothing that sells (US and Canadian law ask an address of mail that sells): no prices, no links to prices, no app pitch, and no day-3 nudge to name a price. Set it (a PO box or virtual mailbox is fine) and all of those come on at once; it shows at the foot of every email.",
    type: "text",
    max: 200,
    applies: "now",
  },
  // ---- background jobs ----
  {
    key: "PRICE_FILL",
    group: "Background jobs",
    name: "Background pricing",
    help: "Prices shelf volumes from eBay, Books-A-Million and Better World Books through the day.",
    ...onOff,
    applies: "restart",
  },
  {
    key: "PRICE_SWEEP",
    group: "Background jobs",
    name: "Nightly price sweep",
    help: "Re-prices popular volumes every night.",
    ...onOff,
    applies: "restart",
  },
  {
    key: "BACKGROUND_PACE",
    group: "Background jobs",
    name: "How hard jobs press the stores",
    help: "Slow is about a quarter of the calls; off is none. Visitors' own lookups aren't affected, and slow leaves the deals looked at again and the volumes readers need next whole (Daily limits).",
    type: "choice",
    choices: ["normal", "slow", "off"],
    applies: "now",
  },
  {
    key: "PUSH_ALERTS",
    group: "Background jobs",
    name: "Phone alerts",
    help: "New volumes and price drops sent to readers' phones.",
    ...onOff,
    applies: "restart",
  },
  {
    key: "EMAIL_DIGEST",
    group: "Background jobs",
    name: "Weekly email",
    help: "The weekly email to readers who asked for it.",
    ...onOff,
    applies: "restart",
  },
  {
    key: "CANADA_PRICES",
    group: "Background jobs",
    name: "Canadian prices",
    help: "Prices from Canadian stores for readers who shop in Canada.",
    ...onOff,
    applies: "now",
  },
  // ---- limits ----
  {
    key: "PRICE_FILL_DAILY",
    group: "Daily limits",
    name: "Volumes priced a day (US)",
    help: "About 2 eBay calls each.",
    ...count(5000),
    applies: "now",
  },
  {
    key: "PRICE_FILL_DEALS",
    group: "Daily limits",
    name: "Deals looked at again a day",
    help: "So the Deals page's links stay good. About 2 eBay calls each.",
    ...count(5000),
    applies: "now",
  },
  {
    key: "PRICE_FILL_WANTED",
    group: "Daily limits",
    name: "Volumes readers need next, a day",
    help: "So there are deals for their shelves. About 2 eBay calls each.",
    ...count(5000),
    applies: "now",
  },
  {
    key: "CANADA_FILL_DAILY",
    group: "Daily limits",
    name: "Volumes priced a day (Canada)",
    help: "About 2 eBay calls each.",
    ...count(5000),
    applies: "now",
  },
  {
    key: "EBAY_DAILY_LIMIT",
    group: "Daily limits",
    name: "eBay calls a day",
    help: "eBay's own limit is 5,000.",
    ...count(5000),
    applies: "now",
  },
  {
    key: "CJ_DAILY_LIMIT",
    group: "Daily limits",
    name: "Books-A-Million (CJ) calls a day",
    help: "",
    ...count(25000),
    applies: "now",
  },
  {
    key: "SERPAPI_MONTHLY_LIMIT",
    group: "Daily limits",
    name: "Paid price searches a month (SerpApi)",
    help: "What visitors' fresh prices may spend. Each costs money.",
    type: "number",
    min: 1,
    max: 100000,
    applies: "now",
  },
  {
    key: "DIGEST_PER_DAY",
    group: "Daily limits",
    name: "Weekly emails a day",
    help: "Resend's free plan takes 100 emails a day in all.",
    ...count(10000),
    applies: "now",
  },
  {
    key: "PUSH_PER_RUN",
    group: "Daily limits",
    name: "Phone alerts a run",
    help: "",
    ...count(10000),
    applies: "now",
  },
  // ---- Premium ----
  {
    key: "COLLECTOR_LIMITS_ON",
    group: "Premium",
    name: "Where free accounts are limited",
    help: 'A list of "ios", "android", "web". Empty: nowhere, everyone has everything.',
    type: "text",
    max: 40,
    applies: "now",
  },
  {
    key: "FREE_SHELF_25_FROM",
    group: "Premium",
    name: "New accounts hold 25 series from",
    help: 'A day like "2027-01-15" (Pacific). Accounts made before it keep 100. Empty: everyone has 100.',
    type: "text",
    max: 10,
    applies: "now",
  },
  {
    key: "RATE_ASK_EVERY_DAYS",
    group: "Premium",
    name: "Days between asking a reader to rate a volume",
    help: "",
    ...count(365),
    applies: "now",
  },
];

// jobs the owner paused, kept as a setting of their own
export const PAUSED_JOBS = "PAUSED_JOBS";

const defOf = (key: string) => SETTINGS.find((d) => d.key === key);

// a value as the setting takes it, or why not
export function checkValue(def: SettingDef, raw: unknown): string | Error {
  const value = typeof raw === "string" ? raw.trim() : String(raw ?? "");
  switch (def.type) {
    case "switch":
      return value === "on" || value === "off"
        ? value
        : new Error("On or off.");
    case "choice":
      return def.choices.includes(value)
        ? value
        : new Error(`One of ${def.choices.join(", ")}.`);
    case "number": {
      const n = Number(value);
      return Number.isInteger(n) && n >= def.min && n <= def.max
        ? String(n)
        : new Error(`A whole number from ${def.min} to ${def.max}.`);
    }
    case "text":
      if (value.length > def.max)
        return new Error(`At most ${def.max} characters.`);
      if (
        def.key === "COLLECTOR_LIMITS_ON" &&
        value &&
        !value
          .split(",")
          .every((p) => ["ios", "android", "web"].includes(p.trim()))
      )
        return new Error('A list of "ios", "android", "web".');
      if (def.key === "FREE_SHELF_25_FROM" && value && !endOfPacificDay(value))
        return new Error('A day like "2027-01-15".');
      if (def.key.startsWith("APP_MIN_") && value && !VERSION.test(value))
        return new Error('A version like "3.0.7".');
      return value;
  }
}

// The settings that aren't config: read here only (siteNotice, readOnly)
const NOT_CONFIG = new Set([
  "SITE_NOTICE",
  "SITE_NOTICE_TONE",
  "READ_ONLY",
  "APP_MIN_IOS",
  "APP_MIN_ANDROID",
  "APP_NOTICE",
  "MAILING_ADDRESS",
]);
// whether a setting is laid over config. Decided by the list, never by
// what config holds: an optional variable Railway leaves unset isn't in
// config at all, and a change to it must still reach the jobs that read it
export const inConfig = (key: string) =>
  SETTINGS.some((d) => d.key === key) && !NOT_CONFIG.has(key);

// what the site uses now for each setting: the owner's value, or Railway's
const saved = new Map<string, string>();
const railway = new Map<string, unknown>();

function lay(key: string, value: string | undefined) {
  if (!inConfig(key)) return;
  const cfg = config as unknown as Record<string, unknown>;
  if (!railway.has(key)) railway.set(key, cfg[key]);
  const def = defOf(key);
  if (value === undefined) {
    if (railway.get(key) === undefined) delete cfg[key];
    else cfg[key] = railway.get(key);
  } else cfg[key] = def?.type === "number" ? Number(value) : value;
}

// read at startup, before any job starts. A database that can't be read
// leaves Railway's values: the site still starts
export async function loadSettings() {
  try {
    const rows = await prisma.siteSetting.findMany();
    saved.clear();
    for (const row of rows) saved.set(row.key, row.value);
    for (const def of SETTINGS) lay(def.key, saved.get(def.key));
    pauseAtStart(pausedJobs());
    // the jobs already going follow the list too (a pause made on another
    // copy of the server)
    const paused = new Set(pausedJobs());
    for (const job of jobs.values()) job.paused = paused.has(job.name);
  } catch (e) {
    console.error("Couldn't read the site's settings:", (e as Error).message);
  }
}

// read again each minute: a change made on another copy of the server (two
// run during a deploy) reaches this one within the minute
let reading: NodeJS.Timeout | null = null;
export function startSettingsReload() {
  if (reading) return;
  reading = setInterval(() => void loadSettings(), 60_000);
  reading.unref();
}

export const pausedJobs = () =>
  (saved.get(PAUSED_JOBS) ?? "").split("\n").filter(Boolean);

type Tx = Prisma.TransactionClient;

// Saves one (null: back to Railway's) inside the change's transaction, and
// gives back what to do once it has committed: lay it over config. Never
// before, so a change rolled back never reaches the site
export async function writeSetting(
  tx: Tx,
  key: string,
  value: string | null,
  by: string,
) {
  if (value === null) await tx.siteSetting.deleteMany({ where: { key } });
  else
    await tx.siteSetting.upsert({
      where: { key },
      create: { key, value, updatedBy: by },
      update: { value, updatedBy: by, updatedAt: new Date() },
    });
  return () => applySetting(key, value);
}

export function applySetting(key: string, value: string | null) {
  if (value === null) saved.delete(key);
  else saved.set(key, value);
  lay(key, value ?? undefined);
}

// what's saved for a key now, read in the transaction
export const savedIn = async (tx: Tx, key: string) =>
  (await tx.siteSetting.findUnique({ where: { key } }))?.value ?? null;

// every setting with what's in use, and whether the owner set it
export function settingsNow() {
  const cfg = config as unknown as Record<string, unknown>;
  return SETTINGS.map((def) => {
    const inUse = inConfig(def.key) ? cfg[def.key] : saved.get(def.key);
    return {
      ...def,
      value: inUse === undefined || inUse === null ? "" : String(inUse),
      fromOwner: saved.has(def.key),
      railway: inConfig(def.key)
        ? String(
            railway.has(def.key)
              ? (railway.get(def.key) ?? "")
              : (cfg[def.key] ?? ""),
          )
        : "",
    };
  });
}

export const settingValue = (key: string) => saved.get(key);

const VERSION = /^\d{1,3}(\.\d{1,4}){0,3}$/;

// the address every email shows at its foot, when the owner gave one
export const mailingAddress = () =>
  saved.get("MAILING_ADDRESS")?.trim() || null;

// what the phone apps read at start: the oldest version each may run, and
// a notice of their own (else the website's)

export function appControls() {
  const version = (key: string) => {
    const v = saved.get(key)?.trim();
    return v && VERSION.test(v) ? v : null;
  };
  const own = saved.get("APP_NOTICE")?.trim();
  return {
    minVersion: {
      ios: version("APP_MIN_IOS"),
      android: version("APP_MIN_ANDROID"),
    },
    notice: own ? { text: own, tone: "info" as const } : siteNotice(),
    readOnly: readOnly(),
  };
}

// the line every visitor sees, if any
export function siteNotice() {
  const text = saved.get("SITE_NOTICE")?.trim();
  return text
    ? {
        text,
        tone: saved.get("SITE_NOTICE_TONE") === "warning" ? "warning" : "info",
      }
    : null;
}

export const readOnly = () => saved.get("READ_ONLY") === "on";

// for tests: forget what was read
export function forgetSettings() {
  for (const key of saved.keys()) lay(key, undefined);
  saved.clear();
  pauseAtStart([]);
}
