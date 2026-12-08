// A series' name as a request gives it, for every route that takes one: 2
// letters or more, and up to 300, as long as the tables that save names hold
// (AnimeStops, AnimeFix). Light novel titles run long: Ascendance of a
// Bookworm's Part 1 is 126, which the old cap of 120 refused, so its pages
// never loaded. One rule, so no route refuses a name another one saved
import { body, query } from "express-validator";

export const SERIES_NAME_MAX = 300;

export const seriesNameIn = (where: "query" | "body") =>
  (where === "query" ? query : body)("name")
    .trim()
    .isLength({ min: 2, max: SERIES_NAME_MAX })
    .withMessage("Which series?");
