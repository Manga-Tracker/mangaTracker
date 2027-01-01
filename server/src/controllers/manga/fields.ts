// Validation the shelf's routes share: a series' fields for add and edit,
// the exact volumes owned, an undo's restored series, and the check that a
// title isn't on the shelf already.
import type { Request, Response } from "express";
import { body, matchedData } from "express-validator";
import mangaQueries, {
  type MangaInput,
  type RestoredManga,
} from "../../models/mangaQueries.js";
import { onShelfAs } from "../../util/shelf/titleKey.js";
import { ownedVolumes } from "../../util/shelf/ownedList.js";
import { bookFields } from "../../util/shelf/ownedBooks.js";
import { directionMarksOff } from "../../util/directionMarks.js";

// the exact volumes owned, as numbers like 4 or 10.5
export const ownedListFields = (field: string) => [
  body(field).optional().isArray({ max: 999 }),
  body(`${field}.*`)
    .isFloat({ min: 0, max: 999 })
    .withMessage("Volume numbers go from 0 to 999")
    .toFloat(),
];

// The boxes for notes take 450. Two entries' notes put together (a merge, or
// the same notes changed on two devices) can be longer, and must still save,
// edit and come back from an Undo
export const MOST_NOTES = 4000;

// Chapters are saved as whole numbers. A half chapter ("10.5") gets told so,
// with the whole one to use; anything else just that it isn't a number
export const chapterMessage = (value: unknown) => {
  const text = String(value ?? "").trim();
  if (/^\d+\.\d+$/.test(text))
    return `Chapters are whole numbers. Try ${Math.floor(Number(text))}.`;
  // a number, just not one a chapter can be
  if (/^-\d+(\.\d+)?$/.test(text)) return "Chapters start at 0.";
  if (/^\d+$/.test(text)) return "Chapters go up to 100,000.";
  return "Chapter has to be a number.";
};

// ---------- validation shared by add and edit ----------
// a series' name, wherever one is given (also To buy's "add it": toBuy/)
export const nameField = () =>
  body("name")
    // the invisible characters that turn text around ("right-to-left
    // override"): kept, they showed the title scrambled
    .customSanitizer(directionMarksOff)
    .trim()
    .notEmpty()
    .withMessage("Manga title cannot be empty luv <3")
    // short titles are real ("86", "K"), and imports bring them in
    .isLength({ max: 150 })
    .withMessage("Titles can be up to 150 characters long! <3");

export const mangaFields = [
  nameField(),
  body("bookmark")
    .optional({ values: "falsy" })
    .isInt({ min: 0, max: 100000 })
    .withMessage(chapterMessage)
    .toInt(),
  body("status")
    .isBoolean()
    .withMessage("Status is reading or done")
    .toBoolean(),
  // want to read: not started, so no chapter needed
  body("planned").optional().isBoolean().toBoolean(),
  // a light novel rather than a manga
  body("lightNovel").optional().isBoolean().toBoolean(),
  // their place kept by the volume instead of the chapter, and the last
  // volume read
  body("byVolume").optional().isBoolean().toBoolean(),
  body("edition")
    .optional({ values: "falsy" })
    .isString()
    .matches(/^[a-z0-9]{1,20}$/),
  body("readVolume")
    .optional({ values: "falsy" })
    .isInt({ min: 0, max: 999 })
    .withMessage("The volume you've read has to be a whole number, like 12")
    .toInt(),
  // the last volume they own; blank (or 0) means they don't say
  body("volumesOwned")
    .optional({ values: "falsy" })
    .isInt({ min: 0, max: 999 })
    .withMessage("Volumes owned has to be a whole number, like 14")
    .toInt(),
  // or exactly which: One Piece 1 and 4 (util/shelf/ownedList.ts)
  ...ownedListFields("ownedList"),
  body("genre").optional({ values: "falsy" }).trim().isLength({ max: 100 }),
  // stars given on adding it; editing doesn't send them (the details page
  // rates on its own), so it's left alone there
  body("rating")
    .optional({ values: "null" })
    .isInt({ min: 0, max: 5 })
    .withMessage("0 to 5 stars")
    .toInt(),
  body("description")
    .optional({ values: "falsy" })
    .trim()
    .isLength({ max: MOST_NOTES })
    .withMessage(`Notes can be up to ${MOST_NOTES} characters long <3`),
  body("image")
    .optional({ values: "falsy" })
    .trim()
    // a web address only (never ftp: or the like), of a sane length; or the
    // cover of a book they own, by its ISBN (our own cover route, which the
    // cover picker offers: "/api/prices/cover/9781974752584")
    .custom(
      (value: string) => OWN_BOOK_COVER.test(value) || isWebAddress(value),
    )
    .withMessage("Please provide a valid URL")
    .isLength({ max: 1000 })
    .withMessage("Please provide a valid URL"),
];

