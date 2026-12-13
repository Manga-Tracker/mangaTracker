// /api/manga/*  the signed-in user's shelf
import { Router } from "express";
import manga from "../controllers/mangaController.js";
import { requireOwner, requireSignIn } from "../middlewares/auth.js";
import { rateLimit } from "../middlewares/rateLimit.js";
import { applyOfflineChanges } from "../offline/offlineChanges.js";

export const mangaRouter = Router();
mangaRouter.use(requireSignIn);

mangaRouter.get("/", manga.list);
mangaRouter.post("/", manga.add);
// the Add page's match: its genre, by the one rule
mangaRouter.post(
  "/genre",
  rateLimit({ max: 120, windowMs: 60_000 }),
  manga.genreFor,
);
mangaRouter.post("/restore", manga.restore);
// the shelf's Select: delete several, and their undo
mangaRouter.post(
  "/delete-many",
  rateLimit({ max: 20, windowMs: 60_000 }),
  manga.removeMany,
);
// pieces of 200: room for a big shelf's undo in one go
mangaRouter.post(
  "/restore-many",
  rateLimit({ max: 60, windowMs: 60_000 }),
  manga.restoreMany,
);
// Select's Move to, and its undo
mangaRouter.post(
  "/move-many",
  rateLimit({ max: 30, windowMs: 60_000 }),
  manga.moveMany,
);
mangaRouter.post(
  "/place-many",
  rateLimit({ max: 30, windowMs: 60_000 }),
  manga.placeMany,
);
// (pieces of 50: a list of thousands sends many in a minute, and the page
// waits and carries on if it's ever asked to slow down)
mangaRouter.post(
  "/import",
  rateLimit({ max: 300, windowMs: 60_000 }),
  manga.importList,
);
// the book import's matches, shared by everyone's imports
mangaRouter.post(
  "/import/matches",
  rateLimit({ max: 30, windowMs: 60_000 }),
  manga.knownImportMatches,
);
mangaRouter.post(
  "/import/matches/found",
  rateLimit({ max: 30, windowMs: 60_000 }),
  manga.tellImportMatches,
);
// a series picked by hand for a title: theirs, and a vote toward sharing it
mangaRouter.post(
  "/import/picks",
  rateLimit({ max: 60, windowMs: 60_000 }),
  manga.pickImportMatch,
);
// these come before "/:id" so their names aren't read as an id
// the shelf's saved release answers, at once (before /:id, which would take it)
mangaRouter.get("/releases/saved", manga.savedReleases);
// every book behind the shelf's owned volumes, for the backup
mangaRouter.get("/books", manga.allBooks);
mangaRouter.get("/match", manga.match);
// what they say a book holds, when the app can't work it out
mangaRouter.post("/book-volumes", manga.bookVolumes);
// changes made on the app with no connection, sent once it's back
mangaRouter.post(
  "/offline-changes",
  rateLimit({ max: 60, windowMs: 60_000 }),
  applyOfflineChanges,
);

// requireOwner: the manga exists and belongs to whoever is signed in
mangaRouter.get("/:id", requireOwner, manga.detail);
mangaRouter.get("/:id/releases", requireOwner, manga.releases);
mangaRouter.put("/:id", requireOwner, manga.update);
mangaRouter.delete("/:id", requireOwner, manga.remove);
// the same series on the shelf twice: this one takes the other's place
mangaRouter.post("/:id/merge", requireOwner, manga.merge);
mangaRouter.patch("/:id/status", requireOwner, manga.setStatus);
mangaRouter.patch("/:id/planned", requireOwner, manga.setPlanned);
mangaRouter.patch("/:id/rating", requireOwner, manga.setRating);
mangaRouter.patch("/:id/bookmark", requireOwner, manga.setBookmark);
mangaRouter.patch("/:id/reading", requireOwner, manga.setReading);
mangaRouter.delete(
  "/:id/finished-volume",
  requireOwner,
  manga.forgetFinishedVolume,
);
mangaRouter.patch("/:id/seen", requireOwner, manga.setSeen);
mangaRouter.patch("/:id/notes", requireOwner, manga.setNotes);
// covers the shelf finds for series that came in without one
mangaRouter.patch(
  "/:id/image",
  rateLimit({ max: 60, windowMs: 60_000 }),
  requireOwner,
  manga.setImage,
);
mangaRouter.put("/:id/owned", requireOwner, manga.setOwned);
mangaRouter.patch("/:id/owned", requireOwner, manga.changeOwned);
mangaRouter.put("/:id/ordered", requireOwner, manga.setOrdered);
// the books behind the owned volumes
mangaRouter.get("/:id/books", requireOwner, manga.books);
mangaRouter.post("/:id/books", requireOwner, manga.addBooks);
mangaRouter.patch("/:id/books/:bookId", requireOwner, manga.setPurchase);
mangaRouter.delete("/:id/books/:bookId", requireOwner, manga.removeBook);
