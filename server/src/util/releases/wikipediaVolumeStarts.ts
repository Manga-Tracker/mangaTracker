// Where each volume starts, by chapter, from Wikipedia: a series' "List of
// … chapters" page, or the volume table in its own article. A backup for MangaDex's list (volumeStarts.ts), which is thin for
// many licensed series: uploads taken down at a publisher's request take
// their volume numbers with them (Jujutsu Kaisen's stops at vol. 4, Vinland
// Saga's at vol. 1). Wikipedia lists every volume with its chapters.
//
//   chapter list page ── its wikitext ── each {{Graphic novel list}}: the
//   volume's number and its first chapter ("*5." or "Numbered list|start=5")
//
// Kept a week (series_volumes, key "wiki-starts:<name>"), as volumes come
// out a few times a year, and never waited on (below). Nice to have: any
// failure is just no list.
// https://www.mediawiki.org/wiki/API:Search, https://www.mediawiki.org/wiki/API:Parsing_wikitext
import { prisma } from "../../config/prisma.js";
import { politeFetch } from "../politeFetch.js";
import type { VolumeStart } from "./volumeStarts.js";

const API = "https://en.wikipedia.org/w/api.php";
// Wikimedia asks every client to say who it is and where to reach it
const HEADERS = {
  "User-Agent": "MangaTracker/1.0 (https://mangatracker.xyz)",
};
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 8_000;

// ---------- reading the page ----------