const OWN_BOOK_COVER = /^\/api\/prices\/cover\/97[89]\d{10}$/;
// http or https, with a host that has a dot in it
const isWebAddress = (value: string) => {
  if (!/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(value)) return false;
  try {
    return Boolean(new URL(value).hostname);
  } catch {
    return false;
  }
};

// answers for anything that would put a title on the shelf twice. Checked in the
// handlers rather than as a validation rule: adding has to check AniList's name for
// it, which is only known after validation, and rules can only answer with a 400
export const onShelfAlready = async (
  res: Response,
  userId: number,
  name: string,
  // an edit can keep its own name; the manga and the light novel can both be there
  {
    exceptId,
    lightNovel = false,
  }: { exceptId?: number; lightNovel?: boolean } = {},
) => {
  const shelf = await mangaQueries.getMangaShelfNames(userId);
  const existing = onShelfAs(name, shelf, exceptId, lightNovel);
  if (!existing) return false;
  // which one, so a barcode scan can mark its volume there instead
  res.status(409).json({
    error: [{ msg: "That's already on your shelf." }],
    id: existing.id,
  });
  return true;
};

// the validated body as the query layer wants it: blanks become null
export const toInput = (req: Request): MangaInput => {
  const d = matchedData(req);
  return {
    name: d.name,
    // to read and finished can't both be true
    status: d.planned ? false : d.status,
    // left alone when the form doesn't say, so editing keeps it on the list
    planned: d.planned === undefined ? undefined : Boolean(d.planned),
    // the same: an edit that doesn't say keeps what it was
    lightNovel: d.lightNovel === undefined ? undefined : Boolean(d.lightNovel),
    bookmark: d.planned ? null : d.bookmark || null,
    // left alone when the form doesn't say
    ...(d.byVolume === undefined ? {} : { byVolume: Boolean(d.byVolume) }),
    ...(d.readVolume === undefined ? {} : { readVolume: d.readVolume || null }),
    ...ownedVolumes(d.volumesOwned, d.ownedList),
    genre: d.genre || null,
    description: d.description || null,
    image: d.image || null,
    ...(d.rating ? { rating: d.rating } : {}),
  };
};

// ---------- handlers ----------

// an edition's books hidden on New one at a time: a line's key and the
// book's number ("vizbig:5", "3in1:12")
export const hiddenBooksFields = [
  body("hiddenBooks").optional().isArray({ max: 500 }),
  body("hiddenBooks.*")
    .isString()
    .matches(/^[a-z0-9-]{1,30}:\d{1,4}$/),
];

// what an undo brings back, checked the same way for one series or many
export const restoreFields = [
  ...mangaFields,
  body("rating").optional({ values: "null" }).isInt({ min: 0, max: 5 }).toInt(),
  body("seenVolume").optional({ values: "null" }).isFloat({ min: 0 }).toFloat(),
  body("seenChapter")
    .optional({ values: "null" })
    .isFloat({ min: 0 })
    .toFloat(),
  body("seenJapanVolume")
    .optional({ values: "null" })
    .isFloat({ min: 0 })
    .toFloat(),
  body("hiddenVolumes").optional().isArray({ max: 500 }),
  body("hiddenVolumes.*").isFloat({ min: 0, max: 100000 }).toFloat(),
  ...hiddenBooksFields,
  body("latestChapter")
    .optional({ values: "null" })
    .isFloat({ min: 0 })
    .toFloat(),
  // ordered and on their way, and its place in the shelf's "Last updated"
  ...ownedListFields("orderedList"),
  body("updatedAt").optional({ values: "null" }).isISO8601().toDate(),
  // the books it had
  ...bookFields("books", 300),
];

export const restoredInput = (req: Request): RestoredManga => {
  const d = matchedData(req);
  return {
    ...toInput(req),
    // validation treats a 0 as blank
    bookmark: d.bookmark ?? (req.body.bookmark === 0 ? 0 : null),
    byVolume: Boolean(d.byVolume),
    readVolume: d.readVolume ?? null,
    edition: d.edition ?? null,
    rating: d.rating ?? null,
    seenVolume: d.seenVolume ?? null,
    seenChapter: d.seenChapter ?? null,
    seenJapanVolume: d.seenJapanVolume ?? null,
    hiddenVolumes: d.hiddenVolumes ?? [],
    hiddenBooks: d.hiddenBooks ?? [],
    latestChapter: d.latestChapter ?? null,
    // (neither is sent by an app from before they were kept)
    ...(d.orderedList ? { orderedList: d.orderedList } : {}),
    ...(d.updatedAt ? { updatedAt: d.updatedAt } : {}),
    ...(d.books?.length ? { books: d.books } : {}),
  };
};
