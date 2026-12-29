// Several series at once: the shelf's Select (delete and move many) and every
// undo (restore one, restore many, put many back where they were).
import { CEILING_MESSAGE, roomOnShelf } from "../../util/shelf/shelfCeiling.js";
import type { Request, Response } from "express";
import { prisma } from "../../config/prisma.js";
import { roomFor } from "../../plan/plan.js";
import { currentIsbn } from "../../prices/trustedBooks.js";
import { body, matchedData, validationResult } from "express-validator";
import { ROW_ID, rejectInvalid } from "../../middlewares/validate.js";
import { sendError } from "../../middlewares/errorHandler.js";
import mangaQueries, { type RestoredManga } from "../../models/mangaQueries.js";
import bookQueries from "../../models/bookQueries.js";
import { saveBookVolumes } from "../../util/shelf/bookVolumeAnswers.js";
import type { Manga } from "../../../generated/prisma/client.js";
import { lookupScannedIsbn, titleVolume } from "../../prices/service.js";
import { withoutEdition } from "../../util/shelf/editionNames.js";
import { editionOfTitle } from "../../prices/stores/match.js";
import { shelfKey } from "../../util/shelf/malEntry.js";
import { titleKey } from "../../util/shelf/titleKey.js";
import { oneAtATime } from "../../util/shelf/oneAtATime.js";
import { onShelfAlready, restoreFields, restoredInput } from "./fields.js";

// the undo for deleting: everything it had comes back, exactly as it was, so the
// name doesn't go through AniList again. It gets a new id
export const restore = [
  ...restoreFields,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const d = matchedData(req);
    const userId = req.session.userId!;
    await oneAtATime(userId, async () => {
      // they may have added it again since deleting it
      if (
        await onShelfAlready(res, userId, d.name, {
          lightNovel: Boolean(d.lightNovel),
        })
      )
        return;
      if (!(await roomOnShelf(userId, 1)))
        return void sendError(res, 400, CEILING_MESSAGE);
      const id = await mangaQueries.restoreManga(userId, restoredInput(req));
      res.status(201).json({ id });
    });
  },
];

// the shelf's Select can pick a whole shelf, so a delete takes this many ids
// (a small request even then). The undo comes back in pieces of 200
// (client/src/store/shelf.ts), well under this
const MOST_DELETED = 10_000;

const MOST_RESTORED = 1000;

// several of their series deleted at once, all or none. Only their own: an id
// that isn't theirs is left alone, whoever it belongs to
export const removeMany = [
  body("ids")
    .isArray({ min: 1, max: MOST_DELETED })
    .withMessage(`Pick between 1 and ${MOST_DELETED} series.`),
  body("ids.*").isInt(ROW_ID).toInt(),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const ids = [...new Set(matchedData(req).ids as number[])];
    const manga = await mangaQueries.deleteManyManga(req.session.userId!, ids);
    // what went, as it was: the undo puts back exactly this
    res.json({ deleted: manga.length, manga });
  },
];

// the shelf's Select: several to Finished, To read or Reading at once
export const moveMany = [
  body("ids")
    .isArray({ min: 1, max: MOST_DELETED })
    .withMessage(`Pick between 1 and ${MOST_DELETED} series.`),
  body("ids.*").isInt(ROW_ID).toInt(),
  body("to").isIn(["finished", "planned", "reading"]),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { to } = matchedData(req);
    const ids = [...new Set(matchedData(req).ids as number[])];
    const userId = req.session.userId!;
    await oneAtATime(userId, async () => {
      // those coming off To read count on a free shelf from now on. (Their
      // undo, placeMany, is never held to it.)
      if (to !== "planned") {
        const starting = await prisma.manga.count({
          where: { userId, id: { in: ids }, planned: true },
        });
        if (starting && !(await roomFor(req, res, "series", starting))) return;
      }
      const was = await mangaQueries.moveManyManga(userId, ids, to);
      // where they were: the undo puts each back there
      res.json({ moved: was.length, was });
    });
  },
];

// that move's undo, sent in pieces: 10,000 places is more than a request holds
const MOST_PLACED = 2000;

export const placeMany = [
  body("places")
    .isArray({ min: 1, max: MOST_PLACED })
    .withMessage(`Between 1 and ${MOST_PLACED} series.`),
  body("places.*.id").isInt(ROW_ID).toInt(),
  body("places.*.status").isBoolean({ strict: true }),
  body("places.*.planned").isBoolean({ strict: true }),
  body("places.*.bookmark")
    .optional({ values: "null" })
    .isInt({ min: 0, max: 100000 })
    .toInt(),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const places = (
      matchedData(req).places as {
        id: number;
        status: boolean;
        planned: boolean;
        bookmark?: number | null;
      }[]
    ).map((p) => ({
      id: p.id,
      status: p.status,
      // never both, as everywhere else
      planned: p.planned && !p.status,
      bookmark: p.bookmark ?? null,
    }));
    const placed = await mangaQueries.placeManyManga(
      req.session.userId!,
      places,
    );
    res.json({ placed });
  },
];

// one series sent to the undo, checked by restore's own rules. Null when it
// doesn't pass them
export async function checkRestored(
  item: unknown,
): Promise<RestoredManga | null> {
  const req = {
    body: item && typeof item === "object" ? item : {},
  } as Request;
  for (const chain of restoreFields) await chain.run(req);
  if (!validationResult(req).isEmpty()) return null;
  return restoredInput(req);
}

