// /api/after-anime/*  "Where does the anime leave off?" Public to read and
// to suggest a correction; reviewing the corrections is for the site's owner
// (ADMIN_USERNAME).
import { countryOf } from "../models/priceQueries.js";
import type { Request, Response } from "express";
import { body, matchedData, param, query } from "express-validator";
import { seriesNameIn } from "../middlewares/seriesName.js";
import { AppError, NotFoundError } from "../errors/AppError.js";
import { noteDecision, requireModerator } from "../middlewares/ownerOfSite.js";
import { ROW_ID, rejectInvalid } from "../middlewares/validate.js";
import {
  getAfterAnime,
  getAfterAnimeIndex,
} from "../prices/afterAnime/afterAnime.js";
import {
  decideFix,
  fixesToReview,
  suggestFix,
} from "../prices/afterAnime/fixStore.js";
import { buyOffers } from "../prices/afterAnime/buyBox.js";
import { isCrawler } from "../prices/crawlers.js";

const CACHE_10_MIN = "public, max-age=600";

const seriesName = [seriesNameIn("query"), rejectInvalid];

// GET /?name=  a series' seasons and where each leaves the manga
const show = [
  ...seriesName,
  async (req: Request, res: Response) => {
    const mayAsk = !isCrawler(req.get("user-agent"));
    const country = countryOf(req.query.country);
    const data = await getAfterAnime(matchedData(req).name, mayAsk, country);
    if (!data) throw new NotFoundError("We couldn't find that series.");
    // each season's box volume with its store links, sent with the answer
    // so the box is drawn once, price and all, rather than growing when a
    // second request brings them. Its volume is the client's buyVolume
    // (lib/afterAnimeText.ts): the next one, or the last the season covers
    const boxVolumes = new Set(
      data.stops.flatMap((stop) =>
        stop.coversAll ? [] : [stop.nextVolume ?? stop.endVolume],
      ),
    );
    const isbns = data.books
      .filter((book) => boxVolumes.has(book.volume))
      .map((book) => book.isbn13);
    const offers = isbns.length ? await buyOffers(isbns, country) : {};
    res.json({ ...data, offers });
  },
];

// GET /buy?isbns=a,b  each volume's cheapest saved new copy and its store's
// link, for a season's buy button
const buy = [
  query("isbns")
    .customSanitizer((typed: unknown) =>
      String(typed ?? "")
        .split(",")
        .map((isbn) => isbn.trim()),
    )
    .custom(
      (isbns: string[]) =>
        isbns.length >= 1 &&
        isbns.length <= 30 &&
        isbns.every((isbn) => /^97[89]\d{10}$/.test(isbn)),
    )
    .withMessage("Which volumes?"),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { isbns } = matchedData(req) as { isbns: string[] };
    res.json(await buyOffers(isbns, countryOf(req.query.country)));
  },
];

// GET /index  every series with an answer
const index = async (_req: Request, res: Response) => {
  res.set("Cache-Control", CACHE_10_MIN).json(await getAfterAnimeIndex());
};

const optionalNumber = (field: string, max: number) =>
  body(field)
    .optional({ values: "null" })
    .isFloat({ min: 0, max })
    .withMessage("That number doesn't look right.")
    .toFloat();

const fixRules = [
  seriesNameIn("body"),
  body("label")
    .trim()
    .isLength({ min: 1, max: 60 })
    .withMessage("Which season is it about?"),
  optionalNumber("chapter", 5000),
  optionalNumber("volume", 500),
  body("source")
    .trim()
    .isLength({ max: 500 })
    .isURL({ protocols: ["http", "https"], require_protocol: true })
    .withMessage("Add a link to where you read it, starting with https://"),
  body("note").optional({ values: "null" }).trim().isLength({ max: 500 }),
  rejectInvalid,
];

// POST /fix  a reader's correction, kept for review
const suggest = [
  ...fixRules,
  async (req: Request, res: Response) => {
    const sent = matchedData(req);
    if (sent.chapter == null && sent.volume == null)
      throw new AppError(
        "Say the last chapter or the volume to start from.",
        400,
      );
    // only for a series we know, under its own name
    const series = await getAfterAnime(sent.name, false);
    if (!series) throw new NotFoundError("We couldn't find that series.");
    const kept = await suggestFix({
      slug: series.slug,
      name: series.name,
      label: sent.label,
      chapter: sent.chapter ?? null,
      volume: sent.volume == null ? null : Math.round(sent.volume),
      source: sent.source,
      note: sent.note || null,
    });
    if (!kept)
      throw new AppError(
        "This series already has corrections waiting to be read. Thanks all the same.",
        429,
      );
    res.status(201).json({ ok: true });
  },
];

// GET /fixes  what's waiting and what was decided lately
const review = [
  requireModerator,
  async (_req: Request, res: Response) => {
    res.json(await fixesToReview());
  },
];

// POST /fixes/:id  { accept: boolean }
const decide = [
  requireModerator,
  param("id").isInt(ROW_ID).toInt(),
  body("accept").isBoolean().toBoolean(),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { id, accept } = matchedData(req);
    const fix = await decideFix(id, accept ? "accepted" : "rejected");
    if (!fix) throw new NotFoundError("That correction is gone.");
    void noteDecision(res, accept ? "fix.accept" : "fix.reject", `fix:${id}`, {
      accept,
    });
    res.json(fix);
  },
];

export default { show, index, buy, suggest, review, decide };
