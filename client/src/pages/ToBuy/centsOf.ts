// A price as typed for an alert (PriceAlert.tsx)
// "12", "12.5", "$12.50": whole cents, or null when it isn't a price
export function centsOf(text: string) {
  const plain = text.trim().replace(/^\$/, "");
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(plain)) return null;
  const cents = Math.round(Number(plain) * 100);
  return cents >= 1 && cents <= 100_000 ? cents : null;
}

// the cheapest copy now of a To buy volume, new or used, in cents
export const bestCentsOf = (item: {
  new?: { cents: number } | null;
  used?: { cents: number } | null;
}) =>
  [item.new?.cents, item.used?.cents]
    .filter((c): c is number => typeof c === "number")
    .sort((a, b) => a - b)[0] ?? null;
