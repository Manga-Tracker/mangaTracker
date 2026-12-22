// What a new reader's welcome says about their own shelf (digestEmail.ts
// welcomeMine): their latest few series by name, each with the cover their
// shelf shows (the same three, in the same order), how many series in all,
// the best-loved of them when it truly is (8 or more out of 10 from enough
// readers), and the first book on their To buy list. A light novel is its
// own series, named and scored as the novel. The covers are looked at to see
// they load, as the weekly email's are; if that takes too long, the drawn
// ones stand in
import { prisma } from "../config/prisma.js";
import { savedSeriesInfos } from "../prices/sources/anilist.js";
import { withShownScore } from "../prices/scores.js";
import { novelName, priceName } from "../prices/lightNovel.js";
import type { Prefs } from "../models/userQueries.js";
import { shelfOf } from "./digestData.js";
import { withWorkingCovers } from "./emailCovers.js";

export type WelcomePicks = {
  // their latest series first, the most a welcome names
  names: string[];
  // a cover for each of those names, in the same order (null: none that
  // loads, so the drawn one)
  covers: { name: string; url: string | null }[];
  // how many series in all
  series: number;
  // the best-loved of their series, with its score out of 100, when it's 80
  // or more from enough readers
  loved: { name: string; score: number } | null;
  toBuy: { isbn13: string; title: string; alertCents: number | null } | null;
  // where they shop: a price they named is in its dollars
  country: "us" | "ca";
};

const NAMES_MOST = 3;
// the series looked at for the best-loved: their latest, a page of a shelf
const LOVED_FROM = 12;
// "one of the greats": 8 out of 10 or more
const LOVED_AT = 80;
// the longest the covers are looked at before the drawn ones stand in: the
// welcome run sends several in a quarter hour
const COVERS_WAIT_MS = 10_000;

// a series as one name: spaces tidied, and a light novel as the novel
const keyOf = (name: string, novel?: boolean) => {
  const tidy = name.replace(/\s+/g, " ").trim();
  return novel ? novelName(tidy) : tidy;
};

export async function welcomePicks(user: {
  id: number;
  prefs: unknown;
}): Promise<WelcomePicks> {
  const prefs = (user.prefs ?? {}) as Prefs;
  const country = prefs.country === "ca" ? "ca" : "us";
  const [shelf, toBuy, latest] = await Promise.all([
    prisma.manga.findMany({
      where: { userId: user.id },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      select: { name: true, lightNovel: true },
    }),
    prisma.toBuy.findMany({
      where: { userId: user.id },
      orderBy: [
        { position: { sort: "asc", nulls: "last" } },
        { addedAt: "desc" },
      ],
      take: 1,
      select: { isbn13: true, alertCents: true },
    }),
    // their latest series with the covers the weekly email would show (more
    // than three: one kept in two editions is one series)
    shelfOf(user.id, prefs.trackBy, { take: LOVED_FROM, skip: 0 }).catch(
      () => [],
    ),
  ]);
  // each series once (one kept in two editions), newest first
  const all = [...new Set(shelf.map((m) => keyOf(priceName(m))))].filter(
    Boolean,
  );
  const names = all.slice(0, NAMES_MOST);
  // a cover for each name: the first row of it on their shelf
  const rows = names.map((name) =>
    latest.find((s) => keyOf(s.name, s.novel) === name),
  );
  const fallback = names.map((name) => ({ name, url: null }));
  const looked = withWorkingCovers(
    rows.map((s, i) => ({
      name: names[i]!,
      seriesCovers: s?.seriesCovers ?? [],
      coverUrl: null as string | null,
      seriesCoverUrl: null as string | null,
    })),
  ).then((found) =>
    found.map((s) => ({ name: s.name, url: s.seriesCoverUrl ?? null })),
  );
  const covers = await Promise.race([
    looked.catch(() => fallback),
    new Promise<typeof fallback>((done) =>
      setTimeout(() => done(fallback), COVERS_WAIT_MS).unref(),
    ),
  ]);
  const infos = await savedSeriesInfos(all.slice(0, LOVED_FROM)).catch(
    () => new Map<string, never>(),
  );
  const scored = await withShownScore(
    [...infos].map(([name, info]) => ({
      name,
      anilistId: info.anilistId,
      score: info.score,
    })),
  ).catch(() => []);
  const loved =
    scored
      .filter((s) => s.score !== null && s.score >= LOVED_AT && !s.fewRaters)
      .sort((a, b) => b.score! - a.score!)[0] ?? null;
  const first = toBuy[0];
  const title = first
    ? (
        await prisma.book.findUnique({
          where: { isbn13: first.isbn13 },
          select: { title: true },
        })
      )?.title
    : null;
  return {
    names,
    covers,
    series: all.length,
    loved: loved ? { name: loved.name, score: loved.score! } : null,
    toBuy:
      first && title
        ? {
            isbn13: first.isbn13.trim(),
            title,
            // (none named, or one that can't be: nothing to watch for)
            alertCents:
              first.alertCents !== null && first.alertCents > 0
                ? first.alertCents
                : null,
          }
        : null,
    country,
  };
}
