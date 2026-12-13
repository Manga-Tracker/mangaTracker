// The shelf: the manga each user tracks.
import { prisma } from "../config/prisma.js";
import type { Manga, Prisma } from "../../generated/prisma/client.js";
import { ownedVolumes } from "../util/shelf/ownedList.js";
import { ownedSet } from "../collector/shelfMath.js";

// the fields a user can set when adding or editing a manga
export type MangaInput = {
  name: string;
  genre?: string | null;
  description?: string | null;
  image?: string | null;
  status: boolean;
  planned?: boolean;
  lightNovel?: boolean;
  bookmark?: number | null;
  // their place kept by the volume, and the last volume read
  byVolume?: boolean;
  readVolume?: number | null;
  // the edition they collect; null is single volumes
  edition?: string | null;
  volumesOwned?: number | null;
  // the exact volumes, when not a run from 1 (util/shelf/ownedList.ts)
  ownedList?: number[];
  rating?: number | null;
  // only imports set it: a finished series' last chapter, from AniList. Release
  // checks keep it up to date after that
  latestChapter?: number | null;
  // only imports set it: when it was last changed where it came from. Left
  // out, a new series gets now
  updatedAt?: Date;
};

// one user's shelf, the series they changed last first ("Last updated", the
// shelf's own order); ones never changed since they were added, newest first
export const getShelf = (userId: number): Promise<Manga[]> =>
  prisma.manga.findMany({
    where: { userId },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
  });

// goes in the data of every change the reader makes to a series, so it moves
// to the top of "Last updated". Left out of what the site does on its own (a
// release check, a cover filled in) and of hiding a card on the New tab
const changedNow = () => ({ updatedAt: new Date() });

// A box set none of whose volumes they own any more was taken off whole:
// it's let go for good. One they still own some of is kept (hidden from
// every list, bookQueries.ts isShown), so ticking those back brings the box
// back. Omnibus and deluxe books are always kept. Run by every save that
// can take volumes off (setVolumesOwned, updateManga, bookQueries.ts
// removeBook), in the same transaction
export async function dropEmptyBoxSets(
  tx: Prisma.TransactionClient,
  id: number,
) {
  const manga = await tx.manga.findUnique({
    where: { id },
    select: {
      volumesOwned: true,
      ownedList: true,
      books: {
        where: { edition: "boxset" },
        select: { id: true, volumes: true },
      },
    },
  });
  if (!manga) return;
  const owned = ownedSet(manga);
  const gone = manga.books
    .filter((box) => !box.volumes.some((v) => owned.has(v)))
    .map((box) => box.id);
  if (gone.length)
    await tx.ownedBook.deleteMany({ where: { id: { in: gone } } });
}

export const getManga = (id: number): Promise<Manga | null> =>
  prisma.manga.findUnique({ where: { id } });

export async function addManga(userId: number, input: MangaInput) {
  const { id } = await prisma.manga.create({
    data: {
      ...input,
      bookmark: input.bookmark ?? 0,
      // a light novel is read by the volume unless they say otherwise
      byVolume: input.byVolume ?? Boolean(input.lightNovel),
      userId,
    },
    select: { id: true },
  });
  return id;
}

// just enough to tell whether a title is already on someone's shelf
export const getMangaShelfNames = (userId: number) =>
  prisma.manga.findMany({
    where: { userId },
    select: { id: true, name: true, lightNovel: true },
  });

export type RestoredManga = MangaInput & {
  rating: number | null;
  seenVolume: number | null;
  seenChapter: number | null;
  seenJapanVolume: number | null;
  hiddenVolumes: number[];
  hiddenBooks: string[];
  latestChapter: number | null;
  orderedList?: number[];
  updatedAt?: Date;
  // the books behind its volumes, as they were (models/bookQueries.ts)
  books?: {
    isbn13?: string | null;
    edition: string;
    number?: number | null;
    title?: string | null;
    volumes: number[];
    paidCents?: number | null;
    boughtOn?: string | null;
    lentTo?: string | null;
    lentOn?: Date | null;
    createdAt?: Date | null;
  }[];
};

export async function restoreManga(
  userId: number,
  { books, ...input }: RestoredManga,
) {
  const { id } = await prisma.manga.create({
    data: {
      ...input,
      userId,
      ...(books?.length
        ? {
            books: {
              create: books.map((b) => ({
                ...b,
                boughtOn: b.boughtOn ? new Date(b.boughtOn) : null,
              })),
            },
          }
        : {}),
    },
    select: { id: true },
  });
  // brought back, not new: nothing for its history (shelf_events)
  await prisma.shelfEvent.deleteMany({ where: { mangaId: id, kind: "added" } });
  return id;
}

