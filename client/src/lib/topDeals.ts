// The Deals page's list for everyone: the biggest discounts, a few to a
// series so one never fills it, and only as many as the server looks at
// again each day (server collector/filler.ts), so their links stay good.
// After the reader's choices (a genre has its own best ones)
export const DEALS_MOST = 48;
// (server prices/shelfDeals.ts DEALS_OF_A_SERIES: keep the two the same)
const OF_A_SERIES = 3;
export const topDeals = <
  T extends { series: string; priceCents: number; avgCents: number },
>(
  deals: T[],
) => {
  const seen = new Map<string, number>();
  return [...deals]
    .sort(
      (a, b) =>
        a.priceCents / (a.avgCents || a.priceCents) -
        b.priceCents / (b.avgCents || b.priceCents),
    )
    .filter((d) => {
      const count = (seen.get(d.series) ?? 0) + 1;
      seen.set(d.series, count);
      return count <= OF_A_SERIES;
    })
    .slice(0, DEALS_MOST);
};
