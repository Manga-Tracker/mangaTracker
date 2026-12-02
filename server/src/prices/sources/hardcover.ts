// Hardcover: a books site with an open GraphQL API. Covers by ISBN only:
// the exact edition, so a manga never gets its light novel's cover, nor a
// deluxe edition its paperback's (by name, "Overlord" is the novel). Used
// for a volume's cover when Open Library has none (covers.ts
// fallbackCover); vol. 1's is also the series' English cover
// (englishCover.ts). Needs HARDCOVER_TOKEN, from our server only (its rules
// bar calls from a browser). Free plan: 5,000 calls a day, 60 a minute; one
// call answers 50 ISBNs.
// https://docs.hardcover.app/api/getting-started/
//
// Its rules for a public site: only books' own data (never readers'
// libraries, ratings or reviews). Its covers are uploaded by its readers,
// so a site showing them must list a DMCA takedown policy
import config from "../../config/config.js";
import { politeFetch } from "../../util/politeFetch.js";
import { claimApiCall, monthOf } from "../../models/apiAllowance.js";

const URL = "https://api.hardcover.app/v1/graphql";
const TIMEOUT_MS = 8000;

// its daily allowance, kept under so the last calls of a day are never
// refused mid-lookup. Counted in api_usage like Google's covers, so a
// deploy or the backfill script (scripts/saveHardcoverCovers.ts) shares
// the one count
const CALLS_A_DAY = 4500;
const callsLabel = (day: string) => `hardcover:${day}`;
const mayCall = () => {
  const day = new Date().toISOString().slice(0, 10);
  return claimApiCall(callsLabel(day), CALLS_A_DAY, monthOf(day));
};
// after a failure, Hardcover is left alone a while: every cover would
// otherwise wait out its timeout before Google is asked
const PAUSE_MS = 5 * 60 * 1000;
let pausedUntil = 0;
// for the tests (the day's count is in api_usage, under "hardcover:")
export const forgetHardcoverPause = () => {
  pausedUntil = 0;
};

async function ask<T>(query: string, variables: Record<string, unknown>) {
  const res = await politeFetch(URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      authorization: `Bearer ${config.HARDCOVER_TOKEN}`,
      "User-Agent": "MangaTracker/1.0 (https://mangatracker.xyz)",
    },
    body: JSON.stringify({ query, variables }),
    timeoutMs: TIMEOUT_MS,
  });
  if (!res.ok) throw new Error(`Hardcover responded ${res.status}`);
  const { data, errors } = (await res.json()) as {
    data?: T;
    errors?: ({ message?: string } | string)[];
  };
  if (errors?.length) {
    const first = errors[0]!;
    throw new Error(
      `Hardcover: ${typeof first === "string" ? first : first.message}`,
    );
  }
  return data as T;
}

// on with its key, off with SERIES_SOURCE=anilist too: the one switch that
// puts the server back as it was before MangaBaka and Hardcover
export const hasHardcover = () =>
  Boolean(config.HARDCOVER_TOKEN) && config.SERIES_SOURCE !== "anilist";

// ---------- an edition's cover, by its ISBN ----------

// one request answers up to 50 ISBNs: the exact editions, so no guessing
// by name. Its width too: some are 128px thumbnails
const EDITIONS = `
  query ($isbns: [String!]) {
    editions(where: { isbn_13: { _in: $isbns } }) {
      isbn_13
      image { url width }
    }
  }
`;
const ISBNS_A_CALL = 50;

export type HardcoverCover = { url: string; width: number | null };

// What Hardcover has of each ISBN it was asked about: its cover, or null
// for none. An ISBN left out wasn't asked (no key, the day's calls used,
// Hardcover resting after a failure). A failure throws, unless some were
// already answered: those stand, the rest are left out
export async function hardcoverEditionCovers(
  isbns: string[],
): Promise<Map<string, HardcoverCover | null>> {
  const covers = new Map<string, HardcoverCover | null>();
  if (!hasHardcover() || Date.now() < pausedUntil) return covers;
  for (let i = 0; i < isbns.length; i += ISBNS_A_CALL) {
    // the day's calls used up: what was answered so far stands
    if (!(await mayCall())) break;
    const chunk = isbns.slice(i, i + ISBNS_A_CALL);
    let editions: {
      isbn_13: string | null;
      image: { url?: string | null; width?: number | null } | null;
    }[];
    try {
      ({ editions } = await ask<{ editions: typeof editions }>(EDITIONS, {
        isbns: chunk,
      }));
    } catch (e) {
      pausedUntil = Date.now() + PAUSE_MS;
      if (covers.size) break;
      throw e;
    }
    for (const isbn of chunk) covers.set(isbn, null);
    for (const edition of editions) {
      const url = edition.image?.url;
      if (edition.isbn_13 && url && !covers.get(edition.isbn_13))
        covers.set(edition.isbn_13, {
          url,
          width: edition.image?.width ?? null,
        });
    }
  }
  return covers;
}
