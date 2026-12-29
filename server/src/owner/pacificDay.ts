// The last moment of a day on the owner's clock (Pacific), for "Premium
// until" and "suspended until": the offset is that day's own, -07:00 in
// summer and -08:00 in winter. Null for a day that doesn't exist
// ("2026-02-31") rather than one rolled over into March
const ZONE = "America/Los_Angeles";

// the day an instant falls on there, "2027-01-15"
export const pacificDayOf = (instant: Date) =>
  instant.toLocaleDateString("en-CA", { timeZone: ZONE });

export function endOfPacificDay(day: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const asked = new Date(Date.UTC(y, m - 1, d));
  if (asked.getUTCMonth() !== m - 1 || asked.getUTCDate() !== d) return null;
  for (const offset of ["-07:00", "-08:00"]) {
    const end = new Date(`${day}T23:59:59.999${offset}`);
    const after = new Date(end.getTime() + 1);
    if (pacificDayOf(end) === day && pacificDayOf(after) !== day) return end;
  }
  return null;
}