// the series that can come back: not already on the shelf (added again since),
// and not twice in the list
export function notOnShelf(
  inputs: RestoredManga[],
  shelf: { id: number; name: string; lightNovel?: boolean }[],
) {
  // each title keyed once, not once per series checked
  const keyOf = (name: string, lightNovel?: boolean) =>
    shelfKey(titleKey(name), Boolean(lightNovel));
  const taken = new Set(shelf.map((m) => keyOf(m.name, m.lightNovel)));
  const fresh: RestoredManga[] = [];
  for (const input of inputs) {
    const key = keyOf(input.name, input.lightNovel);
    if (taken.has(key)) continue;
    fresh.push(input);
    taken.add(key);
  }
  return fresh;
}

// the undo for a Select delete: every series back as it was, in one go
export const restoreMany = [
  body("manga")
    .isArray({ min: 1, max: MOST_RESTORED })
    .withMessage(`Between 1 and ${MOST_RESTORED} series at a time.`),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const userId = req.session.userId!;
    const checked = await Promise.all(
      (req.body.manga as unknown[]).map(checkRestored),
    );
    const inputs = checked.filter((m): m is RestoredManga => m !== null);
    const invalid = checked.length - inputs.length;
    await oneAtATime(userId, async () => {
      const fresh = notOnShelf(
        inputs,
        await mangaQueries.getMangaShelfNames(userId),
      );
      if (!(await roomOnShelf(userId, fresh.length)))
        return void sendError(res, 400, CEILING_MESSAGE);
      // one with books goes in on its own: they're made along with it
      const plain = fresh.filter((m) => !m.books?.length);
      if (plain.length)
        await mangaQueries.addManyManga(userId, plain, { from: "undo" });
      for (const withBooks of fresh.filter((m) => m.books?.length))
        await mangaQueries.restoreManga(userId, withBooks);
      res.json({
        restored: fresh.length,
        alreadyThere: inputs.length - fresh.length,
        invalid,
      });
    });
  },
];

// POST /book-volumes {isbn13, volumes}: what they say a book holds, for an
// edition the app couldn't work out (util/shelf/bookVolumeAnswers.ts). Theirs
// at once, everyone's once three readers agree
export const bookVolumes = [
  body("isbn13")
    .matches(/^97[89]\d{10}$/)
    // an ISBN a trusted book took the place of: the volume as it is now
    .customSanitizer(currentIsbn),
  // (a box set's worth: the page's MOST_IN_A_BOOK, lib/barcode.ts)
  body("volumes").isArray({ min: 1, max: 100 }),
  body("volumes.*").isInt({ min: 1, max: 999 }).toInt(),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const sent = matchedData(req) as { isbn13: string; volumes: number[] };
    await saveBookVolumes(req.session.userId!, sent.isbn13, sent.volumes);
    res.sendStatus(204);
  },
];

// POST /:id/merge {otherId}: the same series on the shelf twice becomes one
// (mangaQueries.mergeManga). Both theirs: the other is checked here, the first
// by requireOwner
// or {otherIds}: several entries of one series ("Vagabond", "Vagabond VIZBIG
// Edition", "Vagabond Definitive Edition") become this one. It then goes by
// the series' own name, and each book keeps its edition
export const merge = [
  body("otherId").optional().isInt(ROW_ID).toInt(),
  body("otherIds").optional().isArray({ min: 1, max: 20 }),
  body("otherIds.*").isInt(ROW_ID).toInt(),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const sent = matchedData(req) as { otherId?: number; otherIds?: number[] };
    const keep = res.locals.manga as Manga;
    const otherIds = [
      ...new Set(sent.otherIds ?? (sent.otherId ? [sent.otherId] : [])),
    ];
    const others = await Promise.all(
      otherIds.map((id) => mangaQueries.getManga(id)),
    );
    const theirs = (m: Manga | null): m is Manga =>
      Boolean(m) && m!.userId === req.session.userId && m!.id !== keep.id;
    if (!others.length || !others.every(theirs)) {
      sendError(res, 404, "That one isn't on your shelf.");
      return;
    }
    // in turn with their other saves: a volume ticked meanwhile is read after
    // it's saved, not written over
    await oneAtATime(req.session.userId!, async () => {
      for (const other of others)
        await mangaQueries.mergeManga(keep.id, other.id);
    });
    // several editions merged: the entry is the series, not one edition of it
    const plainName = withoutEdition(keep.name);
    if (sent.otherIds && plainName !== keep.name)
      await mangaQueries.setName(keep.id, plainName);
    // never holds the answer up, and a catalog that's down changes nothing
    if (sent.otherIds) await putEditionBooksRight(keep.id).catch(() => {});
    res.sendStatus(204);
  },
];

// Books saved as one volume before the app knew their edition (a Definitive
// scanned as "vol. 1"): asked about again, the way a scan asks, and given the
// volumes their edition's line says they hold
async function putEditionBooksRight(mangaId: number) {
  const books = await bookQueries.booksOf(mangaId);
  const wrong = books.filter(
    (b) => b.isbn13 && b.volumes.length === 1 && editionOfTitle(b.title ?? ""),
  );
  for (const book of wrong.slice(0, 20)) {
    const scanned = await lookupScannedIsbn(book.isbn13!).catch(() => null);
    if (!scanned || scanned.volumes.length < 2) continue;
    await bookQueries.setBookVolumes(mangaId, book.id, {
      volumes: scanned.volumes,
      edition: editionOfTitle(book.title ?? "")!.kind,
      // (a title naming its volumes, "16-17-18", says no book number)
      number: scanned.bookNumber ?? titleVolume(book.title ?? ""),
    });
  }
}
