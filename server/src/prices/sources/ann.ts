// Anime News Network's encyclopedia (its free XML API): every English
// release of a manga it keeps, with ISBN and day, for any publisher, and,
// for many editions, the volumes each book holds ("Witch Hat Atelier -
// Grimoire Edition [Hardcover] (GN 1-3)"). Tested 2026-12-06.
// https://www.animenewsnetwork.com/encyclopedia/api.php
//
// Its terms: free, with Anime News Network credited as the source
// (Acknowledgements). Never more than one request a second: more is
// refused (503)

// the source name its books are saved under (trusted_books.source)
export const ANN_SOURCE = "ann";

// an entry's page in ANN's encyclopedia: series pages link it, as ANN's
// terms ask of a page showing its data (seriesService.ts annUrl)
export const annEntryUrl = (id: number) =>
  `https://www.animenewsnetwork.com/encyclopedia/manga.php?id=${id}`;

const BASE = "https://cdn.animenewsnetwork.com/encyclopedia/api.xml";
const REPORTS = "https://cdn.animenewsnetwork.com/encyclopedia/reports.xml";
// entries asked for in one request, at most (ANN allows 50)
export const ANN_BATCH = 50;
const TIMEOUT_MS = 10_000;
const GAP_MS = 1100;

// one release as ANN lists it
export type AnnRelease = {
  isbn13: string;
  // "2026-05-05", "2026-05-00" (a month), "2025-00-00" (a year)
  date: string;
  // "Witch Hat Atelier - Grimoire Edition [Hardcover] (GN 1-3)"
  title: string;
};

// one manga entry: its ANN id, name and releases
export type AnnManga = { id: number; name: string; releases: AnnRelease[] };

// requests one at a time, a second apart, whoever asks
let last = 0;
let queue: Promise<unknown> = Promise.resolve();
function paced<T>(ask: () => Promise<T>): Promise<T> {
  const turn = queue.then(async () => {
    const wait = last + GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    return ask();
  });
  queue = turn.catch(() => {});
  return turn;
}

// one answer, as text; `root`: the element ANN's own answer starts with
async function annGet(
  query: string,
  { base = BASE, root = "ann" } = {},
): Promise<string> {
  return paced(async () => {
    const res = await fetch(`${base}?${query}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => {
      throw new Error("Anime News Network didn't answer");
    });
    if (!res.ok) throw new Error(`Anime News Network answered ${res.status}`);
    const text = await res.text();
    // (an error or redirect page, even with 200, says nothing of any book)
    if (!new RegExp(`^\\s*(<\\?xml[^>]*>\\s*)?<${root}[\\s>]`).test(text))
      throw new Error("Anime News Network answered something else");
    return text;
  });
}

// XML's own entities, as ANN writes titles
const unescape = (text: string) =>
  text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&amp;/g, "&");

// The manga entries in one ANN answer, each with its releases that have an
// ISBN
export function readAnnXml(xml: string): AnnManga[] {
  const entries: AnnManga[] = [];
  const mangaBlocks = xml.match(/<manga\b[^>]*>[\s\S]*?<\/manga>/g) ?? [];
  for (const block of mangaBlocks) {
    const head = /<manga\b([^>]*)>/.exec(block)?.[1] ?? "";
    const id = Number(/\bid="(\d+)"/.exec(head)?.[1]);
    const name = unescape(/\bname="([^"]*)"/.exec(head)?.[1] ?? "");
    if (!id) continue;
    const releases: AnnRelease[] = [];
    for (const m of block.matchAll(/<release\b([^>]*)>([^<]*)<\/release>/g)) {
      const attrs = m[1]!;
      // (a release can carry two barcodes: "9781612620268,0783324908473")
      const eans = /\bean="([^"]*)"/.exec(attrs)?.[1] ?? "";
      const isbn13 = eans.split(",").find((ean) => /^97[89]\d{10}$/.test(ean));
      const date = /\bdate="([\d-]+)"/.exec(attrs)?.[1] ?? "";
      if (!isbn13) continue;
      releases.push({ isbn13, date, title: unescape(m[2]!.trim()) });
    }
    entries.push({ id, name, releases });
  }
  return entries;
}

// The manga ANN finds by name (up to ten, loosely: "Berserk" finds
// "Berserk of Gluttony" too; releaseRecords.ts picks by shared ISBNs)
export async function annSearch(name: string): Promise<AnnManga[]> {
  return readAnnXml(await annGet(`manga=~${encodeURIComponent(name)}`));
}

// One manga by its ANN id; null when ANN has no such entry
export async function annManga(id: number): Promise<AnnManga | null> {
  return readAnnXml(await annGet(`manga=${id}`))[0] ?? null;
}

// Many entries at once (up to ANN_BATCH), by id: the ones ANN has, by id
export async function annMangas(ids: number[]): Promise<Map<number, AnnManga>> {
  const asked = [...new Set(ids)].slice(0, ANN_BATCH);
  if (!asked.length) return new Map();
  const entries = readAnnXml(await annGet(`manga=${asked.join("/")}`));
  return new Map(entries.map((entry) => [entry.id, entry]));
}

// The manga ANN files under any of its names, the other names too ("The
// Apothecary Diaries" is its "Apothecary Diaries"): their ids, up to `most`
export async function annOtherNames(
  name: string,
  most = 10,
): Promise<number[]> {
  // (ANN writes a leading article as "[The ]Apothecary Diaries": a search
  // with "The" in it misses that one)
  const words = name.replace(/^(?:the|a|an)\s+/i, "");
  const xml = await annGet(
    `id=236&type=manga&nlist=${most}&search=${encodeURIComponent(words)}`,
    { base: REPORTS, root: "report" },
  );
  return [...xml.matchAll(/<item>\s*<id>(\d+)<\/id>/g)]
    .map((m) => Number(m[1]))
    .slice(0, most);
}