// new ones from an import, or a Select's undo (RestoredManga is a MangaInput
// with more kept). The database writes "added" in their history
// (shelf_events); an import says "imported" instead, so a year in manga
// doesn't count a library brought over as bought that year, and an undo
// writes nothing, since nothing new came. One transaction: its rows all
// carry the same time
export const addManyManga = (
  userId: number,
  inputs: MangaInput[],
  { from = "added" }: { from?: "added" | "import" | "undo" } = {},
) =>
  prisma.$transaction(async (tx) => {
    const made = await tx.manga.createMany({
      data: inputs.map((input) => ({ ...input, userId })),
    });
    if (from === "import")
      await tx.$executeRaw`UPDATE shelf_events SET kind = 'imported'
        WHERE user_id = ${userId} AND kind = 'added' AND at = now()`;
    if (from === "undo")
      await tx.$executeRaw`DELETE FROM shelf_events
        WHERE user_id = ${userId} AND kind = 'added' AND at = now()`;
    return made;
  });

// an edit leaves the bookmark and genre alone when the form sends none
export async function updateManga(id: number, input: MangaInput) {
  const { bookmark, genre, ...rest } = input;
  await prisma.$transaction(async (tx) => {
    await tx.manga.update({
      where: { id },
      data: {
        ...rest,
        ...(bookmark ? { bookmark } : {}),
        ...(genre ? { genre } : {}),
        ...changedNow(),
      },
    });
    await dropEmptyBoxSets(tx, id);
  });
}

// what release checks saved for it: latest chapter, what's been seen and hidden
export const clearReleaseMarks = (id: number) =>
  prisma.manga.update({
    where: { id },
    data: {
      latestChapter: null,
      seenVolume: null,
      seenChapter: null,
      seenJapanVolume: null,
      hiddenVolumes: [],
      hiddenBooks: [],
    },
  });

// finishing one, or picking it back up, takes it off the To read list.
// Picking it back up (the undo of "Mark as finished" too) ends any question
// about the volume they'd finished: it was asked about the series' last
// volume, which they haven't read after all
export const setStatus = (id: number, status: boolean) =>
  prisma.manga.update({
    where: { id },
    data: {
      status,
      planned: false,
      ...(status ? {} : { readVolumeAt: null }),
      ...changedNow(),
    },
  });

// on or off the To read list; starting it puts them at chapter 1
export const setPlanned = (id: number, planned: boolean) =>
  prisma.manga.update({
    where: { id },
    data: {
      ...(planned ? { planned, status: false } : { planned, bookmark: 1 }),
      ...changedNow(),
    },
  });

// finished and To read in one go (a change made offline): as setStatus and
// setPlanned do it. Off To read and onto Reading starts at chapter 1, unless
// it's past that already
export const setShelfState = (
  manga: {
    id: number;
    status: boolean;
    planned: boolean;
    bookmark: number | null;
  },
  to: { status: boolean; planned: boolean },
) =>
  prisma.manga.update({
    where: { id: manga.id },
    data: {
      status: to.status,
      planned: to.planned,
      ...(manga.status && !to.status ? { readVolumeAt: null } : {}),
      ...(manga.planned && !to.planned && !to.status
        ? { bookmark: Math.max(manga.bookmark ?? 0, 1) }
        : {}),
      ...changedNow(),
    },
  });

export const setRating = (id: number, rating: number) =>
  prisma.manga.update({ where: { id }, data: { rating, ...changedNow() } });

export const setNotes = (id: number, description: string | null) =>
  prisma.manga.update({
    where: { id },
    data: { description, ...changedNow() },
  });

// a cover found for it after an import (the shelf fills them in)
// its name put right by the app (an edition's words taken off after a
// merge): the reader's own change, since they asked for the merge
export const setName = (id: number, name: string) =>
  prisma.manga.update({ where: { id }, data: { name, ...changedNow() } });

export const setImage = (id: number, image: string) =>
  prisma.manga.update({ where: { id }, data: { image } });

export const setLatestChapter = (id: number, latestChapter: number) =>
  prisma.manga.update({ where: { id }, data: { latestChapter } });

export const setBookmark = (id: number, bookmark: number) =>
  prisma.manga.update({ where: { id }, data: { bookmark, ...changedNow() } });

