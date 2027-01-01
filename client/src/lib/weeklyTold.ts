// Keeping that a reader has been told their weekly email is on (the rule is
// lib/weeklyAsk.ts weeklyTellDue): on their account (prefs weeklyTold), so
// none of their browsers says it again. This browser's own mark only saves
// asking the server. Apart from weeklyAsk.ts, which the server's tests read
// and so asks nothing of the network
import { apiFetch } from "./api";
import { isDemo } from "./demo";
import type { Prefs } from "./types";
import { keepToldHere } from "./weeklyAsk";

const keepOnAccount = async () => {
  const body: Prefs = { weeklyTold: "yes" };
  try {
    return (await apiFetch("/api/prefs", { method: "PUT", body })).ok;
  } catch {
    return false;
  }
};

// they switched it themselves: nothing to tell. One that doesn't arrive
// goes with the next visit (lib/prefs.ts syncPrefs). The tour's isn't theirs
export function markTold() {
  if (isDemo()) return;
  keepToldHere();
  void keepOnAccount();
}

// about to be told: true once the account has it, so it's never said without
// being kept. Not kept: not said, and another visit tries again
export async function claimTold() {
  if (!(await keepOnAccount())) return false;
  keepToldHere();
  return true;
}

// told already, on any device. No answer, or the offline copy (public/sw.js
// marks it), which may be from before they were: taken as told, to be safe
export async function toldAnywhere() {
  try {
    const res = await apiFetch("/api/prefs");
    if (!res.ok || res.headers.get("x-saved-at")) return true;
    if (((await res.json()) as Prefs).weeklyTold !== "yes") return false;
    keepToldHere();
    return true;
  } catch {
    return true;
  }
}
