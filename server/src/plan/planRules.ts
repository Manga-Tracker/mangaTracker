// The Collector tier: what a free account may do, and what paying adds.
// The rules only, with nothing looked up, so they can be tested alone and
// the app can be told exactly what the server will allow (plan.ts).
//
// Free keeps what makes the app worth recommending: tracking, editions,
// importing, prices, "out now" alerts, sharing, export. Collector is for
// the people who lean on it: a shelf past 25 series (To read not counted), the scanner past 80
// books, price alerts on more than 3 To buy books, alerts for what's coming
// and for preorders, the whole release calendar, and In Japan.
//
// Two promises: nothing already on a shelf is ever locked (a limit only
// stops adding more), and an account made before the tier existed ("early")
// is never limited.

export type Plan = "free" | "collector" | "early";
export type Platform = "ios" | "android" | "web";

export type Counted = "series" | "scans" | "priceAlerts";
export type Limits = Record<Counted, number>;
export const LIMITS: Limits = { series: 25, scans: 80, priceAlerts: 3 };
// a free shelf's room for an account made before the 25 began
export const FIRST_SERIES = 100;

// The limits for one account. `joined` is the day it was made and `from`
// the day the 25 began (config FREE_SHELF_25_FROM), both "2027-01-15" on the
// owner's clock. No day set, or not a day: it hasn't begun, and everyone
// has the first number
export const limitsFor = (joined: string, from: string | undefined): Limits =>
  from && /^\d{4}-\d{2}-\d{2}$/.test(from) && joined >= from
    ? LIMITS
    : { ...LIMITS, series: FIRST_SERIES };

// the plan an account is on today: a paid one that has run out is free
export function planOf(
  account: { plan: string; planUntil: Date | null },
  now = new Date(),
): Plan {
  if (account.plan === "early") return "early";
  if (account.plan === "collector")
    return !account.planUntil || account.planUntil > now ? "collector" : "free";
  return "free";
}

// where the limits are switched on (config COLLECTOR_LIMITS_ON: "ios",
// "ios,android"); nothing listed means nowhere
export const limitedPlatforms = (setting: string | undefined) =>
  new Set(
    (setting ?? "")
      .split(",")
      .map((name) => name.trim().toLowerCase())
      .filter((name): name is Platform =>
        ["ios", "android", "web"].includes(name),
      ),
  );

// whether this account, on this device, is held to the limits
export const isLimited = (plan: Plan, platform: Platform, on: Set<Platform>) =>
  plan === "free" && on.has(platform);

export type Used = Record<Counted, number>;

// What the app is told: the plan, each limit beside what's used of it, and
// the extras. `limits` is null when nothing is limited
export function entitlements(
  plan: Plan,
  limited: boolean,
  used: Used,
  limits: Limits = LIMITS,
) {
  return {
    plan,
    limited,
    limits: limited ? limits : null,
    used,
    // Collector's extras, open to everyone while nothing is limited
    soonAlerts: !limited,
    calendar: !limited,
    japan: !limited,
  };
}
export type Entitlements = ReturnType<typeof entitlements>;

// whether one more of a counted thing is allowed
export const hasRoom = (plan: Entitlements, what: Counted, adding = 1) =>
  !plan.limits || plan.used[what] + adding <= plan.limits[what];

// what's said when there's no room, by what was being added
export const FULL: Record<Counted, (limit: number) => string> = {
  series: (n) => `A free shelf holds ${n} series. Premium has no limit.`,
  scans: (n) =>
    `You've scanned ${n} books, all a free account has. Premium has no limit.`,
  priceAlerts: (n) =>
    `A free account watches ${n} prices. Premium watches them all.`,
};