// which way they keep their place, and the volume they've read up to.
// `manga` is the series as it stands: going back a volume ends any question
// about the one they'd finished
export const setReading = (
  manga: { id: number; readVolume: number | null },
  data: {
    byVolume?: boolean;
    readVolume?: number | null;
    edition?: string | null;
  },
) => {
  const before = manga.readVolume ?? 0;
  const after = data.readVolume === undefined ? before : (data.readVolume ?? 0);
  return prisma.manga.update({
    where: { id: manga.id },
    data: {
      ...data,
      ...(after < before ? { readVolumeAt: null } : {}),
      ...changedNow(),
    },
  });
};

// they closed the question about the volume they just finished
export const forgetFinishedVolume = (id: number) =>
  prisma.manga.update({ where: { id }, data: { readVolumeAt: null } });

// the page starts asking about the volume they've just finished, and the
// account remembers it was asked (it's asked rarely)
export const startAskingAboutVolume = (id: number, userId: number, now: Date) =>
  prisma.$transaction([
    prisma.manga.update({ where: { id }, data: { readVolumeAt: now } }),
    prisma.user.update({ where: { id: userId }, data: { rateAskedAt: now } }),
  ]);

const SEEN_FIELD = {
  volume: "seenVolume",
  chapter: "seenChapter",
  japan: "seenJapanVolume",
} as const;

export const setSeen = (
  id: number,
  kind: keyof typeof SEEN_FIELD,
  number: number | null,
  hiddenVolumes?: number[],
  // an edition's books hidden one at a time ("vizbig:5")
  hiddenBooks?: string[],
) =>
  prisma.manga.update({
    where: { id },
    data: {
      [SEEN_FIELD[kind]]: number,
      ...(hiddenVolumes ? { hiddenVolumes } : {}),
      ...(hiddenBooks ? { hiddenBooks } : {}),
    },
  });

// how many volumes someone owns; null clears it. Returns the new value
// what they own: "up to" a volume, or the exact list (util/shelf/ownedList.ts)
export const setVolumesOwned = (
  id: number,
  owned: { volumesOwned: number | null; ownedList: number[] },
) =>
  prisma.$transaction(async (tx) => {
    const now = await tx.manga.update({
      where: { id },
      data: { ...owned, ...changedNow() },
      select: { volumesOwned: true, ownedList: true },
    });
    await dropEmptyBoxSets(tx, id);
    return now;
  });

// the volumes ordered and on their way (the database drops any owned)
export const setOrdered = (id: number, orderedList: number[]) =>
  prisma.manga.update({
    where: { id },
    data: { orderedList },
    select: { orderedList: true },
  });

// a backup read back in (the import's `restore`): what the shelf entry lacks
export const fillFromBackup = (
  id: number,
  data: {
    bookmark?: number;
    readVolume?: number;
    status?: boolean;
    planned?: boolean;
    rating?: number;
    description?: string;
  },
) =>
  prisma.manga.update({
    where: { id },
    data: { ...data, ...changedNow() },
    select: { id: true },
  });

// two entries of one series on a shelf become one: `keep` gets everything the
// other had that it lacks (every volume either owns, the further chapter and
// "seen" marks, a rating, cover, genre and notes it didn't have), then the
// other goes. One transaction, so it's both or neither
export async function mergeManga(keep: number, other: number) {
  return prisma.$transaction(async (tx) => {
    const [a, b] = await Promise.all([
      tx.manga.findUniqueOrThrow({ where: { id: keep } }),
      tx.manga.findUniqueOrThrow({ where: { id: other } }),
    ]);
    const owned = ownedVolumes(null, [...ownedSet(a), ...ownedSet(b)]);
    const most = (x: number | null, y: number | null) =>
      x == null ? y : y == null ? x : Math.max(x, y);
    const notes = [a.description, b.description]
      .map((d) => d?.trim())
      .filter((d, i, all): d is string => Boolean(d) && all.indexOf(d) === i)
      .join("\n");
    await tx.manga.update({
      where: { id: keep },
      data: {
        ...owned,
        // (the database takes off any that are owned now)
        orderedList: [...new Set([...a.orderedList, ...b.orderedList])].sort(
          (x, y) => x - y,
        ),
        bookmark: most(a.bookmark, b.bookmark),
        readVolume: most(a.readVolume, b.readVolume),
        // the edition collected, and tracking by the volume, from either
        edition: a.edition ?? b.edition,
        byVolume: a.byVolume || b.byVolume,
        rating: a.rating || b.rating,
        image: a.image || b.image,
        genre: a.genre || b.genre,
        description: notes || null,
        // finished in either is finished; on To read only if both were
        status: a.status || b.status,
        planned: a.planned && b.planned && !(a.status || b.status),
        seenVolume: most(a.seenVolume, b.seenVolume),
        seenChapter: most(a.seenChapter, b.seenChapter),
        seenJapanVolume: most(a.seenJapanVolume, b.seenJapanVolume),
        hiddenVolumes: [...new Set([...a.hiddenVolumes, ...b.hiddenVolumes])],
        hiddenBooks: [...new Set([...a.hiddenBooks, ...b.hiddenBooks])],
        latestChapter: most(a.latestChapter, b.latestChapter),
        // the reader merged them: that's a change of theirs
        ...changedNow(),
      },
    });
    // its books come along
    await tx.ownedBook.updateMany({
      where: { mangaId: other },
      data: { mangaId: keep },
    });
    await tx.manga.delete({ where: { id: other } });
  });
}

