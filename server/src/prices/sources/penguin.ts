// Penguin Random House's title API (Resources API v2): what the distributor
// itself says of the books PRH sells, its own and the publishers it
// distributes (Kodansha, Dark Horse, ...), never Yen Press's or VIZ's.
// Tested 2026-12-06: Berserk 42 2025-03-18, Witch Hat Atelier's whole
// series and its Grimoire Edition. Its limits (1,000 a second, 5,000,000 a
// day) are far past what the fills ask (volumeDays.ts, releaseFill.ts).
// https://developer.penguinrandomhouse.com
//
//   penguinDayOf      one book's on-sale day
//   penguinBooksOf    many books at once, each in full (up to BATCH)
//   penguinSeriesOf   the PRH series a search finds ("EJM" Witch Hat
//                     Atelier, "WHA" its Grimoire Edition)
//   penguinTitlesOf   every printed book of one PRH series
//   penguinPageOf     a book's page: its description, whether it has a
//                     cover, its back-cover words ("collecting volumes 1-3")
//   penguinComing     a publisher's printed books coming between two days
//
// The key goes in the address, so an address is never logged or thrown.
import config from "../../config/config.js";
import { claimApiCall } from "../../models/apiAllowance.js";
import { isPrhCover } from "../coverHosts.js";

const BASE =
  "https://api.penguinrandomhouse.com/resources/v2/title/domains/PRH.US";
const TIMEOUT_MS = 8000;

export const penguinAskable = () => Boolean(config.PENGUIN_KEY);

// the release fill's and calendar's day of asking (PRH allows 5,000,000;
// a series' look reads up to 40 books' pages: about 45 calls)
export const PRH_SERIES_DAILY = 20000;
export const claimPenguinCall = (day = new Date().toISOString().slice(0, 10)) =>
  claimApiCall(`prh-series:${day}`, PRH_SERIES_DAILY);

// One answer from PRH; null when it has no such thing (404). Throws when PRH
// can't be asked (no key, down, refused), so that's never saved as "it has
// none"
async function penguinGet<T>(path: string): Promise<T | null> {
  if (!config.PENGUIN_KEY) throw new Error("PENGUIN_KEY isn't set");
  const sep = path.includes("?") ? "&" : "?";
  const url = `${BASE}${path}${sep}api_key=${encodeURIComponent(config.PENGUIN_KEY)}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => {
    throw new Error("Penguin Random House didn't answer");
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Penguin Random House answered ${res.status}`);
  return (await res.json()) as T;
}

// ---------- one book's day ----------

type TitleAnswer = { data?: { titles?: { onsale?: string | null }[] } };

// a full day as PRH writes it ("2025-03-18"), or null
export const fullDayOf = (onsale: string | null | undefined) =>
  onsale && /^\d{4}-\d{2}-\d{2}$/.test(onsale) ? onsale : null;
export const penguinDay = (answer: TitleAnswer) =>
  fullDayOf(answer?.data?.titles?.[0]?.onsale);

// The book's on-sale day; null when PRH doesn't have the book or gives no day
export async function penguinDayOf(isbn13: string): Promise<string | null> {
  const answer = await penguinGet<TitleAnswer>(`/titles/${isbn13}`);
  return answer ? penguinDay(answer) : null;
}

// ---------- books ----------

// one printed book, as much of it as the app keeps
export type PenguinTitle = {
  isbn13: string;
  title: string;
  number: number | null;
  onsale: string | null;
  // "TR" trade paperback, "HC" hardcover, "EL" an ebook...
  format: string | null;
  publisher: string | null;
  // its imprint's code ("KM" Kodansha Comics, "KN" Dark Horse Manga)
  imprintCode: string | null;
  pages: number | null;
  // its US list price, in cents
  usCents: number | null;
  // PRH files it as manga ("graphicCategory")
  manga: boolean;
};

