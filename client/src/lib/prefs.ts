// Display preferences: the page background and light/dark. Applied to
// <html data-bg data-theme>, remembered in localStorage, and kept on the
// account when signed in. index.html applies the stored ones before first
// paint so there's no flash.
import { forgetTold, TOLD_KEY } from "./weeklyAsk";
import { SHELF_TAB_KEY } from "./shelfTabKey";
import { isDemo } from "./demo";
import { useSyncExternalStore } from "react";
import { readTrackBy } from "./reading";
import { apiFetch } from "./api";
import { hasBottomBar } from "./bottomBar";
import type { Background, Prefs, Theme } from "./types";

// the page backgrounds, drawn in styles/backdrop.css on the markup in index.html
export const BACKGROUNDS: { id: Background; label: string }[] = [
  { id: "sfx", label: "Comic lettering" },
  { id: "ink", label: "Ink brush" },
  { id: "pages", label: "Stack of pages" },
  { id: "panels", label: "Panels" },
];
const DEFAULT_BACKGROUND: Background = "sfx";

const isBackground = (value: unknown): value is Background =>
  BACKGROUNDS.some((b) => b.id === value);
const isTheme = (value: unknown): value is Theme =>
  value === "light" || value === "dark";

// the tour's choices stay in its own browser tab: they go when it does, and nothing
// real has to be put back. It starts from whatever this browser already has
const tourKey = (key: string) => `demoLocal:${key}`;

