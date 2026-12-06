// Penguin Random House's title API (Resources API v2): what the distributor
// itself says of the books PRH sells, its own and the publishers it
// distributes (Kodansha, Dark Horse, ...), never Yen Press's or VIZ's.
// Tested 2026-12-06: Berserk 42 2025-03-18, Witch Hat Atelier's whole
// series and its Grimoire Edition. Its limits (1,000 a second, 5,000,000 a
// day) are far past what the fills ask (volumeDays.ts, releaseFill.ts).
// https://developer.penguinrandomhouse.com
//
//   penguinDayOf      one book's on-sale day
//   penguinSeriesOf   the PRH series a search finds ("EJM" Witch Hat
//                     Atelier, "WHA" its Grimoire Edition)
//   penguinTitlesOf   every book of one PRH series
//   penguinBlurbOf    a book's back-cover words ("collecting volumes 1-3")
//
// The key goes in the address, so an address is never logged or thrown.
import config from "../../config/config.js";

const BASE =
  "https://api.penguinrandomhouse.com/resources/v2/title/domains/PRH.US";
const TIMEOUT_MS = 8000;

export const penguinAskable = () => Boolean(config.PENGUIN_KEY);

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
    // (a long series' own books fill the first answers: Attack on Titan's
    // and Berserk's series came after the first 60)
    `/search?q=${encodeURIComponent(name)}&rows=250`,
  );
  return (answer?.data?.results ?? []).flatMap((hit) =>
    hit.docType === "series" && hit.key && hit.name
      ? [{ code: hit.key, name: hit.name }]
      : [],
  );
}

// one book of a PRH series, as much of it as the records need
export type PenguinTitle = {
  isbn13: string;
  title: string;
  number: number | null;
  onsale: string | null;
  // "TR" trade paperback, "HC" hardcover, "EL" an ebook...
  format: string | null;
  publisher: string | null;
};

type TitlesAnswer = {
  data?: {
    titles?: {
      isbn?: string | number;
      title?: string;
      seriesNumber?: number | null;
      onsale?: string | null;
      format?: { code?: string } | null;
      imprint?: { description?: string } | null;
    }[];
  };
};

// Every book of one PRH series ("EJM": Witch Hat Atelier 1 to 16), and
// whether that's all of them (a series past one page's worth isn't, and
// nothing it lacks may be taken as gone)
const TITLE_ROWS = 200;
export async function penguinTitlesOf(
  code: string,
): Promise<{ titles: PenguinTitle[]; complete: boolean; gone?: true }> {
  const answer = await penguinGet<TitlesAnswer>(
    `/series/${encodeURIComponent(code)}/titles?rows=${TITLE_ROWS}`,
  );
  // (a code PRH no longer has: none of its books known, not "none")
  if (!answer) return { titles: [], complete: false, gone: true };
  const raw = answer.data?.titles ?? [];
  const titles = raw.flatMap((t) => {
    const isbn13 = String(t.isbn ?? "").trim();
    if (!/^97[89]\d{10}$/.test(isbn13) || !t.title) return [];
    return [
      {
        isbn13,
        title: t.title,
        number: t.seriesNumber ?? null,
        onsale: fullDayOf(t.onsale),
        format: t.format?.code ?? null,
        publisher: t.imprint?.description ?? null,
      },
    ];
  });
  return { titles, complete: raw.length < TITLE_ROWS };
}

type ContentAnswer = {
  data?: { content?: { flapcopy?: string | null; positioning?: string } };
};

// A book's back-cover words as plain text ("A stunning deluxe edition
// collecting volumes 1–3 of..."), or null when PRH has none
export async function penguinBlurbOf(isbn13: string): Promise<string | null> {
  const answer = await penguinGet<ContentAnswer>(`/titles/${isbn13}/content`);
  const content = answer?.data?.content;
  const html = content?.flapcopy || content?.positioning || "";
  const text = plainText(html);
  return text || null;
}

// PRH's HTML as words: tags gone, its entities ("&amp;ndash;", written
// twice over) read
export function plainText(html: string) {
  let text = html;
  for (let i = 0; i < 2; i++)
    text = text
      .replace(/&amp;/g, "&")
      .replace(/&ndash;/g, "–")
      .replace(/&mdash;/g, "—")
      .replace(/&nbsp;/g, " ")
      .replace(/&#39;|&rsquo;|&lsquo;/g, "'")
      .replace(/&quot;|&ldquo;|&rdquo;/g, '"');
  return text
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
