// "Sales right now": the stores' sales, kept by the site's owner on
// /sales/manage and saved in store_sales. Readers get the ones shown and
// still running (deals.ts holds the rules: when one is over, our tags)
import { prisma } from "../config/prisma.js";
import {
  isRunning,
  liveDeals,
  SALE_PAGES,
  SALE_SPOTS,
  type Deal,
  type SalePage,
  type SaleSpot,
} from "./deals.js";

// what the owner types in the form
export type SaleDraft = {
  store: string;
  text: string;
  code: string | null;
  url: string;
  // null: no last day
  ends: string | null;
  pages: SalePage[];
  spot: SaleSpot;
};

// a sale on the owner's page: the link as typed, and where it stands
export type OwnerSale = SaleDraft & {
  id: number;
  shown: boolean;
  // first in All Deals' sales box
  featured: boolean;
  state: "live" | "off" | "ended";
};

type Row = Awaited<ReturnType<typeof prisma.storeSale.findFirstOrThrow>>;

// a DATE column comes back as midnight UTC that day
const dayOf = (date: Date) => date.toISOString().slice(0, 10);

// a saved row's pages and spot, any not known left out (a top one by default)
const pagesOf = (pages: string[]) =>
  SALE_PAGES.filter((page) => pages.includes(page));
const spotOf = (spot: string): SaleSpot =>
  SALE_SPOTS.find((known) => known === spot) ?? "top";

const asDraft = (row: Row): SaleDraft => ({
  store: row.store,
  text: row.text,
  code: row.code,
  url: row.url,
  ends: row.endsOn ? dayOf(row.endsOn) : null,
  pages: pagesOf(row.pages),
  spot: spotOf(row.spot),
});

const asOwnerSale = (row: Row, now = new Date()): OwnerSale => {
  const ends = row.endsOn ? dayOf(row.endsOn) : null;
  return {
    id: row.id,
    ...asDraft(row),
    shown: row.shown,
    featured: row.featured,
    state: !isRunning(ends, now) ? "ended" : row.shown ? "live" : "off",
  };
};

const asColumns = (draft: SaleDraft) => ({
  store: draft.store,
  text: draft.text,
  code: draft.code || null,
  url: draft.url,
  endsOn: draft.ends ? new Date(`${draft.ends}T00:00:00Z`) : null,
  pages: pagesOf(draft.pages),
  spot: draft.spot,
});

// readers' list: shown and still running, soonest to end first (those with
// no last day after)
export async function runningSales(now = new Date()): Promise<Deal[]> {
  const rows = await prisma.storeSale.findMany({
    where: { shown: true },
    orderBy: [{ endsOn: { sort: "asc", nulls: "last" } }, { id: "asc" }],
  });
  return liveDeals(
    rows.map((row) => {
      const { code, ...rest } = asDraft(row);
      const sale = { id: row.id, ...rest, featured: row.featured };
      return code ? { ...sale, code } : sale;
    }),
    now,
  );
}

// the owner's list: every sale, those with no last day then the latest to
// end on top
export async function allSales(now = new Date()): Promise<OwnerSale[]> {
  const rows = await prisma.storeSale.findMany({
    orderBy: [{ endsOn: { sort: "desc", nulls: "first" } }, { id: "desc" }],
  });
  return rows.map((row) => asOwnerSale(row, now));
}

export async function addSale(draft: SaleDraft): Promise<OwnerSale> {
  return asOwnerSale(await prisma.storeSale.create({ data: asColumns(draft) }));
}

// null when there's no such sale
export async function editSale(
  id: number,
  draft: SaleDraft,
): Promise<OwnerSale | null> {
  const { count } = await prisma.storeSale.updateMany({
    where: { id },
    data: asColumns(draft),
  });
  return count ? saleById(id) : null;
}

export async function showSale(
  id: number,
  shown: boolean,
): Promise<OwnerSale | null> {
  const { count } = await prisma.storeSale.updateMany({
    where: { id },
    data: { shown },
  });
  return count ? saleById(id) : null;
}

// put first in All Deals' sales box, or not
export async function featureSale(
  id: number,
  featured: boolean,
): Promise<OwnerSale | null> {
  const { count } = await prisma.storeSale.updateMany({
    where: { id },
    data: { featured },
  });
  return count ? saleById(id) : null;
}

// false when there was no such sale
export async function deleteSale(id: number): Promise<boolean> {
  const { count } = await prisma.storeSale.deleteMany({ where: { id } });
  return count > 0;
}

async function saleById(id: number) {
  const row = await prisma.storeSale.findUnique({ where: { id } });
  return row ? asOwnerSale(row) : null;
}
