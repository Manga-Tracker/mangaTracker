// Bringing a list in: the import itself, finding a title on the shelf, and the
// import matches readers share so the next import of the same title is quicker.
import { sendError } from "../../middlewares/errorHandler.js";
import { CEILING_MESSAGE, roomOnShelf } from "../../util/shelf/shelfCeiling.js";
import { IMPORTABLE_COVER } from "../../prices/coverHosts.js";
import { noteImportedBooks } from "../../prices/readerBooks.js";
import type { Request, Response } from "express";
import { body, matchedData, query } from "express-validator";
import { ROW_ID, rejectInvalid } from "../../middlewares/validate.js";
import mangaQueries from "../../models/mangaQueries.js";
import { getListingsByMalIds } from "../../prices/sources/anilist.js";
import { findOnShelf } from "../../prices/service.js";
import { isNovelName, priceName } from "../../prices/lightNovel.js";
import {
  entryIsLightNovel,
  namesOf,
  shelfKey,
  toMangaInput,
  ownsWholeSeries,
  backupFill,
  type MalEntry,
} from "../../util/shelf/malEntry.js";
import { titleKey } from "../../util/shelf/titleKey.js";
import { fillGenresLater } from "../../util/shelf/fillGenres.js";
import { oneAtATime } from "../../util/shelf/oneAtATime.js";
import { knownMatches, tellMatches } from "../../util/shelf/sharedMatches.js";
import { savePick } from "../../util/shelf/importPicks.js";
import { ownedListFields } from "./fields.js";
import { bookFields } from "../../util/shelf/ownedBooks.js";
import bookQueries, { type BookInput } from "../../models/bookQueries.js";
import { ownedVolumes } from "../../util/shelf/ownedList.js";
import { ownedSet } from "../../collector/shelfMath.js";
import { directionMarksOff } from "../../util/directionMarks.js";

// a piece of a MyAnimeList export. The page sends one piece at a time so a long
// list can show progress and stop safely: anything already here is skipped, so
// trying again after a failure can't add it twice
const IMPORT_PIECE = 50;

