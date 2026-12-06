// The release calendar: once a week, each manga publisher PRH distributes
// (prh_imprints: Kodansha Comics and Dark Horse Manga to start, the rest as
// the release fill sees their books) is asked for its printed books coming
// in the next CALENDAR_DAYS. A book of a series we know is saved as the
// release fill saves one (releaseRecords.ts fromPenguin: PRH alone, trust 1,
// so it fills a missing volume and its day, never swaps one), but only
// added: a book saved before keeps what it is and takes PRH's day and
// details (releaseSources.ts saveComingBooks), and nothing is deleted. A
// book of a series we don't know is noted (unknown_releases), shown
// nowhere. PRH ignores asking for manga only, so each publisher is
// asked whole and its manga kept ("graphicCategory").
import {
  imprintsDue,
  markImprintAsked,
  noteUnknownReleases,
  saveComingBooks,
  seriesKeyFits,
} from "../models/releaseSources.js";
import { knownSeries } from "../collector/fillShared.js";
import { isNovelName } from "./lightNovel.js";
import { normalize } from "./stores/match.js";
import { trustedSeriesKey } from "./trustedBooks.js";
import { editionNameOf } from "../util/shelf/editionNames.js";
import {
  fromPenguin,
  seriesPart,
  withoutMangaTag,
  withoutTwins,
  type FoundBook,
} from "./releaseRecords.js";
import {
  claimPenguinCall,
  penguinAskable,
  penguinComing,
  type PenguinTitle,
} from "./sources/penguin.js";
import type { SeriesInfo } from "./types.js";

export const CALENDAR_DAYS = 120;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// the series a PRH title is of, as its words name it: before the edition's
// words ("Initial D Omnibus 12 (Vol. 23-24)": Initial D), else before its
// number ("Witch Hat Atelier 15": Witch Hat Atelier)
export function seriesNameOf(title: string): string {
  const bare = withoutMangaTag(title).replace(/\s*\([^)]*\)\s*$/, "");
  if (editionNameOf(bare)) return seriesPart(bare).replace(/[\s:,-]+$/, "");
  return bare.replace(/[\s,]+(?:vol(?:ume)?\.?\s*)?\d{1,3}$/i, "").trim();
}

// The coming books, by the series we know (by its name or another name it
// goes by); the rest, which name no series we know
export function sortComing(
  titles: PenguinTitle[],
  series: Pick<SeriesInfo, "name" | "altNames">[],
  window: { from: string; to: string } | null = null,
) {
  const byName = new Map<string, string>();
  for (const one of series)
    for (const name of [one.name, ...(one.altNames ?? [])])
      if (!byName.has(normalize(name))) byName.set(normalize(name), one.name);
  const known = new Map<string, FoundBook[]>();
  const unknown: PenguinTitle[] = [];
  for (const title of titles) {
    if (!title.manga || !title.onsale) continue;
    // (only the days asked for, should PRH ever answer with more)
    if (window && (title.onsale < window.from || title.onsale > window.to))
      continue;
    const name = byName.get(normalize(seriesNameOf(title.title)));
    const book = name ? fromPenguin(name, title) : null;
    if (!name || !book) {
      unknown.push(title);
      continue;
    }
    known.set(name, [...(known.get(name) ?? []), book]);
  }
  // two printed books for one volume: the fill's rule (releaseRecords.ts)
  for (const [name, books] of known) known.set(name, withoutTwins(books));
  return { known, unknown };
}

// one run: the publishers due, each asked once; how many books were saved
export async function fillCalendar(now = new Date()) {
  if (!penguinAskable()) return 0;
  const due = await imprintsDue(new Date(now.getTime() - WEEK_MS));
  if (!due.length) return 0;
  const series = (await knownSeries()).filter(
    (one) => !isNovelName(one.name) && seriesKeyFits(one.name),
  );
  const to = new Date(now.getTime() + CALENDAR_DAYS * DAY_MS);
  const window = {
    from: now.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
  };
  // (asked "six days ago": due again in a day)
  const inADay = new Date(now.getTime() - WEEK_MS + DAY_MS);
  let saved = 0;
  for (const imprint of due) {
    if (!(await claimPenguinCall(window.from))) break;
    const titles = await penguinComing(imprint.code, now, to).catch(
      (e: Error) => e,
    );
    // (its message names the status, never the address with the key). A
    // publisher that fails, asking or saving, is asked again in a day, not
    // every run, and the others still go
    if (titles instanceof Error) {
      console.error(`Calendar: PRH failed (${imprint.code}):`, titles.message);
      await markImprintAsked(imprint.code, inADay).catch(() => {});
      continue;
    }
    try {
      const { known, unknown } = sortComing(titles, series, window);
      for (const [name, books] of known)
        saved += await saveComingBooks(
          { name, seriesKey: trustedSeriesKey(name) },
          books,
        );
      await noteUnknownReleases(
        unknown
          .filter((t) => t.manga)
          .map((t) => ({
            isbn13: t.isbn13,
            title: t.title.slice(0, 300),
            imprint: (t.publisher ?? imprint.name).slice(0, 120),
            published: t.onsale,
          })),
      );
      await markImprintAsked(imprint.code, now);
    } catch (e) {
      console.error(
        `Calendar: saving ${imprint.code} failed:`,
        (e as Error).message,
      );
      await markImprintAsked(imprint.code, inADay).catch(() => {});
    }
  }
  return saved;
}
