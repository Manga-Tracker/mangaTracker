// How the stats page says its days and numbers. A day is "YYYY-MM-DD",
// already on the owner's clock, so it's read as it's written
const asDate = (day: string) => new Date(`${day}T00:00:00Z`);

// "Dec 13"
export const shortDay = (day: string) =>
  asDate(day).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

export const daysBetween = (from: string, to: string) =>
  Math.round((asDate(to).getTime() - asDate(from).getTime()) / 86_400_000);

// "today", "yesterday", "5 days ago", then the day itself
export function daysAgo(day: string, today: string) {
  const days = daysBetween(day, today);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return days < 14 ? `${days} days ago` : shortDay(day);
}

export const count = (n: number) => n.toLocaleString("en-US");
export const people = (n: number) =>
  `${count(n)} ${n === 1 ? "reader" : "readers"}`;