export const deleteManga = (id: number) =>
  prisma.manga.delete({ where: { id } });

// only theirs: an id that belongs to someone else matches nothing. Read and
// deleted in one transaction, so it's all or none, and what comes back is
// exactly what went (for its undo)
export const deleteManyManga = async (userId: number, ids: number[]) => {
  const where = { userId, id: { in: ids } };
  const [rows] = await prisma.$transaction([
    // with their books: the undo puts those back too
    prisma.manga.findMany({ where, include: { books: true } }),
    prisma.manga.deleteMany({ where }),
  ]);
  return rows;
};

// the shelf's Select: where each series was, for the undo
export type ShelfPlace = {
  id: number;
  status: boolean;
  planned: boolean;
  bookmark: number | null;
};
export type ShelfMove = "finished" | "planned" | "reading";

// several moved at once, as their own buttons would: finishing takes it off To
// read, To read unfinishes it, and Reading takes it off both (one that hadn't
// started is put at chapter 1). Says where each was
export const moveManyManga = async (
  userId: number,
  ids: number[],
  to: ShelfMove,
) => {
  const where = { userId, id: { in: ids } };
  const select = { id: true, status: true, planned: true, bookmark: true };
  const moves =
    to === "finished"
      ? [
          prisma.manga.updateMany({
            where,
            data: { status: true, planned: false, ...changedNow() },
          }),
        ]
      : to === "planned"
        ? [
            prisma.manga.updateMany({
              where,
              data: { planned: true, status: false, ...changedNow() },
            }),
          ]
        : [
            prisma.manga.updateMany({
              where: { ...where, planned: true, bookmark: null },
              data: { bookmark: 1 },
            }),
            prisma.manga.updateMany({
              where,
              data: { status: false, planned: false, ...changedNow() },
            }),
          ];
  const [rows] = await prisma.$transaction([
    prisma.manga.findMany({ where, select }),
    ...moves,
  ]);
  return rows as ShelfPlace[];
};

// the undo: each back where it was. Series that were in the same place go
// back together, so a whole shelf is a handful of updates
export const placeManyManga = async (userId: number, places: ShelfPlace[]) => {
  const groups = new Map<string, ShelfPlace[]>();
  for (const p of places) {
    const key = `${p.status}|${p.planned}|${p.bookmark}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const results = await prisma.$transaction(
    [...groups.values()].map((group) =>
      prisma.manga.updateMany({
        where: { userId, id: { in: group.map((p) => p.id) } },
        data: {
          status: group[0]!.status,
          planned: group[0]!.planned,
          bookmark: group[0]!.bookmark,
        },
      }),
    ),
  );
  return results.reduce((sum, r) => sum + r.count, 0);
};

export default {
  setImage,
  moveManyManga,
  placeManyManga,
  setNotes,
  getShelf,
  setName,
  getMangaShelfNames,
  getManga,
  addManga,
  mergeManga,
  restoreManga,
  setLatestChapter,
  updateManga,
  clearReleaseMarks,
  setStatus,
  setPlanned,
  setShelfState,
  setRating,
  addManyManga,
  setBookmark,
  setReading,
  forgetFinishedVolume,
  startAskingAboutVolume,
  setSeen,
  setVolumesOwned,
  setOrdered,
  fillFromBackup,
  deleteManga,
  deleteManyManga,
};
