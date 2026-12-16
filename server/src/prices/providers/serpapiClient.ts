// One SerpApi search, on whichever key still has searches left. Every SerpApi
// source goes through here, so they all share the keys and the monthly counts.
import config from "../../config/config.js";
import priceQueries from "../../models/priceQueries.js";
import {
  SearchesUsedUp,
  readAnswer,
  searchWithKeys,
  serpApiKeys,
  usageLabel,
} from "./serpapiKeys.js";
import { claimPaid, currentSpender, releasePaid } from "../spender.js";

const SEARCH_URL = "https://serpapi.com/search.json";

// config has already loaded server/.env by now
const KEYS = serpApiKeys(process.env);
if (KEYS.length > 1) console.log(`SerpApi: ${KEYS.length} keys ready`);
const labelOf = (key: string) => usageLabel(key, config.SERPAPI_API_KEY);

export const serpApiEnabled = () => KEYS.length > 0;

// a search could still be made this month on some key: when none can, a live
// price check would only answer what's stored, so the page doesn't ask for one
export const serpApiSearchesLeft = () =>
  priceQueries.anyCallsLeft(KEYS.map(labelOf), config.SERPAPI_MONTHLY_LIMIT);

// the response; throws SearchesUsedUp when every key is used up
export async function searchSerpApi<T extends { error?: string }>(
  params: Record<string, string>,
  signal: AbortSignal,
): Promise<T> {
  // a visit that may not pay (not clearly a person's, or its visitor's
  // searches for today spent): the free stores' prices only (spender.ts).
  // Taken from the visitor's day before it's spent, given back if it isn't
  if (!(await claimPaid()))
    throw new SearchesUsedUp("No paid searches for this visit");
  const data = await searchWithKeys<T>({
    keys: KEYS,
    // claim a search from this month's budget before spending it
    claim: (key) =>
      priceQueries.claimApiCall(labelOf(key), config.SERPAPI_MONTHLY_LIMIT),
    unclaim: (key) => priceQueries.releaseApiCall(labelOf(key)),
    markSpent: async (key) => {
      console.warn(`SerpApi key ${labelOf(key)} is out of searches this month`);
      await priceQueries.markApiSpent(
        labelOf(key),
        config.SERPAPI_MONTHLY_LIMIT,
      );
    },
    search: async (key) => {
      const query = new URLSearchParams({ ...params, api_key: key });
      const res = await fetch(`${SEARCH_URL}?${query}`, { signal });
      const answer = (await res.json().catch(() => ({}))) as T;
      const error =
        answer.error ?? (res.ok ? undefined : `responded ${res.status}`);
      return { answer: readAnswer(res.status, error), data: answer, error };
    },
  }).catch(async (e: unknown) => {
    await releasePaid();
    throw e;
  });
  if (!data) {
    await releasePaid();
    throw new SearchesUsedUp("Every SerpApi key is used up for now");
  }
  // answered, so spent: on the books of whoever it was for. A count that
  // fails to save mustn't cost them the prices
  const spender = currentSpender();
  if (spender) {
    await priceQueries
      .recordSearch(spender)
      .catch((e: Error) => console.error("search count failed:", e.message));
  }
  return data;
}
