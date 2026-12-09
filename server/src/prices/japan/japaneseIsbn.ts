// A Japanese volume's ISBN, so an In Japan card can send a reader to that
// very book in a Japanese store (client lib/japanStores.ts). From the
// National Diet Library's catalogue (NDL Search's OpenSearch API, its own
// catalogue only: CC BY, credited on Acknowledgements), searched by the
// series' Japanese name and the volume's number.
//
// The catalogue lists a book a few months after it's out, so the newest
// volume often has none yet: the stores are then searched by name instead.
// Each answer is kept (japanese_volumes); one with no ISBN is asked again
// after a week.
import { prisma } from "../../config/prisma.js";
import { politeFetch } from "../../util/politeFetch.js";

const SEARCH = "https://ndlsearch.ndl.go.jp/api/opensearch";
const ASK_AGAIN_MS = 7 * 24 * 60 * 60 * 1000;
// the catalogue is sometimes slow to answer (a minute or more): a request
// gets this long once its turn comes (politeFetch: one a second), and after
// a failure it isn't asked for a while, so the next lists open at once
// (with store searches)
const WAIT_MS = 4000;
const REST_AFTER_FAILURE_MS = 5 * 60 * 1000;
let failedAt = 0;
// lookups waiting their turn or on their way: past this many the rest get
// store searches at once rather than queue behind slow answers
const MOST_ASKING = 3;
// the same volume asked again while its lookup is on its way: that one
const asking = new Map<string, Promise<string | null>>();
// the catalogue asks for no requests at once: each waits for the one before
// it to end, not just to start (politeFetch spaces their starts a second
// apart, which a slow answer would overlap)
let line: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(task: () => Promise<T>): Promise<T> {
  const run = line.then(task, task);
  line = run.catch(() => undefined);
  return run;
}

// one book in the catalogue's answer
export type CatalogBook = {
  title: string;
  volume: string | null;
  isbn13: string | null;
  // the Japanese decimal class: 726.1 is manga, 913 novels
  classes: string[];
  genre: string | null;
  // "2024.12": when it came out
  issued: string | null;
  // "特装版" (a special edition), when it isn't the regular one
  edition: string | null;
  place: string | null;
};

// XML's escapes, as the catalogue writes "&" and quotes in a title
const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};
const unescape = (text: string) =>
  text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, name: string) => {
    if (name.startsWith("#x"))
      return String.fromCodePoint(parseInt(name.slice(2), 16));
    if (name.startsWith("#"))
      return String.fromCodePoint(Number(name.slice(1)));
    return ENTITIES[name.toLowerCase()] ?? whole;
  });

