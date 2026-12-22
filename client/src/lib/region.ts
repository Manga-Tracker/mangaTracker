// Whether a reader is somewhere our prices don't serve (outside the US and
// Canada), for Kenji's one question about shelf-only mode
// (components/shelfOnlyAsk). The server says where the visit comes from
// (Cloudflare's country: server util/region.ts); when it can't tell, the
// device's time zone does. Only ever a guess to offer a choice: nothing is
// switched without them saying so
import { apiFetch } from "./api";
import { deviceTimeZone } from "./prefs";

// the time zones of the US (its territories too) and Canada (IANA names,
// old aliases included)
const PRICED_ZONE =
  /^(America\/(New_York|Detroit|Chicago|Denver|Boise|Phoenix|Los_Angeles|Anchorage|Juneau|Sitka|Metlakatla|Yakutat|Nome|Adak|Menominee|Indiana\/.+|Kentucky\/.+|North_Dakota\/.+|Indianapolis|Louisville|Toronto|Montreal|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina|Swift_Current|Moncton|Glace_Bay|Goose_Bay|Whitehorse|Dawson|Dawson_Creek|Fort_Nelson|Creston|Iqaluit|Rankin_Inlet|Resolute|Cambridge_Bay|Inuvik|Yellowknife|Atikokan|Blanc-Sablon|Nipigon|Thunder_Bay|Rainy_River|Pangnirtung|Coral_Harbour|Puerto_Rico|St_Thomas)|Pacific\/(Honolulu|Guam|Saipan|Pago_Pago)|US\/.+|Canada\/.+)$/;

export const zoneIsPriced = (zone: string) => PRICED_ZONE.test(zone);

// true: outside the US and Canada; false: inside; null: can't tell
export async function outsidePricedRegion(): Promise<boolean | null> {
  try {
    const res = await apiFetch("/api/region");
    if (res.ok) {
      const { priced } = (await res.json()) as { priced: boolean | null };
      if (priced !== null) return !priced;
    }
  } catch {
    // no answer: the time zone decides
  }
  const zone = deviceTimeZone();
  // UTC and the like say nothing about where someone is
  if (!zone || !zone.includes("/") || zone.startsWith("Etc/")) return null;
  return !zoneIsPriced(zone);
}