export const importList = [
  body("entries").isArray({ min: 1, max: IMPORT_PIECE }),
  body("entries.*.malId").optional().isInt(ROW_ID).toInt(),
  body("entries.*.title")
    .isString()
    // no "right-to-left override" and its kin: they scramble the title
    .customSanitizer(directionMarksOff)
    .trim()
    .isLength({ min: 1, max: 300 }),
  body("entries.*.finished").isBoolean().toBoolean(),
  body("entries.*.readingUnknown").optional().isBoolean().toBoolean(),
  body("entries.*.chapters").isInt({ min: 0, max: 100000 }).toInt(),
  body("entries.*.readVolumes").isInt({ min: 0, max: 999 }).toInt(),
  body("entries.*.ownedVolumes").isInt({ min: 0, max: 999 }).toInt(),
  // which ones exactly, when a book app's export says (One Piece 1 and 4)
  ...ownedListFields("entries.*.ownedList"),
  body("entries.*.score").isInt({ min: 0, max: 10 }).toInt(),
  body("entries.*.comments").optional().isString(),
  body("entries.*.planned").optional().isBoolean().toBoolean(),
  body("entries.*.lightNovel").optional().isBoolean().toBoolean(),
  body("entries.*.restore").optional().isBoolean().toBoolean(),
  body("entries.*.ownedFromFile").optional().isBoolean().toBoolean(),
  // when it was last changed where it came from (checked again in malEntry.ts)
  body("entries.*.updatedAt").optional().isISO8601(),
  body("entries.*.byVolume").optional().isBoolean().toBoolean(),
  body("entries.*.edition")
    .optional()
    .matches(/^[a-z0-9]{1,20}$/),
  ...bookFields("entries.*.books", 300),
  body("entries.*.genre").optional().isString().trim().isLength({ max: 100 }),
  body("entries.*.otherNames").optional().isArray({ max: 12 }),
  body("entries.*.otherNames.*").isString().trim().isLength({ max: 300 }),
  // only the catalogs' own image servers (prices/coverHosts.ts), so an
  // import can't point covers anywhere else
  body("entries.*.cover")
    .optional()
    .isURL({ protocols: ["https"], require_protocol: true })
    .matches(IMPORTABLE_COVER),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const userId = req.session.userId!;
    const entries: MalEntry[] = matchedData(req).entries;
    // AniList first: it's slow, and nothing else of theirs waits for it
    const listings = await getListingsByMalIds(
      entries.flatMap((e) => (e.malId ? [e.malId] : [])),
    );
    await oneAtATime(userId, async () => {
      const shelf = await mangaQueries.getShelf(userId);
      // already there: the same name in the same format, or with the same AniList
      // cover. Light novels imported before the format was kept are saved as
      // manga, and the cover is what gives them away, so trying again can't add
      // them twice while the manga of the same name can still come in
      const onShelf = new Map<string, typeof shelf>();
      for (const m of shelf) {
        const key = titleKey(m.name);
        onShelf.set(key, [...(onShelf.get(key) ?? []), m]);
      }
      // within this import the manga and the light novel of a series both come in
      const taken = new Set<string>();

      const inputs = [];
      let alreadyThere = 0;
      let noCover = 0;
      // already there, but the import owns volumes the shelf doesn't: those
      // are added (never taken away), so a new purchase can be imported
      const merges = new Map<
        number,
        { volumesOwned: number | null; ownedList: number[] }
      >();
      // a backup's chapter, status, rating and notes, where the shelf lacks them
      const fills = new Map<
        number,
        NonNullable<ReturnType<typeof backupFill>>
      >();
      // each series' books, saved once its volumes are (bookQueries.addBooks)
      const books = new Map<number, BookInput[]>();
      const newBooks: {
        name: string;
        lightNovel: boolean;
        books: BookInput[];
      }[] = [];
      // new series that are complete sets (malEntry ownsWholeSeries)
      const completeNames: { name: string; lightNovel: boolean }[] = [];
      for (const entry of entries) {
        const listing = (entry.malId && listings.get(entry.malId)) || null;
        const names = namesOf(entry, listing);
        const lightNovel = entryIsLightNovel(entry, listing);
        const cover = listing?.cover ?? entry.cover ?? null;
        const keys = names.map((name) => shelfKey(name, lightNovel));
        const existing = names
          .flatMap((name) => onShelf.get(name) ?? [])
          .find(
            (m) =>
              Boolean(m.lightNovel) === lightNovel ||
              (cover && m.image === cover),
          );
        if (existing || keys.some((key) => taken.has(key))) {
          alreadyThere++;
          if (existing) {
            const had = merges.get(existing.id) ?? {
              volumesOwned: existing.volumesOwned,
              ownedList: existing.ownedList,
            };
            const before = [...ownedSet(had)];
            const incoming = ownedSet({
              volumesOwned: entry.ownedVolumes || null,
              ownedList: entry.ownedList ?? [],
            });
            const all = [...new Set([...before, ...incoming])];
            if (all.length > before.length)
              merges.set(existing.id, ownedVolumes(null, all));
            if (entry.books?.length) books.set(existing.id, entry.books);
            const fill = entry.restore ? backupFill(entry, existing) : null;
            if (fill) fills.set(existing.id, fill);
          }
          continue;
        }
        keys.forEach((key) => taken.add(key));
        const input = toMangaInput(entry, listing);
        // every volume of an ended series, and nothing said about reading:
        // the last page asks whether to mark these finished
        if (ownsWholeSeries(entry, listing))
          completeNames.push({
            name: input.name.slice(0, 150),
            lightNovel: Boolean(input.lightNovel),
          });
        // the shelf's titles stop at 150 characters
        inputs.push({ ...input, name: input.name.slice(0, 150) });
        if (entry.books?.length)
          newBooks.push({
            name: input.name.slice(0, 150),
            lightNovel: Boolean(input.lightNovel),
            books: entry.books,
          });
        if (!input.image) noCover++;
      }
      if (inputs.length && !(await roomOnShelf(userId, inputs.length)))
        return void sendError(res, 400, CEILING_MESSAGE);
      if (inputs.length) {
        await mangaQueries.addManyManga(userId, inputs, { from: "import" });
        // the ones the list gave no genre (a book app's export): AniList's
        fillGenresLater(
          userId,
          inputs.filter((i) => !i.genre).map((i) => i.name),
        );
      }
      // the new ones have ids now: their books and the complete sets go by
      // name
      const completeSets: number[] = [];
      if (newBooks.length || completeNames.length) {
        const now = await mangaQueries.getMangaShelfNames(userId);
        const made = (n: { name: string; lightNovel: boolean }) =>
          now.find(
            (m) => m.name === n.name && Boolean(m.lightNovel) === n.lightNovel,
          );
        for (const fresh of newBooks) {
          const found = made(fresh);
          if (found) books.set(found.id, fresh.books);
        }
        for (const set of completeNames) {
          const found = made(set);
          if (found) completeSets.push(found.id);
        }
      }
      for (const [id, owned] of merges)
        await mangaQueries.setVolumesOwned(id, owned);
      for (const [id, fill] of fills)
        await mangaQueries.fillFromBackup(id, fill);
      // after the volumes: a book shows only where its volumes are owned
      for (const [id, list] of books)
        await bookQueries.addBooks(id, list, { imported: true });
      // what their books' ISBNs say, toward readers agreeing on them
      // (prices/readerBooks.ts); after the answer, never holding it up
      void noteImportedBooks(userId, books);
      res.json({
        added: inputs.length,
        alreadyThere,
        // of those already there, how many got volumes they didn't have
        volumesAdded: new Set([...merges.keys(), ...fills.keys()]).size,
        noCover,
        // new series that are complete sets, for "Mark them finished"
        completeSets,
      });
    });
  },
];

