// All Deals' sales box (components/deals/SalesBox.tsx): every running sale,
// closed on the strips or not. The owner's featured ones go first, then the
// rest in the server's order (the soonest to end first). Three or fewer all
// show; more, and two show with the rest behind See more
export const SALES_FIRST = 2;

export function salesBoxOf<T extends { featured?: boolean }>(
  sales: T[],
): { first: T[]; more: T[] } {
  const ordered = [
    ...sales.filter((sale) => sale.featured),
    ...sales.filter((sale) => !sale.featured),
  ];
  if (ordered.length <= SALES_FIRST + 1) return { first: ordered, more: [] };
  return {
    first: ordered.slice(0, SALES_FIRST),
    more: ordered.slice(SALES_FIRST),
  };
}