// the first chapter a volume's chapter list names: "*5. …", "#5 …",
// "*Chapter 5", a series' own word for one ("*Mission: 1–5", "*Days 8: …"),
// "<li value="5">", or a numbered list that starts at 5 (or at 1 when it
// doesn't say)
function firstChapterIn(list: string): number | null {
  const found =
    list.match(/\{\{\s*Numbered list\s*\|\s*start\s*=\s*(\d+)/i) ??
    list.match(/value\s*=\s*"?(\d+)/i) ??
    list.match(/^\s*[*#]\s*(?:[A-Za-z.]+:?\s*)?0*(\d{1,4})\b/im) ??
    list.match(/\bChapter\s+0*(\d+)\b/i);
  if (found) return Number(found[1]);
  return /\{\{\s*Numbered list\s*\|/i.test(list) ? 1 : null;
}

// Each volume in page order, while volumes and chapters keep going up: a
// second table further down (a spin-off's, or a side story's) starts again
// at vol. 1 and ends the list. A series' own article can list its light
// novels first ("I'm in Love with the Villainess": the novels' vol. 2 starts
// at chapter 4, the manga's at 6), so when the page has a "Manga" section,
// its table is the one read
export function volumeStartsFromWikitext(text: string): VolumeStart[] {
  // the first "Manga" section with a table (one may be prose only, as under
  // Production)
  for (const section of mangaSections(text)) {
    const fromManga = startsIn(section);
    if (fromManga.length) return fromManga;
  }
  return startsIn(text);
}

// the text under each heading named just "Manga" (== Manga == or === Manga
// ===), each up to the next heading as high or higher
function mangaSections(text: string): string[] {
  const sections: string[] = [];
  for (const heading of text.matchAll(/^(=+)\s*Manga\s*\1\s*$/gim)) {
    const level = heading[1]!.length;
    const rest = text.slice(heading.index! + heading[0].length);
    const next = new RegExp(
      `^={1,${level}}[^=].*?={1,${level}}\\s*$`,
      "m",
    ).exec(rest);
    sections.push(next ? rest.slice(0, next.index) : rest);
  }
  return sections;
}

function startsIn(text: string): VolumeStart[] {
  const starts: VolumeStart[] = [];
  for (const block of text.split(/\{\{\s*Graphic novel list(?!\/)/i).slice(1)) {
    const volume = Number(block.match(/\|\s*VolumeNumber\s*=\s*(\d+)/i)?.[1]);
    const list = block.split(/\|\s*ChapterList[^=|]*=/i)[1] ?? "";
    const firstChapter = firstChapterIn(list);
    if (!volume || firstChapter == null) continue;
    const last = starts.at(-1);
    if (last && (volume <= last.volume || firstChapter <= last.firstChapter))
      break;
    starts.push({ volume, firstChapter });
  }
  return starts;
}

// ---------- finding the page ----------

const wikiGet = async (params: Record<string, string>) => {
  const url = `${API}?${new URLSearchParams({ format: "json", ...params })}`;
  const res = await politeFetch(url, {
    headers: HEADERS,
    timeoutMs: TIMEOUT_MS,
  });
  if (!res.ok) throw new Error(`Wikipedia answered ${res.status}`);
  return res.json();
};

// whether a page's title can be the series': it has the name's first word
// of four letters or more, or the whole name when it has none (CLAMP's "X")
export function pageMayBe(name: string, title: string): boolean {
  const words = name
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const mark = words.find((word) => word.length >= 4) ?? name.toLowerCase();
  return title.toLowerCase().includes(mark);
}

// The pages that may list its volumes, best first: its "List of … chapters"
// page, a "List of … volumes" page, then the series' own article (shorter
// series keep the table there: Mob Psycho 100, Kagurabachi). Only pages whose
// name has the series' first word of four letters or more ("Frieren" for
// "Frieren: Beyond Journey's End", "Silent" for "A Silent Voice": a first
// word like "A", "I" or "The" let "List of Berserk chapters" through), and
// never a list of episodes or characters
async function candidatePages(name: string): Promise<string[]> {
  const data = await wikiGet({
    action: "query",
    list: "search",
    srsearch: `List of ${name} chapters`,
    srlimit: "6",
  });
  const titles: string[] = (data.query?.search ?? [])
    .map((hit: { title: string }) => hit.title)
    .filter((title: string) => pageMayBe(name, title));
  const chapters = titles.filter((t) => /^List of .+ chapters/i.test(t));
  const volumes = titles.filter((t) => /^List of .+ volumes/i.test(t));
  const article = titles.filter((t) => !/^List of /i.test(t)).slice(0, 1);
  return [...chapters.slice(0, 1), ...volumes.slice(0, 1), ...article];
}

// the first page that has the volumes; at most three asked
async function lookUp(name: string): Promise<VolumeStart[]> {
  for (const page of await candidatePages(name)) {
    const data = await wikiGet({
      action: "parse",
      prop: "wikitext",
      redirects: "1",
      page,
    });
    const starts = volumeStartsFromWikitext(data.parse?.wikitext?.["*"] ?? "");
    if (starts.length) return starts;
  }
  return [];
}

// ---------- kept a week ----------

const wikiKey = (name: string) => `wiki-starts:${name.toLowerCase().trim()}`;

// of these names, the ones whose list (or "Wikipedia has none") was saved
// within the week, in one query
export async function wikipediaStartsFresh(
  names: string[],
): Promise<Set<string>> {
  const rows = await prisma.seriesVolumes
    .findMany({
      where: {
        key: { in: names.map(wikiKey) },
        fetchedAt: { gte: new Date(Date.now() - KEEP_MS) },
      },
      select: { key: true },
    })
    .catch(() => []);
  const fresh = new Set(rows.map((row) => row.key));
  return new Set(names.filter((name) => fresh.has(wikiKey(name))));
}

// looks it up now and waits, for a background job that has a minute to
// spare (the anime filler); the saved list after
export async function fillWikipediaStarts(
  name: string,
): Promise<VolumeStart[]> {
  const key = wikiKey(name);
  lookUpLater(key, name);
  await lookingUp.get(key);
  return wikipediaVolumeStarts(name, { lookUp: false });
}

// Never waited on: a release check takes what's saved (even past its week)
// and goes on, and a missing or old list is looked up in the background for
// the next check. Waiting held every check in Wikipedia's one-a-second
// queue, and a check that ran out of time showed nothing new at all
const lookingUp = new Map<string, Promise<void>>();

// `lookUp: false`: only what's saved, never a look-up (a crawler's visit)
export async function wikipediaVolumeStarts(
  name: string,
  { lookUp = true }: { lookUp?: boolean } = {},
): Promise<VolumeStart[]> {
  const key = wikiKey(name);
  try {
    const saved = await prisma.seriesVolumes.findUnique({ where: { key } });
    const fresh = saved && Date.now() - saved.fetchedAt.getTime() < KEEP_MS;
    if (!fresh && lookUp) lookUpLater(key, name);
    return (saved?.volumes as unknown as VolumeStart[] | undefined) ?? [];
  } catch (e) {
    console.error("wikipedia volume starts failed:", (e as Error).message);
    return [];
  }
}

// one background look-up a series at a time, saved when it's done
// a look-up that failed (Wikipedia busy, a timeout) saves nothing: it waits an
// hour before another, so every page view doesn't ask again
const failedAt = new Map<string, number>();
const FAILED_WAIT_MS = 60 * 60_000;

function lookUpLater(key: string, name: string) {
  if (lookingUp.has(key)) return;
  const failed = failedAt.get(key);
  if (failed && Date.now() - failed < FAILED_WAIT_MS) return;
  const job = lookUp(name)
    .then(async (starts) => {
      const data = { volumes: starts, fetchedAt: new Date() };
      await prisma.seriesVolumes.upsert({
        where: { key },
        create: { key, ...data },
        update: data,
      });
    })
    .catch((e: Error) => {
      failedAt.set(key, Date.now());
      if (failedAt.size > 1000) failedAt.delete(failedAt.keys().next().value!);
      console.error("wikipedia volume starts failed:", e.message);
    })
    .finally(() => lookingUp.delete(key));
  lookingUp.set(key, job);
}