type TitleRecord = {
  isbn?: string | number;
  title?: string;
  seriesNumber?: number | null;
  onsale?: string | null;
  format?: { code?: string } | null;
  imprint?: { code?: string; description?: string } | null;
  pages?: number | null;
  price?: { amount?: number; currencyCode?: string }[] | null;
  graphicCategory?: string | null;
};
type TitlesAnswer = { recordCount?: number; data?: { titles?: TitleRecord[] } };

// PRH's record as a book; null when it's no book we can use
export function penguinTitle(t: TitleRecord): PenguinTitle | null {
  const isbn13 = String(t.isbn ?? "").trim();
  if (!/^97[89]\d{10}$/.test(isbn13) || !t.title) return null;
  const us = t.price?.find((p) => p.currencyCode === "USD")?.amount;
  return {
    isbn13,
    // (PRH writes "&amp;" in titles: "Snow &amp; Ink 7")
    title: plainText(t.title),
    number: t.seriesNumber ?? null,
    onsale: fullDayOf(t.onsale),
    format: t.format?.code ?? null,
    publisher: t.imprint?.description ?? null,
    imprintCode: t.imprint?.code ?? null,
    pages: t.pages && t.pages > 20 && t.pages < 3000 ? t.pages : null,
    usCents: us && us > 0 && us < 1000 ? Math.round(us * 100) : null,
    manga: t.graphicCategory === "Manga",
  };
}
// every record PRH says there is came back (an answer cut short isn't
// taken as all of them)
const wholeAnswer = (answer: TitlesAnswer) =>
  answer.recordCount == null ||
  (answer.data?.titles?.length ?? 0) >= answer.recordCount;
const titlesOf = (answer: TitlesAnswer | null) =>
  (answer?.data?.titles ?? []).flatMap((t) => penguinTitle(t) ?? []);

// Many books at once (up to BATCH ISBNs a call). A book PRH doesn't have
// is simply not in the answer; `complete`: the answer holds every record
// PRH found, so one missing from it is one PRH doesn't have
export const BATCH = 20;
export async function penguinBooksOf(
  isbns: string[],
): Promise<{ titles: PenguinTitle[]; complete: boolean }> {
  if (!isbns.length) return { titles: [], complete: true };
  const asked = isbns.slice(0, BATCH);
  const query = asked.map((isbn) => `isbn=${isbn}`).join("&");
  const answer = await penguinGet<TitlesAnswer>(
    `/titles?${query}&rows=${asked.length}`,
  );
  if (!answer) return { titles: [], complete: true };
  return { titles: titlesOf(answer), complete: wholeAnswer(answer) };
}

// ISBN blocks of manga publishers PRH doesn't distribute: VIZ Media
// (978-1-4215, 978-1-9747, 978-1-56931, through Simon & Schuster) and Yen
// Press (978-1-9753, 978-0-316, through Hachette). Never asked of PRH
const NOT_PENGUINS = ["9781421", "9781974", "97815693", "9781975", "9780316"];
export const notPenguins = (isbn13: string) =>
  NOT_PENGUINS.some((block) => isbn13.startsWith(block));

// ---------- a series' books ----------

// a series PRH keeps: its code and name ("WHA", "Witch Hat Atelier:
// Grimoire Edition")
export type PenguinSeries = { code: string; name: string };

type SearchAnswer = {
  data?: { results?: { docType?: string; key?: string; name?: string }[] };
};

// The PRH series a search by the series' name finds: the series itself,
// its editions, and others that only share words (which releaseRecords.ts
// sorts out)
export async function penguinSeriesOf(name: string): Promise<PenguinSeries[]> {
  const answer = await penguinGet<SearchAnswer>(
    `/search?q=${encodeURIComponent(name)}&docType=series&rows=50`,
  );
  return (answer?.data?.results ?? []).flatMap((hit) =>
    hit.docType === "series" && hit.key && hit.name
      ? [{ code: hit.key, name: plainText(hit.name) }]
      : [],
  );
}

