// The site owner's stores' sales, for /sales/manage (server
// collector/salesRouter.ts). Readers' list is getDeals in lib/collector.ts.
// Every call here fails with a 404 for anyone but the site's owner
import { apiFetch, errorMessages, getJson } from "./api";
import type { SalePage, SaleSpot } from "./collector";

export type SaleDraft = {
  store: string;
  text: string;
  code: string | null;
  url: string;
  // the last day it runs, "YYYY-MM-DD"; null: until it's turned off
  ends: string | null;
  pages: SalePage[];
  spot: SaleSpot;
};

// the price pages and spots, as the owner's page names them
export const SALE_PAGES: { value: SalePage; label: string }[] = [
  { value: "home", label: "Price home" },
  { value: "series", label: "Series" },
  { value: "volume", label: "Volume" },
];
export const SALE_SPOTS: { value: SaleSpot; label: string; where: string }[] = [
  { value: "top", label: "Top of page", where: "Above the title." },
  {
    value: "under",
    label: "Under the prices",
    where: "Under the store list, the volume list, or the home's deals.",
  },
  {
    value: "margin",
    label: "Side margin",
    where: "Wide screens only. Smaller ones get it at the top.",
  },
  { value: "bottom", label: "Bottom of page", where: "Above the footer." },
  {
    value: "note",
    label: "Phone note",
    where:
      "Pinned above the bottom bar until closed. Laptops get it at the top.",
  },
];

export type OwnerSale = SaleDraft & {
  id: number;
  shown: boolean;
  // first in All Deals' sales box (lib/salesBox.ts)
  featured: boolean;
  // live: readers see it; off: turned off; ended: past its last day
  state: "live" | "off" | "ended";
};

// the sale saved, or what to fix
export type SaleSaved = { sale: OwnerSale } | { problems: string[] };

export const getSales = (signal?: AbortSignal) =>
  getJson<{ sales: OwnerSale[] }>("/api/collector/sales", signal).then(
    (r) => r.sales,
  );

async function sent(res: Response | null): Promise<SaleSaved> {
  if (!res) return { problems: ["That didn't save. Try again."] };
  if (!res.ok) return { problems: await errorMessages(res) };
  return { sale: (await res.json()) as OwnerSale };
}

// a new sale (id null), or changes to one
export const saveSale = (id: number | null, draft: SaleDraft) =>
  apiFetch(id ? `/api/collector/sales/${id}` : "/api/collector/sales", {
    method: id ? "PUT" : "POST",
    body: draft,
  })
    .catch(() => null)
    .then(sent);

export const showSale = (id: number, shown: boolean) =>
  apiFetch(`/api/collector/sales/${id}/shown`, {
    method: "PATCH",
    body: { shown },
  })
    .catch(() => null)
    .then(sent);

export const featureSale = (id: number, featured: boolean) =>
  apiFetch(`/api/collector/sales/${id}/featured`, {
    method: "PATCH",
    body: { featured },
  })
    .catch(() => null)
    .then(sent);

export async function deleteSale(id: number) {
  const res = await apiFetch(`/api/collector/sales/${id}`, {
    method: "DELETE",
  }).catch(() => null);
  return Boolean(res?.ok);
}
