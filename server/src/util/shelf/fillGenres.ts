// A series that came onto the shelf with no genre (a scan, a book import, a
// title typed in with no match picked) gets AniList's, picked by the one
// rule (pickGenre.ts). In the background, one series at a time, and only
// where it's still empty: a genre they pick themselves is never replaced
import { prisma } from "../../config/prisma.js";
import { getSeriesInfo, isAniListWait } from "../../prices/sources/anilist.js";
import { priceName } from "../../prices/lightNovel.js";
import { genreOf } from "./pickGenre.js";

// a long import's series: the rest wait for their release check, which asks
// AniList about each anyway
const MOST_AT_ONCE = 100;

export async function fillMissingGenres(userId: number, names: string[]) {
  if (!names.length) return;
  const empty = await prisma.manga.findMany({
    where: {
      userId,
      name: { in: names },
      OR: [{ genre: null }, { genre: "" }],
    },
    select: { id: true, name: true, lightNovel: true },
    take: MOST_AT_ONCE,
  });
  for (const m of empty) {
    try {
      const info = await getSeriesInfo(priceName(m));
      const genre = info ? genreOf(info) : "";
      if (genre)
        await prisma.manga.updateMany({
          where: { id: m.id, OR: [{ genre: null }, { genre: "" }] },
          data: { genre },
        });
    } catch (e) {
      // AniList asked us to slow down: the rest stay empty, as before
      if (isAniListWait(e)) return;
    }
  }
}

// started without waiting: the shelf is saved and answered first. Not in
// tests, which never ask AniList (as novelFinder.ts and sharedMatches.ts)
export function fillGenresLater(userId: number, names: string[]) {
  if (process.env.NODE_ENV === "test") return;
  void fillMissingGenres(userId, names).catch((e: Error) =>
    console.error("Filling genres failed:", e.message),
  );
}