// Every printed book of one PRH series ("EJM": Witch Hat Atelier 1 to 16),
// all in one answer (rows=0), ebooks left out. `gone`: PRH no longer has
// the series (none of its books known, not "none")
export async function penguinTitlesOf(
  code: string,
): Promise<{ titles: PenguinTitle[]; complete: boolean; gone?: true }> {
  const answer = await penguinGet<TitlesAnswer>(
    `/series/${encodeURIComponent(code)}/titles?rows=0&ignoreFormatFamily=Ebook`,
  );
  if (!answer) return { titles: [], complete: false, gone: true };
  return { titles: titlesOf(answer), complete: wholeAnswer(answer) };
}

// ---------- a book's page ----------

type PageAnswer = {
  data?: {
    frontlistiestTitle?: {
      isbn?: string | number;
      aboutTheBook?: string | null;
      positioning?: string | null;
      keynote?: string | null;
      hasCoverImage?: boolean;
      _links?: { rel?: string; href?: string }[];
    };
  };
};

export type PenguinPage = {
  // the publisher's description of this book, plain
  description: string | null;
  // its own words (keynote, about), for what it says it collects
  // (releaseRecords.ts holdsFromBlurb)
  words: string;
  // its cover's address, when PRH has the picture
  coverUrl: string | null;
};

// A book's page on PRH (one call): its description and cover. null when
// PRH has no such book
export async function penguinPageOf(
  isbn13: string,
): Promise<PenguinPage | null> {
  const answer = await penguinGet<PageAnswer>(
    `/titles/${isbn13}/views/product-display`,
  );
  const book = answer?.data?.frontlistiestTitle;
  // (PRH may answer with another printing of the same work: its cover and
  // words aren't this book's)
  if (!book || String(book.isbn ?? "").trim() !== isbn13) return null;
  // (the keynote is this book's own: "CROSSING PATHS. The true
  // mastermind..."; the about and positioning are often the series')
  const description =
    plainText(book.keynote || book.aboutTheBook || book.positioning || "") ||
    null;
  // (the book's own words only: the positioning is the series')
  const words = [book.keynote, book.aboutTheBook]
    .map((text) => plainText(text ?? ""))
    .join(" ");
  const icon = book._links?.find((link) => link.rel === "icon")?.href;
  return {
    description,
    words,
    coverUrl: book.hasCoverImage && isPrhCover(icon) ? icon! : null,
  };
}

// ---------- coming books ----------

// PRH's day as its title lists ask for it: "12/08/2026"
const asked = (day: Date) =>
  `${String(day.getUTCMonth() + 1).padStart(2, "0")}/${String(day.getUTCDate()).padStart(2, "0")}/${day.getUTCFullYear()}`;

// One publisher's printed books coming from `from` to `to`, all in one
// answer (PRH ignores asking for manga only: its imprints are asked one by
// one, releaseCalendar.ts)
export async function penguinComing(
  imprintCode: string,
  from: Date,
  to: Date,
): Promise<PenguinTitle[]> {
  return titlesOf(
    await penguinGet<TitlesAnswer>(
      `/titles?imprintCode=${encodeURIComponent(imprintCode)}&onSaleFrom=${asked(from)}&onSaleTo=${asked(to)}&ignoreFormatFamily=Ebook&rows=0`,
    ),
  );
}

// PRH's HTML as words: tags gone, its entities ("&amp;ndash;", written
// twice over) read
export function plainText(html: string) {
  let text = html;
  for (let i = 0; i < 2; i++)
    text = text
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&")
      .replace(/&ndash;/g, "–")
      .replace(/&mdash;/g, "—")
      .replace(/&nbsp;/g, " ")
      .replace(/&#39;|&#039;|&rsquo;|&lsquo;/g, "'")
      .replace(/&quot;|&ldquo;|&rdquo;/g, '"');
  return text
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
