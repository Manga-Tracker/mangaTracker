// Whether and how the site can be put on this device as an app. Pure, so
// the server's Jest can test it (lib/install.ts reads the browser).
//
//   "prompt"  Chrome, Edge, Samsung Internet: the browser has its own
//             install box, which a button can open
//   "ios"     an iPhone or iPad: no install box, so the Get the app
//             sheet shows the Share, Add to Home Screen steps
//   null      already installed, running as the app, or a browser that
//             can't install sites at all (Firefox on a laptop)
export type InstallWay = "prompt" | "ios" | null;

// the iPhone and iPad app's App Store listing
export const APP_STORE_URL =
  "https://apps.apple.com/us/app/manga-tracker-for-collectors/id6838203887";

// the Android app's Google Play listing
export const GOOGLE_PLAY_URL =
  "https://play.google.com/store/apps/details?id=xyz.mangatracker.app";

// an Android phone or tablet
export const isAndroid = (userAgent: string) => /Android/i.test(userAgent);

export function installWayOf({
  runsAsApp,
  hasPrompt,
  appleMobile,
}: {
  runsAsApp: boolean;
  hasPrompt: boolean;
  appleMobile: boolean;
}): InstallWay {
  if (runsAsApp) return null;
  if (hasPrompt) return "prompt";
  return appleMobile ? "ios" : null;
}

// An iPhone or iPad. iPads say they're a Mac since iPadOS 13: a "Mac" with
// a touch screen is one
export const isAppleMobile = (userAgent: string, maxTouchPoints: number) =>
  /iPhone|iPad|iPod/.test(userAgent) ||
  (/Macintosh/.test(userAgent) && maxTouchPoints > 1);

// The store this phone or tablet gets its apps from; none for a computer
export function storeOfDevice(
  userAgent: string,
  maxTouchPoints: number,
): "apple" | "google" | null {
  if (isAndroid(userAgent)) return "google";
  return isAppleMobile(userAgent, maxTouchPoints) ? "apple" : null;
}

// The store to tell someone about who opens the site from their phone's home
// screen (components/storePeek). Nothing in a browser tab, on a computer, or
// inside the Google Play app, which also runs standalone
export function storeForHomeScreen({
  runsAsApp,
  inPlayApp,
  userAgent,
  maxTouchPoints,
}: {
  runsAsApp: boolean;
  inPlayApp: boolean;
  userAgent: string;
  maxTouchPoints: number;
}): "apple" | "google" | null {
  if (!runsAsApp || inPlayApp) return null;
  return storeOfDevice(userAgent, maxTouchPoints);
}
