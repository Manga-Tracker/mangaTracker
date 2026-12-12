// Which deals on a reader's own series come first in the home page's Latest
// deals row: the volume they need next, then others they're missing, the
// biggest discount first, two to a series so one never fills the row. Pure
import { owns } from "../util/shelf/ownedList.js";

const A_SERIES_SHOWS = 2;

// what a reader's series says of where they are in it
export type DealShelfRow = {
  volumesOwned?: number | null;
  ownedList?: number[] | null;
  orderedList?: number[] | null;
  planned?: boolean;
  readVolume?: number | null;
  edition?: string | null;
};
type ShelfDeal = { isbn13: string; volume: number | null; isEdition: boolean };

// the volumes they have or have coming, from the first to the furthest
function placeIn(m: DealShelfRow) {
  const has = (v: number) =>
    owns(m, v) || (m.orderedList ?? []).some((o) => o === v);
  const theirs = [
    ...(m.ownedList?.length
      ? m.ownedList
      : m.volumesOwned
        ? [1, m.volumesOwned]
        : []),
    ...(m.orderedList ?? []),
  ].filter((v) => v >= 1 && Number.isInteger(v));
  const first = theirs.length ? Math.min(...theirs) : 1;
  const furthest = Math.max(0, ...theirs);
  return { has, first, furthest };
}

// the volume to buy next, as Buy next has it (client lib/ownedVolumes.ts
// buyNextOf): on To read the first they're missing, else the one after their
// furthest. Owning none, the one after the last they read; null when unknown
function nextFor(m: DealShelfRow) {
  const { has, first, furthest } = placeIn(m);
  if (m.planned) {
    let next = first;
    while (has(next)) next++;
    return next;
  }
  if (furthest) return furthest + 1;
  return m.readVolume ? m.readVolume + 1 : null;
}

// `deals`: the ones on their series, the biggest discount first, each with
// the series it's of
export function firstDeals<M extends DealShelfRow>(
  deals: { deal: ShelfDeal; manga: M }[],
): string[] {
  const wanted = deals.filter(({ deal, manga }) => {
    if (deal.volume == null) return false;
    // an edition's number says nothing of the volumes in it, so neither it
    // nor a single for someone collecting an edition is known to be wanted
    if (deal.isEdition || manga.edition) return false;
    const { has, first } = placeIn(manga);
    // theirs, or from before their books begin (read some other way)
    return !has(deal.volume) && deal.volume >= first;
  });
  const isNext = ({ deal, manga }: (typeof wanted)[number]) =>
    deal.volume === nextFor(manga);
  const shown = new Map<M, number>();
  return [...wanted.filter(isNext), ...wanted.filter((d) => !isNext(d))]
    .filter(({ manga }) => {
      const count = (shown.get(manga) ?? 0) + 1;
      shown.set(manga, count);
      return count <= A_SERIES_SHOWS;
    })
    .map(({ deal }) => deal.isbn13);
}