// is this series on the shelf? For the volume page's shelf button
// `also`: another name the series goes by. A price page knows a series by
// AniList's name ("Dragon Ball") and by its catalog's ("Dragon Ball Z"), and
// a scan may have put it on the shelf under either
export const match = [
  query("series").trim().isLength({ min: 2, max: 150 }),
  query("also").optional().trim().isLength({ min: 2, max: 150 }),
  rejectInvalid,
  async (req: Request, res: Response) => {
    // the series asked about is the manga's or, named "… Light Novel", the
    // novel's: each only finds itself on the shelf
    const series: string = matchedData(req).series;
    const manga = (await mangaQueries.getShelf(req.session.userId!))
      .filter((m) => Boolean(m.lightNovel) === isNovelName(series))
      .map((m) => ({ ...m, shelfName: m.name, name: priceName(m) }));
    const also: string | undefined = matchedData(req).also;
    const found =
      (await findOnShelf(manga, series)) ??
      (also && also !== series ? await findOnShelf(manga, also) : null);

    res.json(
      found && {
        id: found.id,
        name: found.shelfName,
        bookmark: found.bookmark,
        byVolume: found.byVolume,
        readVolume: found.readVolume,
        status: found.status,
        planned: found.planned,
        volumesOwned: found.volumesOwned,
        ownedList: found.ownedList,
        orderedList: found.orderedList,
      },
    );
  },
];

// ---------- the book import's shared matches (util/shelf/sharedMatches.ts) ----------

const MAX_SEARCHES = 500;

const searchFields = (list: string) => [
  body(list).isArray({ min: 1, max: MAX_SEARCHES }),
  body(`${list}.*.name`).isString().trim().isLength({ min: 1, max: 200 }),
  body(`${list}.*.lightNovel`).isBoolean({ strict: true }),
  body(`${list}.*.exactOnly`).isBoolean({ strict: true }),
];

// before matching: which of these titles everyone's imports already know
export const knownImportMatches = [
  ...searchFields("searches"),
  rejectInvalid,
  async (req: Request, res: Response) => {
    res.json({
      matches: await knownMatches(
        matchedData(req).searches,
        req.session.userId,
      ),
    });
  },
];

// after: the matches this import found, checked before anyone else gets them
export const tellImportMatches = [
  ...searchFields("matches"),
  body("matches.*.anilistId").isInt(ROW_ID).toInt(),
  rejectInvalid,
  async (req: Request, res: Response) => {
    await tellMatches(matchedData(req).matches);
    res.status(202).json({ ok: true });
  },
];

// a series they picked by hand for one of their titles (Edit), or null when
// they undid it: theirs from now on, and a vote toward sharing it
// (util/shelf/importPicks.ts)
export const pickImportMatch = [
  body("search.name").isString().trim().isLength({ min: 1, max: 200 }),
  body("search.lightNovel").isBoolean({ strict: true }),
  body("search.exactOnly").isBoolean({ strict: true }),
  body("match").optional({ values: "null" }).isObject(),
  body("match.anilistId").optional().isInt(ROW_ID).toInt(),
  body("match.malId").optional({ values: "null" }).isInt(ROW_ID).toInt(),
  body("match.name")
    .optional()
    .isString()
    .trim()
    .isLength({ min: 1, max: 300 }),
  body("match.cover")
    .optional({ values: "null" })
    .isURL({ protocols: ["https"], require_protocol: true }),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { search, match } = matchedData(req);
    const picked =
      match?.anilistId && match.name
        ? {
            anilistId: match.anilistId,
            malId: match.malId ?? null,
            name: match.name,
            cover: match.cover ?? null,
          }
        : null;
    await savePick(req.session.userId!, search, picked);
    res.status(204).end();
  },
];
