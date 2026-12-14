// How the site is used: the owner's stats page (pages/Owner), and counting
// the store links readers follow for it (server src/stats/)
import { API_URL, getJson } from "./api";
import { isDemo } from "./demo";

type Kept = { total: number; readers: number };
export type Reader = {
  id: number;
  name: string;
  isOwner: boolean;
  joined: string;
  // made before join dates were kept: `joined` is the day that began
  joinedEarlier: boolean;
  lastActive: string | null;
  // in the last 30 days
  activeDays: number;
  changes: number;
  series: number;
  books: number;
  bought: number;
  toBuy: number;
  reviews: number;
};
export type UseDay = { day: string; joined: number; active: number };
// the server's answer (src/stats/siteUse.ts); days are "YYYY-MM-DD", Pacific
export type SiteUse = {
  today: string;
  visitsSince: string | null;
  clicksSince: string | null;
  people: {
    total: number;
    joinedToday: number;
    joinedWeek: number;
    joinedWeekBefore: number;
    activeToday: number;
    activeWeek: number;
    // null until visits have been kept for two weeks
    activeWeekBefore: number | null;
  };
  steps: { joined: number; added: number; cameBack: number; week: number };
  days: UseDay[];
  clicks: {
    week: number;
    stores: { store: string; clicks: number; paid: number }[];
  };
  kept: {
    books: Kept;
    bought: Kept;
    toBuy: Kept;
    priceAlerts: Kept;
    reviews: Kept;
    phoneAlerts: Kept;
  };
  plans: { paying: number; early: number; free: number };
  guestsThisMonth: number;
  readers: Reader[];
};

// fails with a 404 for anyone but the site's owner
export const getSiteUse = (signal?: AbortSignal) =>
  getJson<SiteUse>("/api/stats", signal);

// what readers sent that waits for the owner, by queue (/owner/review)
export type Waiting = { reviews: number; fixes: number; books: number };
export const getWaiting = () => getJson<Waiting>("/api/stats/waiting");

// One listener for the whole page, so no store link has to remember to say
// it was followed. The server keeps only the store and the day, and drops
// links to anywhere that isn't a store
export function countStoreClicks() {
  const onClick = (e: MouseEvent) => {
    // a middle click opens a tab too; a right click opens nothing
    if (e.type === "auxclick" && e.button !== 1) return;
    if (!(e.target instanceof Element) || isDemo()) return;
    const link = e.target.closest<HTMLAnchorElement>("a[href]");
    if (!link || !/^https?:$/.test(link.protocol)) return;
    if (link.origin === location.origin) return;
    // sent even if the page goes away; missing one matters to nobody
    fetch(`${API_URL}/api/stats/click`, {
      method: "POST",
      credentials: "include",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: link.href }),
    }).catch(() => {});
  };
  // on the way down, before a link's own handler can stop it
  document.addEventListener("click", onClick, true);
  document.addEventListener("auxclick", onClick, true);
}
