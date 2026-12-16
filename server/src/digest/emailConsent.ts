// Where marketing email needs a clear yes first (Canada's CASL; the EU's
// and UK's rules; Japan, South Korea, Australia), and where an unsubscribe link is enough (the US's
// CAN-SPAM, and elsewhere). A new account made with Google or Apple starts
// with the weekly email off (models/userQueries.ts addGoogleUser,
// addAppleUser); the first time its place is known (the time zone the site
// or app saves on its first visit, or Canada chosen for prices) it goes on,
// unless the place is one of these: there it stays off and the site asks
// (client components/weeklyEmailPeek). Nothing known, nothing sent.
// Accounts made before this are left as they are.
import { prisma } from "../config/prisma.js";
import { launchedAt } from "./launch.js";
import { LIFE_EMAILS_SINCE } from "./lifeRules.js";
import type { Prefs } from "../models/userQueries.js";

// Canada's time zones (IANA), besides any "Europe/..." one
const CANADA_ZONES = new Set([
  "America/St_Johns",
  "America/Halifax",
  "America/Glace_Bay",
  "America/Moncton",
  "America/Goose_Bay",
  "America/Toronto",
  "America/Montreal",
  "America/Nipigon",
  "America/Thunder_Bay",
  "America/Iqaluit",
  "America/Pangnirtung",
  "America/Winnipeg",
  "America/Rainy_River",
  "America/Rankin_Inlet",
  "America/Resolute",
  "America/Regina",
  "America/Swift_Current",
  "America/Edmonton",
  "America/Cambridge_Bay",
  "America/Yellowknife",
  "America/Inuvik",
  "America/Creston",
  "America/Dawson_Creek",
  "America/Fort_Nelson",
  "America/Vancouver",
  "America/Whitehorse",
  "America/Dawson",
  "America/Atikokan",
  "America/Coral_Harbour",
  "America/Blanc-Sablon",
  "Canada/Atlantic",
  "Canada/Central",
  "Canada/Eastern",
  "Canada/Mountain",
  "Canada/Newfoundland",
  "Canada/Pacific",
  "Canada/Saskatchewan",
  "Canada/Yukon",
]);
// the UK and Ireland, and the EU's own islands and lands abroad
const EUROPE_ZONES = new Set([
  "Atlantic/Canary",
  "Atlantic/Madeira",
  "Atlantic/Azores",
  "Atlantic/Faroe",
  "Atlantic/Reykjavik",
  "GB",
  "Eire",
  // EU lands whose zones aren't "Europe/...": Cyprus, Ceuta and Melilla,
  // the French overseas regions; and Svalbard (Norway, under the same rules)
  "Asia/Nicosia",
  "Asia/Famagusta",
  "Africa/Ceuta",
  "Indian/Reunion",
  "Indian/Mayotte",
  "America/Martinique",
  "America/Guadeloupe",
  "America/Cayenne",
  "America/St_Barthelemy",
  "America/Marigot",
  "Arctic/Longyearbyen",
]);

// A time zone that says where someone is. "UTC", "GMT" and "Etc/..." say
// nothing (privacy browsers report UTC wherever they are), nor does a value
// that isn't a zone at all: their place stays unknown, and so the weekly
// email stays off
export function placeKnown(zone: string | undefined | null) {
  if (!zone || zone === "UTC" || zone === "GMT" || zone.startsWith("Etc/"))
    return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return zone.includes("/") || ["GB", "Eire", "Japan", "ROK"].includes(zone);
  } catch {
    return false;
  }
}

// Japan (its anti-spam act), South Korea (its network act) and Australia
// (its Spam Act) ask a yes first too, before mail that sells
const ASIA_PACIFIC_ZONES = new Set([
  "Asia/Tokyo",
  "Japan",
  "Asia/Seoul",
  "ROK",
  // Australia's own islands
  "Indian/Christmas",
  "Indian/Cocos",
  "Antarctica/Macquarie",
]);

export function needsYesFirst(place: { timeZone?: string; country?: string }) {
  if (place.country === "ca") return true;
  const zone = place.timeZone ?? "";
  return (
    zone.startsWith("Europe/") ||
    zone.startsWith("Australia/") ||
    CANADA_ZONES.has(zone) ||
    EUROPE_ZONES.has(zone) ||
    ASIA_PACIFIC_ZONES.has(zone)
  );
}

// a new account made with Google or Apple counts as new for this long:
// its first visit saves its place well within it
export const NEW_ACCOUNT_MS = 2 * 24 * 60 * 60 * 1000;

// After a reader's settings change: the first time a new Google or Apple
// account's place is known, its weekly email goes on, unless the place
// needs a yes first (then it stays off, and the site asks). True when it
// was switched on
export async function placeLearned(
  userId: number,
  before: Prefs,
  patch: Prefs,
  now = new Date(),
) {
  // the first place that says where they are (a zone like "UTC" doesn't);
  // Canada chosen for prices says so too
  const firstPlace =
    (placeKnown(patch.timeZone) && !placeKnown(before.timeZone)) ||
    (patch.country === "ca" &&
      before.country !== "ca" &&
      !placeKnown(before.timeZone));
  if (!firstPlace) return false;
  // decided once: whichever way it goes, the place that decided it is noted
  // and nothing switches it later (a second browser, a trip)
  const decidedAlready = await prisma.digestItem.findFirst({
    where: { userId, item: { in: [PLACED, ...LEFT_OFF] } },
    select: { item: true },
  });
  if (decidedAlready) return false;
  const launched = (await launchedAt()) ?? LIFE_EMAILS_SINCE;
  const on = !needsYesFirst({ ...before, ...patch });
  const { count } = !on
    ? { count: 0 }
    : await prisma.user.updateMany({
        where: {
          id: userId,
          weeklyEmail: false,
          password: null,
          emailConfirmed: true,
          recoveryEmail: { not: null },
          OR: [{ googleId: { not: null } }, { appleId: { not: null } }],
          // (only the first place known turns it on)
          createdAt: {
            gte: new Date(
              Math.max(now.getTime() - NEW_ACCOUNT_MS, launched.getTime()),
            ),
          },
          // never if they switched it themselves (models/userQueries.ts
          // choseWeekly), or it was stopped for them (a bounce, a spam report:
          // emailEvents.ts), or it was decided once already
          digestItems: { none: { item: { in: [PLACED, ...LEFT_OFF] } } },
        },
        data: { weeklyEmail: true },
      });
  await prisma.digestItem
    .upsert({
      where: { userId_item: { userId, item: PLACED } },
      create: { userId, item: PLACED, sentAt: now },
      update: {},
    })
    .catch(() => {});
  return count > 0;
}

// notes in digest_items that keep a weekly email as it is: switched by the
// reader, or stopped for them; and the one first decision by place
const PLACED = "consent:placed";
export const LEFT_OFF = ["chose:weekly", "stopped:weekly"];
