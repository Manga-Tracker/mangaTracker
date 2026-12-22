// Where this browser first came from: the site that linked here, a link's
// utm_ tags, and the page it landed on. Kept on the device from the first
// visit, and sent once after signing up, so the owner can see how readers
// find the site (server stats/cameFrom.ts keeps it only on an account's
// first day, and only the linking site's name, never its page)
import { apiFetch } from "./api";

const KEY = "mt-first-visit";

type FirstVisit = {
  referrer: string;
  source?: string;
  medium?: string;
  campaign?: string;
  landing: string;
};

// on the first page of the first visit: imported first in main.tsx, before
// anything changes the address
function noteFirstVisit() {
  try {
    if (localStorage.getItem(KEY)) return;
    const q = new URLSearchParams(location.search);
    const seen: FirstVisit = {
      referrer: document.referrer,
      source: q.get("utm_source") ?? undefined,
      medium: q.get("utm_medium") ?? undefined,
      campaign: q.get("utm_campaign") ?? undefined,
      landing: location.pathname,
    };
    localStorage.setItem(KEY, JSON.stringify(seen));
  } catch {
    // no storage (a private window): nothing kept
  }
}

noteFirstVisit();

// after signing in or up: sent, and then never again from this device
export async function sendFirstVisit() {
  try {
    const kept = localStorage.getItem(KEY);
    if (!kept || kept === "sent") return;
    const res = await apiFetch("/api/account/came-from", {
      method: "POST",
      body: JSON.parse(kept),
    });
    if (res.ok) localStorage.setItem(KEY, "sent");
  } catch {
    // tried again at the next sign-in
  }
}
