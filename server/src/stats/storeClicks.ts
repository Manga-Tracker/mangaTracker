// Store links readers follow, counted by day and store for the owner's stats
// page: which stores they go to, and how many of those links pay us. Never
// who went, or to which book
import { prisma } from "../config/prisma.js";
import { CJ_CLICK_HOSTS } from "../prices/stores/affiliates.js";
import { isAffiliateUrl } from "../prices/stores/storeLinks.js";
import { statsDay } from "./visits.js";

// each store's own site, and the affiliate networks' links to it
const STORES: [site: string, store: string][] = [
  ["amazon.com", "Amazon"],
  ["amazon.ca", "Amazon Canada"],
  ["amazon.co.jp", "Amazon Japan"],
  ["ebay.com", "eBay"],
  ["ebay.ca", "eBay Canada"],
  ["barnesandnoble.com", "Barnes & Noble"],
  ["bookshop.org", "Bookshop.org"],
  ["walmart.com", "Walmart"],
  ["walmart.ca", "Walmart Canada"],
  ["booksamillion.com", "Books-A-Million"],
  // Books-A-Million is the one store we link to through CJ
  ...CJ_CLICK_HOSTS.map((host): [string, string] => [host, "Books-A-Million"]),
  ["betterworldbooks.com", "Better World Books"],
  ["betterworldbooks.pxf.io", "Better World Books"],
  ["target.com", "Target"],
  ["thriftbooks.com", "ThriftBooks"],
  ["abebooks.com", "AbeBooks"],
  ["alibris.com", "Alibris"],
  ["powells.com", "Powell's"],
  ["indigo.ca", "Indigo"],
  ["crunchyroll.com", "Crunchyroll"],
  ["kinokuniya.com", "Kinokuniya"],
  ["cdjapan.co.jp", "CDJapan"],
  ["books.rakuten.co.jp", "Rakuten Books"],
];

// the store a link goes to, and whether it pays us; null for any other site
export function storeOfLink(url: string) {
  let link: URL;
  try {
    link = new URL(url);
  } catch {
    return null;
  }
  const host = link.hostname;
  const found = STORES.find(
    ([site]) => host === site || host.endsWith(`.${site}`),
  );
  if (!found) return null;
  const store = found[1];
  // CDJapan's links are made on the site (client lib/japanStores.ts), so
  // storeLinks.ts doesn't know them
  const affiliate =
    store === "CDJapan"
      ? link.pathname.startsWith("/aff/")
      : isAffiliateUrl(url);
  return { store, affiliate };
}

export async function countClick(url: string, now = new Date()) {
  const found = storeOfLink(url);
  if (!found) return;
  const key = { day: statsDay(now), ...found };
  // in one statement, so two clicks at once are both counted
  await prisma.$executeRaw`
    INSERT INTO store_clicks (day, store, affiliate, clicks)
    VALUES (${key.day}::date, ${key.store}, ${key.affiliate}, 1)
    ON CONFLICT (day, store, affiliate)
    DO UPDATE SET clicks = store_clicks.clicks + 1`;
}
