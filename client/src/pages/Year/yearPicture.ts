// The year in manga as one picture to post: the drawing is lib/yearCover.ts
// (the app draws the same one); here, on a browser canvas, in the site's own
// lettering, with their top three series' covers loaded first
import { loadPictureCover, pictureOf } from "../../lib/picture";
import type { YearInManga } from "../../lib/year";
import { COVER_HEIGHT, COVER_WIDTH, drawYearCover } from "../../lib/yearCover";

export async function drawYearPicture(y: YearInManga): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = COVER_WIDTH;
  canvas.height = COVER_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  await Promise.all([
    document.fonts.load("150px Bangers"),
    document.fonts.load('500 40px "IBM Plex Mono"'),
  ]).catch(() => {});
  // the series their title's line names, as the collector card shows them
  const art = y.title.art?.length
    ? y.title.art
    : y.topSeries.map((t) => ({ name: t.name, image: t.image }));
  const covers = (
    await Promise.all(
      art.slice(0, 3).map((s) => loadPictureCover(s.image, 420, s.name)),
    )
  ).filter((c) => c !== null);
  drawYearCover<HTMLImageElement>(ctx, y, covers);
  return pictureOf(canvas);
}
