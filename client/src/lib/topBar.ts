// What the phones' bar under the header says (components/topBar): the app in
// this phone's store, or the newest feature, or nothing. One at a time. Pure,
// so the server's Jest can test it.
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

// this long after the first page, it's a second visit
const BACK_AFTER = HOUR;
// closed, or followed to the store: not asked again for two months
const APP_AGAIN_AFTER = 60 * DAY;
// and nothing in its place the same day, so closing it closes it
const REST_AFTER_APP = DAY;

export type TopBarMessage = "app" | "new" | null;

export function topBarMessage({
  inApp,
  store,
  hasSeries,
  firstVisitAt,
  appClosedAt,
  seenUpdate,
  newestUpdate,
  now,
}: {
  // the Google Play app, or the site opened from the home screen
  inApp: boolean;
  // this phone's store, if it has one
  store: "apple" | "google" | null;
  // something on their shelf
  hasSeries: boolean;
  // times in ms; 0 for never
  firstVisitAt: number;
  appClosedAt: number;
  // the name of the last feature they closed or opened
  seenUpdate: string | null;
  newestUpdate: string;
  now: number;
}): TopBarMessage {
  const fresh = seenUpdate !== newestUpdate ? "new" : null;
  if (inApp) return fresh;
  // someone new sees the site first
  const returning = firstVisitAt > 0 && now - firstVisitAt >= BACK_AFTER;
  if (!hasSeries && !returning) return null;
  if (!store) return fresh;
  if (!appClosedAt || now - appClosedAt >= APP_AGAIN_AFTER) return "app";
  return now - appClosedAt >= REST_AFTER_APP ? fresh : null;
}
