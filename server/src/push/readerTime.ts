// A reader's own clock, for when alerts and the weekly email may reach them.
// Their time zone comes from their browser or phone (prefs.timeZone, sent
// by the app on sign-in). Until it's known, a window every North American
// reader is awake in: 9am Pacific to 8pm Eastern.

// awake hours, on their own clock: from 9am, to before 8pm
export const FIRST_HOUR = 9;
export const LAST_HOUR = 20;

const UNKNOWN_START = "America/Los_Angeles";
const UNKNOWN_END = "America/New_York";

// a time zone the server's clock can use: "America/Toronto", not "Mars/Base"
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !value || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

type Clock = { day: string; hour: number; minute: number; weekday: number };

// the day ("2026-12-05"), hour (0-23) and weekday (0 Sunday) in a time zone
export function clockIn(timeZone: string, now: Date): Clock {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      weekday: "short",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    weekday: weekdays.indexOf(parts.weekday ?? ""),
  };
}

// the reader's clock: their own zone's, or the Pacific one's when unknown
// (the last to wake, so the day and weekday are never early)
export const readerClock = (timeZone: string | null | undefined, now: Date) =>
  clockIn(isTimeZone(timeZone) ? timeZone : UNKNOWN_START, now);

// how long an alert sent now may wait for a phone that's off: until 8pm
// their time (New York's when unknown), so one that comes on at night
// never rings then. At least a minute
export function secondsUntilEvening(
  timeZone: string | null | undefined,
  now: Date,
) {
  const { hour, minute } = clockIn(
    isTimeZone(timeZone) ? timeZone : UNKNOWN_END,
    now,
  );
  const left = (LAST_HOUR * 60 - (hour * 60 + minute)) * 60 - now.getSeconds();
  return Math.max(60, left);
}

// whether it's a fair hour to reach them: 9am to 8pm their time. Unknown,
// 9am in California to 8pm in New York
export function isAwake(timeZone: string | null | undefined, now: Date) {
  if (isTimeZone(timeZone)) {
    const { hour } = clockIn(timeZone, now);
    return hour >= FIRST_HOUR && hour < LAST_HOUR;
  }
  return (
    clockIn(UNKNOWN_START, now).hour >= FIRST_HOUR &&
    clockIn(UNKNOWN_END, now).hour < LAST_HOUR &&
    // (8pm in New York is 5pm in California: same evening, never the morning)
    clockIn(UNKNOWN_END, now).hour >= FIRST_HOUR
  );
}
