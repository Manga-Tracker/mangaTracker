import type { Request } from "express";
import { countryOf, regionOf } from "../../util/region.js";

const asking = (country?: string) =>
  ({
    get: (name: string) =>
      name.toLowerCase() === "cf-ipcountry" ? country : undefined,
  }) as unknown as Request;

test("where a visit comes from, as Cloudflare says", () => {
  expect(regionOf(asking("GB"))).toEqual({ country: "GB", priced: false });
  expect(regionOf(asking("us"))).toEqual({ country: "US", priced: true });
  expect(regionOf(asking("CA"))).toEqual({ country: "CA", priced: true });
});

test("unknown, Tor, junk or no Cloudflare: can't tell", () => {
  for (const said of [undefined, "", "XX", "T1", "GBR", "1A", "<b>"])
    expect(countryOf(asking(said))).toBeNull();
  expect(regionOf(asking("XX")).priced).toBeNull();
});

test("US territories are the US's prices", () => {
  for (const c of ["PR", "GU", "VI"])
    expect(regionOf(asking(c)).priced).toBe(true);
});
