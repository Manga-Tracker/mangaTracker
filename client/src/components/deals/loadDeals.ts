// the stores' sales, asked once per visit and shared by every strip on every
// price page (DealsStrip.tsx) and All Deals' box (SalesBox.tsx). A failed ask
// is asked again next time
import { getDeals, type Deal } from "../../lib/collector";

// the home page comes with the sales in it (server.ts salesData), so the
// strip is there from the first drawing and doesn't push the page down when
// the answer arrives. Still asked for, in case they've changed since
export const dealsInPage = (): Deal[] => {
  try {
    const data: unknown = JSON.parse(
      document.getElementById("sales-now")?.textContent ?? "[]",
    );
    return Array.isArray(data) ? (data as Deal[]) : [];
  } catch {
    return [];
  }
};

let asked: Promise<Deal[]> | null = null;
export const loadDeals = () =>
  (asked ??= getDeals().catch(() => {
    asked = null;
    return [];
  }));
