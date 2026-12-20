// Series to buy whole, for a budget: the website's only (owner's call,
// 2026-12-20). In a file of its own, as the phone app copies lib/prices.ts
import { getJson } from "./api";
import type { CheapSeries } from "./content/cheapSeries";
import { inPlayApp } from "./playApp";

// every budget's in one list (server prices/cheapSeries.ts)
export const getCheapSeries = (signal?: AbortSignal) =>
  getJson<{ series: CheapSeries[] }>("/api/prices/cheap-series", signal);

// the Google Play app shows this same site: the ways in are left out there
export const offersBudgets = () => !inPlayApp();
