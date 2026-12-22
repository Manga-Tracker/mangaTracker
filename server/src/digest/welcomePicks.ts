// What a new reader's welcome says about their own shelf (digestEmail.ts
// welcomeMine): Kenji is impressed, and says why, with their own series.
// Their latest few series by name, how many series and volumes are in
// already, the best-loved of them when it truly is (a score of 8 or more
// out of 10 from readers), and the first book on their To buy list, the one
// to name a price for. From the database alone: nothing is asked of the
// catalogs for an email
import { prisma } from "../config/prisma.js";
import { savedSeriesInfos } from "../prices/sources/anilist.js";
import { withShownScore } from "../prices/scores.js";
import type { Prefs } from "../models/userQueries.js";
import { shelfOf } from "./digestData.js";
import { withWorkingCovers } from "./emailCovers.js";

export type WelcomePicks = {
  // their latest series first, the most a welcome names
  names: string[];
  // their latest series' covers, as the shelf shows them (null: none that
  // loads, so the drawn one)
  covers: { name: string; url: string | null }[];
  series: number;
  volumes: number;
  // the best-loved of their series, with its score out of 100, when it's 80
  // or more from enough readers
  loved: { name: string; score: number } | null;
  toBuy: { isbn13: string; title: string; alertCents: number | null } | null;
};

const NAMES_MOST = 3;
// the series looked at for the best-loved: their latest, a page of a shelf
const LOVED_FROM = 12;
// "one of the greats": 8 out of 10 or more
const LOVED_AT = 80;

// the covers a welcome shows: a row that fits a narrow phone
const COVERS_MOST = 3;

export async function welcomePicks(user: {
  id: number;
  prefs: unknown;
}): Promise<WelcomePicks> {
  const prefs = (user.prefs ?? {}) as Prefs;
  const [shelf, toBuy, latest] = await Promise.all([
    prisma.manga.findMany({
      where: { userId: user.id },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      select: { name: true, volumesOwned: true, ownedList: true },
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
    // their latest series with the covers the weekly email would show
    shelfOf(user.id, prefs.trackBy, { take: COVERS_MOST, skip: 0 }).catch(
      () => [],
    ),
  ]);
  const covers = (
    await withWorkingCovers(
      latest.map((s) => ({
        name: s.name,
        seriesCovers: s.seriesCovers,
        coverUrl: null as string | null,
        seriesCoverUrl: null as string | null,
      })),
    ).catch(() => latest.map((s) => ({ name: s.name, seriesCoverUrl: null })))
  )
    .map((s) => ({ name: s.name, url: s.seriesCoverUrl ?? null }))
    // a series kept in two editions: one cover
    .filter((c, i, all) => all.findIndex((o) => o.name === c.name) === i);
  const volumes = shelf.reduce(
    (sum, m) => sum + Math.max(m.volumesOwned ?? 0, m.ownedList.length),
    0,
  );
  // each name once (a series kept twice, in two editions)
  const names = [...new Set(shelf.map((m) => m.name.trim()))];
  const infos = await savedSeriesInfos(names.slice(0, LOVED_FROM)).catch(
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
    names: names.slice(0, NAMES_MOST),
    covers,
    series: names.length,
    volumes,
    loved: loved ? { name: loved.name, score: loved.score! } : null,
    toBuy:
      first && title
        ? {
            isbn13: first.isbn13.trim(),
            title,
            alertCents: first.alertCents,
          }
        : null,
  };
}
