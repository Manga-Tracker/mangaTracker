// Penguin Random House's title API (Resources API v2): a book's US on-sale
// day, from the distributor itself. It has the books PRH sells: its own and
// the publishers it distributes (Kodansha, Dark Horse, ...), never Yen
// Press's or VIZ's. Tested 2026-12-06: Berserk 42 2025-03-18, Witch Hat
// Atelier 13 2024-02-27. Its limits (1,000 a second, 5,000,000 a day) are
// far past what the day fill asks (dayFill.ts).
// https://developer.penguinrandomhouse.com
//
// The key goes in the address, so an address is never logged or thrown.
import config from "../../config/config.js";

const BASE =
  "https://api.penguinrandomhouse.com/resources/v2/title/domains/PRH.US/titles/";
const TIMEOUT_MS = 8000;

export const penguinAskable = () => Boolean(config.PENGUIN_KEY);

type TitleAnswer = { data?: { titles?: { onsale?: string | null }[] } };

// a full day as PRH writes it ("2025-03-18"), or null
export function penguinDay(answer: TitleAnswer) {
  const onsale = answer?.data?.titles?.[0]?.onsale ?? null;
  return onsale && /^\d{4}-\d{2}-\d{2}$/.test(onsale) ? onsale : null;
}

// The book's on-sale day; null when PRH doesn't have the book or gives no
// day. Throws when PRH can't be asked (no key, down, refused), so that's
// never saved as "it has none"
export async function penguinDayOf(isbn13: string): Promise<string | null> {
  if (!config.PENGUIN_KEY) throw new Error("PENGUIN_KEY isn't set");
  const url = `${BASE}${isbn13}?api_key=${encodeURIComponent(config.PENGUIN_KEY)}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => {
    throw new Error("Penguin Random House didn't answer");
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Penguin Random House answered ${res.status}`);
  return penguinDay((await res.json()) as TitleAnswer);
}
