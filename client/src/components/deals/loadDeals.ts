// the stores' sales, asked once per visit and shared by every strip on every
// price page (DealsStrip.tsx) and All Deals' box (SalesBox.tsx). A failed ask
// is asked again next time
import { getDeals, type Deal } from "../../lib/collector";

let asked: Promise<Deal[]> | null = null;
export const loadDeals = () =>
  (asked ??= getDeals().catch(() => {
    asked = null;
    return [];
  }));
