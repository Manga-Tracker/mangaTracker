// What was last opened in the owner area's Catalog and Prices, on this
// browser: offered under the search box, so the series you were just fixing
// is one tap away. Newest first, eight at most
import { readLocal, writeLocal } from "./prefs";

export type Recent = { key: string; label: string };
const MOST = 8;

export function recentOf(list: "catalog" | "prices"): Recent[] {
  try {
    const kept = JSON.parse(
      readLocal(`ownerRecent:${list}`) ?? "[]",
    ) as unknown;
    return Array.isArray(kept)
      ? kept
          .filter(
            (r): r is Recent =>
              typeof r?.key === "string" && typeof r?.label === "string",
          )
          .slice(0, MOST)
      : [];
  } catch {
    return [];
  }
}

export function noteRecent(list: "catalog" | "prices", item: Recent) {
  const rest = recentOf(list).filter((r) => r.key !== item.key);
  writeLocal(
    `ownerRecent:${list}`,
    JSON.stringify([item, ...rest].slice(0, MOST)),
  );
}
