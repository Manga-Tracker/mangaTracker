// Where a visitor is, as Cloudflare (in front of the site) says: its
// CF-IPCountry header, a two-letter country code. For one thing only: asking
// a reader outside the US and Canada whether they'd like shelf-only mode
// (client ShelfOnlyAsk.tsx). Never kept, never shown; null when unknown
// (Cloudflare's "XX" and Tor's "T1", or no Cloudflare, as in development)
import type { Request } from "express";
import { isProd } from "../config/config.js";

// the US (its territories too: US stores ship there) and Canada
export const PRICED_COUNTRIES = new Set([
  "US",
  "CA",
  "PR",
  "GU",
  "VI",
  "MP",
  "AS",
  "UM",
]);

export function countryOf(req: Request): string | null {
  // (in development, where there's no Cloudflare: FAKE_COUNTRY=GB pretends)
  const fake = isProd ? undefined : process.env.FAKE_COUNTRY;
  const said = String(fake ?? req.get("cf-ipcountry") ?? "")
    .trim()
    .toUpperCase();
  return /^[A-Z]{2}$/.test(said) && said !== "XX" && said !== "T1"
    ? said
    : null;
}

// the answer the site and app read: the country, and whether our prices are
// for it (null: we can't tell, so the device's time zone decides)
export const regionOf = (req: Request) => {
  const country = countryOf(req);
  return {
    country,
    priced: country === null ? null : PRICED_COUNTRIES.has(country),
  };
};