export const readLocal = (key: string) => {
  try {
    if (isDemo()) {
      const chosen = sessionStorage.getItem(tourKey(key));
      if (chosen !== null) return chosen;
    }
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

export const writeLocal = (key: string, value: string) => {
  try {
    if (isDemo()) sessionStorage.setItem(tourKey(key), value);
    else localStorage.setItem(key, value);
  } catch {
    // storage can be blocked (private mode), the choice still holds for this visit
  }
};

export const currentBackground = (): Background => {
  const bg = document.documentElement.dataset.bg;
  return isBackground(bg) ? bg : DEFAULT_BACKGROUND;
};

export const currentTheme = (): Theme => {
  const explicit = document.documentElement.dataset.theme;
  if (isTheme(explicit)) return explicit;
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
};

// the theme as it changes: a pick in Settings (<html data-theme>) or the
// device's own setting
export function onThemeChange(changed: () => void) {
  const watcher = new MutationObserver(changed);
  watcher.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  const device = window.matchMedia("(prefers-color-scheme: dark)");
  device.addEventListener("change", changed);
  return () => {
    watcher.disconnect();
    device.removeEventListener("change", changed);
  };
}

const checksListeners = new Set<() => void>();
const countryListeners = new Set<() => void>();
const trackListeners = new Set<() => void>();
const nextForListeners = new Set<() => void>();
const shelfViewListeners = new Set<() => void>();
const alertListeners = new Set<() => void>();
const shelfOnlyListeners = new Set<() => void>();

// puts preferences on the page and remembers them in this browser
const applyPrefs = ({
  background,
  theme,
  hideEbooks,
  shelfTab,
  shelfSort,
  shelfView,
  releaseChecks,
  country,
  trackBy,
  nextFor,
  offerAdd,
  alertReleases,
  alertPrices,
  shelfOnly,
  shelfOnlyAsked,
}: Prefs = {}) => {
  if (shelfOnly && shelfOnly !== readLocal("shelfOnly")) {
    writeLocal("shelfOnly", shelfOnly);
    shelfOnlyListeners.forEach((listener) => listener());
  }
  if (shelfOnlyAsked) writeLocal("shelfOnlyAsked", shelfOnlyAsked);
  if (offerAdd) writeLocal("offerAdd", offerAdd);
  const alertsWere = [readLocal("alertReleases"), readLocal("alertPrices")];
  if (alertReleases) writeLocal("alertReleases", alertReleases);
  if (alertPrices) writeLocal("alertPrices", alertPrices);
  if (
    alertsWere[0] !== readLocal("alertReleases") ||
    alertsWere[1] !== readLocal("alertPrices")
  )
    alertListeners.forEach((listener) => listener());
  if (nextFor && nextFor !== readLocal("nextFor")) {
    writeLocal("nextFor", nextFor);
    nextForListeners.forEach((listener) => listener());
  }
  if (trackBy && trackBy !== readLocal("trackBy")) {
    writeLocal("trackBy", trackBy);
    trackListeners.forEach((listener) => listener());
  }
  if (isBackground(background)) {
    document.documentElement.dataset.bg = background;
    writeLocal("bg", background);
  }
  if (isTheme(theme)) {
    document.documentElement.dataset.theme = theme;
    writeLocal("theme", theme);
  }
  if (theme === "system") {
    delete document.documentElement.dataset.theme;
    try {
      if (isDemo()) sessionStorage.setItem(tourKey("theme"), "");
      else localStorage.removeItem("theme");
    } catch {
      /* ignore */
    }
  }
  if (hideEbooks) writeLocal("hideEbooks", hideEbooks);
  if (shelfTab) writeLocal("shelfTab", shelfTab);
  if (shelfSort !== undefined) writeLocal("shelfSort", shelfSort);
  if (shelfView && shelfView !== readLocal("shelfView")) {
    writeLocal("shelfView", shelfView);
    shelfViewListeners.forEach((listener) => listener());
  }
  if (country && country !== readLocal("country")) {
    writeLocal("country", country);
    countryListeners.forEach((listener) => listener());
  }
  if (releaseChecks && releaseChecks !== readLocal("releaseChecks")) {
    writeLocal("releaseChecks", releaseChecks);
    checksListeners.forEach((listener) => listener());
  }
};

// whether to look up new volumes and chapters; on unless they've said otherwise
// the shelf's layout: what they chose, or else compact rows on phones (more
// of a big shelf on a small screen) and covers everywhere else
export const shelfViewNow = (): "rows" | "covers" => {
  const chosen = readLocal("shelfView");
  if (chosen === "rows" || chosen === "covers") return chosen;
  return hasBottomBar() ? "rows" : "covers";
};
// the same, for the shelf and Kenji's compact-rows offer: the account's
// choice can arrive after the shelf has drawn, or change from the sort menu,
// Kenji or settings, and both follow it at once
export const useShelfView = () =>
  useSyncExternalStore((listener) => {
    shelfViewListeners.add(listener);
    return () => shelfViewListeners.delete(listener);
  }, shelfViewNow);

export const releaseChecksOn = () => readLocal("releaseChecks") !== "off";

// for components: the account's choice can arrive after the page has drawn, or
// be changed in settings, and whatever depends on it should follow straight away
export const useReleaseChecksOn = () =>
  useSyncExternalStore((listener) => {
    checksListeners.add(listener);
    return () => checksListeners.delete(listener);
  }, releaseChecksOn);

// where they shop: US unless they've picked Canada. Every page showing prices
// follows it as it changes, from the menu, settings or a price page
const currentCountry = (): "us" | "ca" =>
  readLocal("country") === "ca" ? "ca" : "us";
export const useCountry = () =>
  useSyncExternalStore((listener) => {
    countryListeners.add(listener);
    return () => countryListeners.delete(listener);
  }, currentCountry);

// shelf-only mode: no prices, deals, store links or price alerts anywhere,
// for a reader who doesn't shop in the US or Canada (Settings, Prices; or
// Kenji's question, ShelfOnlyAsk.tsx). Everything showing a price follows a
// change at once. Only a signed-in reader's: a signed-out visitor and the
// tour always see prices (signedInBefore is store/auth.ts's, read here so
// the two don't import each other)
export const shelfOnlyNow = () =>
  !isDemo() &&
  readLocal("signedInBefore") === "yes" &&
  readLocal("shelfOnly") === "on";
// (another tab switching it: this one follows too)
export const useShelfOnly = () =>
  useSyncExternalStore((listener) => {
    shelfOnlyListeners.add(listener);
    const fromAnotherTab = (e: StorageEvent) => {
      if (
        e.key === "shelfOnly" ||
        e.key === "shelfOnlyAsked" ||
        e.key === "signedInBefore"
      )
        listener();
    };
    window.addEventListener("storage", fromAnotherTab);
    return () => {
      shelfOnlyListeners.delete(listener);
      window.removeEventListener("storage", fromAnotherTab);
    };
  }, shelfOnlyNow);

// signing in or out (store/auth.ts): whatever hides prices looks again
export const shelfOnlyFollowSignIn = () =>
  shelfOnlyListeners.forEach((listener) => listener());

// signing out: the next reader of this browser isn't in someone else's
// shelf-only mode, nor counted as asked
export const forgetAccountPrefs = () => {
  applyPrefs({ shelfOnly: "off" });
  writeLocal("shelfOnlyAsked", "");
  forgetTold();
};

// how they keep their place: each series its own way unless they've chosen
// one way for all. Every page showing a place follows a change at once
export const trackByNow = () => readTrackBy(readLocal("trackBy"));
export const useTrackBy = () =>
  useSyncExternalStore((listener) => {
    trackListeners.add(listener);
    return () => trackListeners.delete(listener);
  }, trackByNow);

// what "Next for you" names for a series with gaps: the volume after their
// furthest unless they've chosen their first gap (Settings, Your shelf).
// New and the series page follow a change at once
export const nextForNow = (): "after" | "gap" =>
  readLocal("nextFor") === "gap" ? "gap" : "after";
export const useNextFor = () =>
  useSyncExternalStore((listener) => {
    nextForListeners.add(listener);
    return () => nextForListeners.delete(listener);
  }, nextForNow);

// To buy offers to add a series not on the shelf (On my shelf, Ordered);
// on unless they said not to ask again (Settings, Your shelf, turns it back on)
export const offerAddNow = () => readLocal("offerAdd") !== "off";

// applies a change right away, and keeps it on the account when signed in.
// Answers whether the account kept it (true when only this browser keeps it)
export const savePrefs = async (
  patch: Prefs,
  isSignedIn: boolean | null,
): Promise<boolean> => {
  applyPrefs(patch);
  if (!isSignedIn) return true;
  try {
    const res = await apiFetch("/api/prefs", { method: "PUT", body: patch });
    return res.ok;
  } catch {
    // offline or server down: it's still saved in this browser
    return false;
  }
};

// the device's time zone ("America/Toronto"), or null when it won't say
export const deviceTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
};

// which alerts they get, as last known in this browser: on unless chosen
// off. Settings follows a change at once (the account's own, read at sign-in)
const onAlertChoices = (listener: () => void) => {
  alertListeners.add(listener);
  return () => alertListeners.delete(listener);
};
export const useAlertChoices = () => ({
  releases: useSyncExternalStore(
    onAlertChoices,
    () => readLocal("alertReleases") !== "off",
  ),
  prices: useSyncExternalStore(
    onAlertChoices,
    () => readLocal("alertPrices") !== "off",
  ),
});

// on sign in, the account's preferences win; anything the account hasn't
// stored yet is filled in from this browser
export const syncPrefs = async () => {
  try {
    const response = await apiFetch("/api/prefs");
    if (!response.ok) return;
    const stored = (await response.json()) as Prefs;
    // never chosen means on (release checks) or shown (box sets), whatever
    // someone else chose in this browser
    applyPrefs({
      releaseChecks: "on",
      trackBy: "series",
      nextFor: "after",
      offerAdd: "on",
      // which alerts: the account's, never the last reader's of this browser
      alertReleases: "on",
      alertPrices: "on",
      // shelf-only mode: the account's, never the last reader's
      shelfOnly: "off",
      ...stored,
    });
    // whether Kenji has asked: the account's (only "yes" is ever stored)
    writeLocal("shelfOnlyAsked", stored.shelfOnlyAsked ?? "");
    const missing: Prefs = {};
    if (!stored.background) missing.background = currentBackground();
    const theme = document.documentElement.dataset.theme;
    if (!stored.theme && isTheme(theme)) missing.theme = theme;
    // told here about the weekly email before the account kept it
    if (!stored.weeklyTold && readLocal(TOLD_KEY) === "yes")
      missing.weeklyTold = "yes";
    // this device's time zone, when the account has another (or none): the
    // device they use is where they are
    const zone = deviceTimeZone();
    if (zone && stored.timeZone !== zone) missing.timeZone = zone;
    if (Object.keys(missing).length) {
      await apiFetch("/api/prefs", { method: "PUT", body: missing });
      // their first place known: a new Google or Apple account's weekly
      // email may have just gone on (server digest/emailConsent.ts), so the
      // account is read again before anything asks them about it
      if (missing.timeZone && !stored.timeZone)
        void import("../store/account").then(({ useAccount }) =>
          useAccount.getState().load(),
        );
    }
  } catch {
    // keep the local preferences
  }
};

// the shelf tab picked this visit (pages/Home/useShelfTab.ts), in this
// browser tab's sessionStorage: forgotten when they sign in or out, so a
// sign-in opens their "First tab to open", never the tab the last reader of
// this browser tab left open
export const forgetShelfTab = () => {
  try {
    sessionStorage.removeItem(SHELF_TAB_KEY);
  } catch {
    /* ignore */
  }
};