const field = (item: string, tag: string) => {
  const text = item.match(new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`))?.[1];
  return text == null ? null : unescape(text).trim();
};

const isbn13Of = (raw: string | null) => {
  const digits = raw?.replace(/[^0-9X]/gi, "") ?? "";
  return /^97[89]\d{10}$/.test(digits) ? digits : null;
};

// the books in an OpenSearch answer (RSS: one <item> a book)
export function catalogBooks(xml: string): CatalogBook[] {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => ({
    title: field(item!, "dc:title") ?? field(item!, "title") ?? "",
    volume: field(item!, "dcndl:volume"),
    isbn13: isbn13Of(
      item!.match(/xsi:type="dcndl:ISBN">([^<]*)</)?.[1] ?? null,
    ),
    classes: [...item!.matchAll(/xsi:type="dcndl:NDC\d*">([^<]*)</g)].map(
      ([, c]) => c!,
    ),
    genre: field(item!, "dcndl:genre"),
    issued: field(item!, "dcterms:issued"),
    edition: field(item!, "dcndl:edition"),
    place: field(item!, "dcndl:publicationPlace"),
  }));
}

// a name compared by its letters alone: "薬屋のひとりごと : 猫猫の後宮謎解き
// 手帳" (the catalogue's) is "薬屋のひとりごと～猫猫の後宮謎解き手帳～"
// (AniList's)
const letters = (name: string) =>
  name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

// which of the catalogue's books is this volume: the series' own name (not a
// fan book or a spin-off), the same number, out in Japan, and a manga (or a
// novel, for a light novel). Several left (a later reprint: "SJR"), the
// first one out
// the catalogue's volume as a number: "30", "第30巻", "３０" (full width)
// all 30; anything else ("2-1", "上") isn't one volume number: null
export function volumeNumber(raw: string | null): number | null {
  const bare = (raw ?? "")
    .normalize("NFKC")
    .trim()
    .replace(/^(?:第|vol\.?|v\.)\s*/i, "")
    .replace(/\s*巻$/, "");
  return /^\d+$/.test(bare) ? Number(bare) : null;
}

// "2024.12" as a number that sorts by date (202412); no month: the year's
// end, no date: last of all
const issuedOrder = (issued: string | null) => {
  const [year, month] = (issued ?? "").split(".").map(Number);
  if (!year) return Infinity;
  return year * 100 + (month || 99);
};
// a special or limited edition (with extras, dearer): the regular one first
const SPECIAL = /特装|限定|同梱|豪華|特別/;

export function bookFor(
  books: CatalogBook[],
  nativeName: string,
  volume: number,
  novel = false,
): CatalogBook | null {
  const name = letters(nativeName);
  const kindOk = (b: CatalogBook) =>
    novel
      ? b.classes.some((c) => c.startsWith("913"))
      : b.genre === "漫画" || b.classes.some((c) => c.startsWith("726"));
  const fits = books.filter(
    (b) =>
      b.isbn13 &&
      letters(b.title) === name &&
      volumeNumber(b.volume) === volume &&
      (b.place == null || b.place === "JP") &&
      kindOk(b),
  );
  // the regular edition first, then the first out (not a later reprint)
  fits.sort(
    (a, b) =>
      Number(SPECIAL.test(a.edition ?? "")) -
        Number(SPECIAL.test(b.edition ?? "")) ||
      issuedOrder(a.issued) - issuedOrder(b.issued),
  );
  return fits[0] ?? null;
}

async function askCatalogue(
  nativeName: string,
  volume: number,
  novel: boolean,
): Promise<string | null> {
  const params = new URLSearchParams({
    title: `${nativeName} ${volume}`,
    // the library's own catalogue: the part anyone may use (CC BY)
    dpid: "iss-ndl-opac",
    cnt: "30",
  });
  const res = await politeFetch(`${SEARCH}?${params}`, {
    timeoutMs: WAIT_MS,
    headers: { "User-Agent": "MangaTracker/1.0 (+https://mangatracker.xyz)" },
  });
  if (!res.ok) throw new Error(`NDL Search: ${res.status}`);
  return (
    bookFor(catalogBooks(await res.text()), nativeName, volume, novel)
      ?.isbn13 ?? null
  );
}

// the volume's ISBN, from what's kept or else the catalogue. Null: not
// catalogued (yet), or the catalogue couldn't be reached
export async function japaneseIsbn(
  nativeName: string,
  volume: number,
  novel = false,
): Promise<string | null> {
  // a manga and its novel can share a Japanese name: kept apart
  const key = { nativeName: nativeName.slice(0, 200), volume, novel };
  // (a database slip: as if nothing were kept)
  const kept = await prisma.japaneseVolume
    .findUnique({ where: { nativeName_volume_novel: key } })
    .catch(() => null);
  if (
    kept &&
    (kept.isbn13 || Date.now() - kept.askedAt.getTime() < ASK_AGAIN_MS)
  )
    return kept.isbn13;
  // the same volume on its way: that answer, rest or no rest
  const id = `${key.nativeName}|${volume}|${novel}`;
  const already = asking.get(id);
  if (already) return already;
  if (Date.now() - failedAt < REST_AFTER_FAILURE_MS)
    return kept?.isbn13 ?? null;
  if (asking.size >= MOST_ASKING) return kept?.isbn13 ?? null;
  const ask = (async () => {
    try {
      let isbn13: string | null;
      try {
        isbn13 = await oneAtATime(() =>
          askCatalogue(nativeName, volume, novel),
        );
      } catch (e) {
        // the catalogue didn't answer: rested for a while (not for a
        // database slip below, which says nothing about the catalogue)
        failedAt = Date.now();
        console.error("NDL Search:", (e as Error).message);
        return kept?.isbn13 ?? null;
      }
      // not kept: asked again next time, and this answer still given
      await prisma.japaneseVolume
        .upsert({
          where: { nativeName_volume_novel: key },
          create: { ...key, isbn13 },
          update: { isbn13, askedAt: new Date() },
        })
        .catch((e: Error) =>
          console.error("Japanese volume save failed:", e.message),
        );
      return isbn13;
    } finally {
      asking.delete(id);
    }
  })();
  asking.set(id, ask);
  return ask;
}
