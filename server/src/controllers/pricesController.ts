// Public price checker endpoints: no account needed. Upstream failures
// (Open Library, AniList, stores) become 502s with a friendly message, so
// pages can show "try again" instead of a blank error.
import { cardPrices, onCard, type CardPrices } from "../prices/cardPrices.js";
import { getCheapSeries } from "../prices/cheapSeries.js";
import { checkCopies, copiesOf } from "../prices/copies.js";
import { ownerCover } from "../owner/catalog.js";
import { carriesAppPass } from "../appPass/passes.js";
import { countScan, roomFor } from "../plan/plan.js";
import { currentIsbn } from "../prices/trustedBooks.js";
import { nearSeriesNames } from "../prices/seriesNames.js";
import { slugify } from "../prices/stores/match.js";
import { closeEnough } from "../util/shelf/spelling.js";
import { scanBoxSets } from "../prices/boxSetScan.js";
import { isNovelName } from "../prices/lightNovel.js";
import { japaneseIsbn } from "../prices/japan/japaneseIsbn.js";
import { MANGADEX_COVER } from "../prices/coverHosts.js";
import { getSeriesInfo } from "../prices/sources/anilist.js";
import priceQueries, { countryOf } from "../models/priceQueries.js";
import type { CatalogBook } from "../prices/types.js";
import { editionLinesOf } from "../prices/editionSource.js";
import { linesWithKnownDays } from "../prices/volumeDetails.js";
import { findNovelsFor } from "../prices/novelFinder.js";
import { baseName } from "../prices/lightNovel.js";
import type { Request, Response } from "express";
import { matchedData, param, query } from "express-validator";
import { seriesNameIn } from "../middlewares/seriesName.js";
import { NotFoundError, UpstreamError } from "../errors/AppError.js";
import { rejectInvalid } from "../middlewares/validate.js";
import userQueries from "../models/userQueries.js";
import { MOST_COVERS, shelfCard } from "../util/shelf/shelfCard.js";
import { topOf } from "../util/shelf/shareTop.js";
import { sendError } from "../middlewares/errorHandler.js";
import { searchVolumes, toIsbn13 } from "../prices/sources/catalog.js";
import {
  CoverLookupPaused,
  catalogSources,
  coverImageUrl,
  editionCoverId,
  fallbackCover,
  googleCoverAt,
  isGoogleCover,
  isHardcoverCover,
  isPrhCover,
  forgetFallbackCover,
  isbnCoverImageUrl,
  isSmall,
} from "../prices/sources/covers.js";
import {
  COVER_WIDTHS,
  allowedBannerWidth,
  allowedWidth,
  isBlankPage,
  isCoverShaped,
  resizeCover,
  type BannerWidth,
  type CoverWidth,
} from "../prices/sources/coverResizer.js";
import { mayShowBanner } from "../prices/animeBanners.js";
import { englishCoverIsbn } from "../prices/sources/englishCover.js";
import { isCrawler } from "../prices/crawlers.js";
import { learnAnimeAnswer } from "../prices/afterAnime/afterAnime.js";
import { humanCheck, isHuman } from "../prices/human.js";
import { asSpender, spenderOf } from "../prices/spender.js";
import { getCanadaPrices } from "../prices/canada/canadaPrices.js";
import {
  getDealsPage,
  dealsOnShelf,
  getHighlights,
  getPricedCount,
  getSeries,
  getSeriesIndex,
  getEditionsIndex,
  getSeriesSummary,
  getVolumePrices,
  getVolumeSummary,
  lookupScannedIsbn,
  searchSeries,
  volumeExists,
} from "../prices/service.js";
import mangaQueries from "../models/mangaQueries.js";
import { savedCoversByIds } from "../prices/sources/anilist.js";
import { clientIp } from "../util/clientIp.js";
import {
  answered as hostAnswered,
  failed as hostFailed,
  isSkipped,
} from "../prices/sources/hostBreaker.js";
import { hardcoverCoverSoon } from "../prices/sources/hardcoverBatch.js";
import { hasHardcover } from "../prices/sources/hardcover.js";

// ---------- shared rules ----------

// :isbn may be ISBN-10 or -13 with dashes; handlers always get an ISBN-13,
// the one the volume goes by now
const isbnParam = [
  param("isbn")
    .customSanitizer(toIsbn13)
    // an ISBN a trusted book took the place of: the volume as it is now
    .customSanitizer(currentIsbn)
    .custom((v) => v !== null)
    .withMessage("That isn't a valid ISBN"),
  rejectInvalid,
];

const searchQuery = [
  query("q")
    .trim()
    .isLength({ min: 2 })
    .withMessage("Search for at least 2 characters")
    .isLength({ max: 100 })
    .withMessage("Searches can be up to 100 characters"),
  rejectInvalid,
];

const seriesName = [seriesNameIn("query"), rejectInvalid];

// runs an upstream call, turning its failure into a 502 with `message`
async function upstream<T>(
  what: string,
  message: string,
  run: () => Promise<T>,
) {
  try {
    return await run();
  } catch (e) {
    console.error(`${what} failed:`, e);
    throw new UpstreamError(message);
  }
}

const CACHE_10_MIN = "public, max-age=600";

// ---------- handlers ----------

// GET /search?q=  volumes by title, author or ISBN
const search = [
  ...searchQuery,
  async (req: Request, res: Response) => {
    const results = await upstream(
      "volume search",
      "The book catalog didn't answer. Try again in a moment.",
      () => searchVolumes(matchedData(req).q),
    );
    res.json({ results });
  },
];

// GET /series-near?q=  a typo AniList found nothing for: the known series
// names it's a slip or two from ("chainsw man": Chainsaw Man). From the
// names the site already keeps, in memory: no API is called
const seriesNear = [
  ...searchQuery,
  async (req: Request, res: Response) => {
    res.json({ names: await nearSeriesNames(matchedData(req).q) });
  },
];

// GET /japan-volume?name=&volume=  a volume out in Japan, for its stores
// (client lib/japanStores.ts): the series' Japanese name (AniList's, saved
// with the series) and the volume's ISBN when the National Diet Library has
// it (prices/japan/japaneseIsbn.ts). { nativeName, isbn13 }, either null
const japanVolume = [
  seriesNameIn("query"),
  query("volume").isInt({ min: 1, max: 9999 }).toInt(),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { name, volume } = matchedData(req) as {
      name: string;
      volume: number;
    };
    const info = await getSeriesInfo(name).catch(() => null);
    const nativeName = info?.nativeName ?? null;
    const isbn13 = nativeName
      ? await japaneseIsbn(nativeName, volume, isNovelName(name))
      : null;
    res.json({ nativeName, isbn13 });
  },
];

// GET /series-covers?al=1,2&mb=3  the covers saved for these series, by
// AniList id (al) and MangaBaka id (mb), for a browser's search list before
// it asks AniList (client lib/anilist.ts listCovers). Database only.
// { covers: { "al:1": url, "mb:3": url } }
const MOST_IDS = 50;
const idList = (name: string) =>
  query(name)
    .optional()
    .isString()
    .matches(/^\d{1,10}(,\d{1,10}){0,49}$/)
    .customSanitizer((v: string) =>
      v.split(",").slice(0, MOST_IDS).map(Number),
    );
const seriesCovers = [
  idList("al"),
  idList("mb"),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { al = [], mb = [] } = matchedData(req) as {
      al?: number[];
      mb?: number[];
    };
    res.set("Cache-Control", "public, max-age=3600");
    res.json({ covers: await savedCoversByIds(al, mb) });
  },
];

// GET /series-search?q=  the typeahead. &popular=true: the most read first
// (a typo's retry by one of its words)
const seriesSearch = [
  query("popular").optional().isBoolean().toBoolean(),
  ...searchQuery,
  async (req: Request, res: Response) => {
    const { q, popular } = matchedData(req);
    const results = await upstream(
      "series search",
      "Series search didn't answer. Try again in a moment.",
      () => searchSeries(q, Boolean(popular)),
    );
    res.json({ results });
    // after answering: the top few manga with no novel shown get checked for
    // one AniList doesn't list, so a later search can show it
    const novels = new Set(
      results
        .filter((r) => r.lightNovel)
        .map((r) => baseName(r.name).toLowerCase()),
    );
    findNovelsFor(
      results
        .filter((r) => !r.lightNovel && !novels.has(r.name.toLowerCase()))
        .slice(0, 3)
        .map((r) => r.name),
    );
  },
];

// GET /:isbn  a volume's prices. Crawlers see stored prices only
const volume = [
  ...isbnParam,
  async (req: Request, res: Response) => {
    // a live check only for a page that passed Turnstile; paid searches
    // only when it clearly did (human.ts)
    const crawler = isCrawler(req.get("user-agent"));
    const human =
      crawler || req.query.stored === "1"
        ? "no"
        : carriesAppPass(req)
          ? "yes"
          : await humanCheck(req.query.human, clientIp(req));
    const live = human !== "no";
    const data = await upstream(
      "price lookup",
      "Prices couldn't be loaded. Try again in a moment.",
      // any search it spends goes on this visitor's count
      () =>
        asSpender(
          spenderOf(req),
          () =>
            getVolumePrices(matchedData(req).isbn, {
              // ?stored=1: what's stored, never a refresh. Every volume page
              // asks this first (and it's all a Canadian viewer gets)
              refresh: live,
              report: !crawler,
              // the rest of the series' prices, in their country
              country: countryOf(req.query.country),
            }),
          human === "yes",
        ),
    );
    if (!data) throw new NotFoundError("We couldn't find that volume.");
    // a person opened it: the background keeps its prices fresh sooner
    if (!crawler)
      void priceQueries.noteOpened(matchedData(req).isbn).catch(() => {});
    res.json(data);
  },
];

// GET /scan/:isbn  a scanned barcode: its series and volume, for the shelf.
// Free sources only, never a price search. ?check=1: only to see whether
// they have it, so it isn't one of a free account's scans, however many are
// used. Apps from before that add what they scan, and send none. ?new=1: for
// a series not on their shelf, so with no room for it the scan isn't used up
const scan = [
  ...isbnParam,
  async (req: Request, res: Response) => {
    // a signed-in reader's scans are counted; a free account has so many
    const userId = req.session.userId;
    const counted = userId && req.query.check !== "1";
    if (
      counted &&
      req.query.new === "1" &&
      !(await roomFor(req, res, "series"))
    )
      return;
    if (counted && !(await roomFor(req, res, "scans"))) return;
    const book = await upstream(
      "barcode lookup",
      "The book catalog didn't answer. Try again in a moment.",
      // signed in or not: their own answer to "which volumes are in this
      // book?" comes first when they've given one
      () => lookupScannedIsbn(matchedData(req).isbn, req.session.userId),
    );
    if (!book) throw new NotFoundError("We couldn't find that book.");
    if (counted) await countScan(userId);
    res.json(book);
  },
];

// GET /ca/:isbn  a volume's Canadian prices (sandboxed in prices/canada).
// Never throws for a store problem: it answers with the store links instead
const canadaVolume = [
  ...isbnParam,
  async (req: Request, res: Response) => {
    const human = isCrawler(req.get("user-agent"))
      ? "no"
      : carriesAppPass(req)
        ? "yes"
        : await humanCheck(req.query.human, clientIp(req));
    res.json(
      await upstream(
        "Canadian price lookup",
        "Canadian prices couldn't be loaded. Try again in a moment.",
        () =>
          asSpender(
            spenderOf(req),
            () =>
              getCanadaPrices(matchedData(req).isbn, {
                refresh: human !== "no",
              }),
            human === "yes",
          ),
      ),
    );
  },
];

// GET /series?name=  every volume of a series
// a name that came only from a page's address (/prices/series/zz-not-a-series)
// has to be one of the series' names, give or take a slip, or spelled the same
// as one: AniList's best guess for made-up words is some real series
// ("Kidou Senshi Gundam ZZ"). Names sent from a link or a shelf aren't held
// to this ("Berserk Deluxe" is still Berserk)
const fitsAddress = (
  asked: string,
  info: { name: string; altNames?: string[] },
) =>
  [info.name, ...(info.altNames ?? [])].some(
    (name) => slugify(name) === slugify(asked) || closeEnough(asked, name),
  );

const series = [
  query("strict").optional().isBoolean().toBoolean(),
  ...seriesName,
  async (req: Request, res: Response) => {
    const { name, strict } = matchedData(req);
    const data = await upstream(
      "series lookup",
      "That series couldn't be loaded. Try again in a moment.",
      () => getSeries(name, countryOf(req.query.country)),
    );
    if (!data) throw new NotFoundError("We couldn't find that series.");
    if (strict && data.info && !fitsAddress(name, data.info))
      throw new NotFoundError("We couldn't find that series.");
    res.json(data);
    // for the page's "Watched the anime?" bar next time (afterAnime.ts)
    if (data.info && !isCrawler(req.get("user-agent")))
      learnAnimeAnswer(data.info.name);
  },
];

// GET /editions?name=  the series' omnibus and deluxe lines, book by book,
// each with its last known price where it has one, and its cheapest used
// copy in stock now (an out-of-print edition often has only those). Free
// sources only
const editions = [
  ...seriesName,
  async (req: Request, res: Response) => {
    const name: string = matchedData(req).name;
    // a light novel has no omnibus lines of the manga's
    if (isNovelName(name)) return void res.json({ lines: [] });
    const data = await getSeries(name).catch(() => null);
    // with their books' saved days (volumeDetails.ts linesWithKnownDays)
    const lines = await linesWithKnownDays(
      await editionLinesOf(
        data?.name ?? name,
        (data?.volumes ?? []) as unknown as CatalogBook[],
        // a crawler reads what's saved; only a visitor's page looks one up
        !isCrawler(req.get("user-agent")),
      ),
    );
    // in the country they shop in, like every other price
    const country = countryOf(req.query.country);
    const isbns = lines.flatMap((l) => l.books.flatMap((b) => b.isbn13 ?? []));
    const prices = await cardPrices(isbns, country).catch(
      () => new Map<string, CardPrices>(),
    );
    res.set("Cache-Control", "private, max-age=300").json({
      lines: lines.map((line) => ({
        ...line,
        books: line.books.map((b) => ({
          ...b,
          ...onCard(b.isbn13 ? prices.get(b.isbn13.trim()) : undefined),
        })),
      })),
    });
  },
];

// GET /series-sets?name=&human=  looks for the series' box sets at the free
// sources (eBay, Books-A-Million) when the saved answer is old, and hands
// back the series' sets as its page shows them. Only for a page that passed
// the person check: a crawler never sets a search off. Never a paid search
const seriesSets = [
  ...seriesName,
  async (req: Request, res: Response) => {
    const name: string = matchedData(req).name;
    // Canada's sets are eBay.ca's, in Canadian dollars
    const country = countryOf(req.query.country);
    const allowed =
      !isCrawler(req.get("user-agent")) &&
      (carriesAppPass(req) || (await isHuman(req.query.human, clientIp(req))));
    const data = allowed
      ? await getSeries(name, country).catch(() => null)
      : null;
    const scanned = data
      ? await scanBoxSets(data.name, data.volumes, country).catch(() => false)
      : false;
    // unchanged: the page keeps what it has
    if (!scanned) return void res.json({ boxSets: null });
    const fresh = await getSeries(name, country).catch(() => null);
    res.json({ boxSets: fresh?.boxSets ?? null });
  },
];

// GET /stats  the About page's count: volumes priced in the last 30 days
const stats = async (_req: Request, res: Response) => {
  res.set("Cache-Control", "public, max-age=3600");
  res.json({ pricedVolumes: await getPricedCount() });
};

// GET /highlights  the home page rows
const highlights = async (_req: Request, res: Response) => {
  res.json(
    await upstream("highlights", "Couldn't load highlights.", getHighlights),
  );
};

// GET /deals  the /deals page: volumes now well under their usual price.
// Stored prices only, so it never sets off a check
const deals = async (_req: Request, res: Response) => {
  res.set("Cache-Control", "public, max-age=300").json({
    deals: await upstream("deals", "Couldn't load deals.", getDealsPage),
  });
};

// GET /deals/shelf  which of the deals are of series on this reader's
// shelf, for the /deals page's "On my shelf", and which of those volumes are
// theirs already ("Yours" on the card), and the ones the home page's deals
// row shows first. Theirs alone, so never cached
const dealsMine = async (req: Request, res: Response) => {
  const shelf = await mangaQueries.getShelf(req.session.userId!);
  const { isbns, owned, first } = await upstream(
    "deals on shelf",
    "Couldn't load deals.",
    () => dealsOnShelf(shelf),
  );
  res.set("Cache-Control", "private, no-store").json({ isbns, owned, first });
};

// GET /cheap-series  finished series that cost $200 or less new, whole
const cheapSeries = async (_req: Request, res: Response) => {
  res.set("Cache-Control", CACHE_10_MIN).json({
    series: await upstream(
      "cheap series",
      "Couldn't load the list.",
      getCheapSeries,
    ),
  });
};

// GET /series-index  the /series page
const seriesIndex = async (_req: Request, res: Response) => {
  res.set("Cache-Control", CACHE_10_MIN).json(await getSeriesIndex());
};

// GET /editions-index  the /editions page: every series with an omnibus or
// deluxe line, and what each line holds
const editionsIndex = async (_req: Request, res: Response) => {
  res.set("Cache-Control", CACHE_10_MIN).json(await getEditionsIndex());
};

// GET /cover/:isbn?w=330  the edition's cover image. With a width (one of
// sources/coverResizer.ts COVER_WIDTHS, or the next one up): resized to it
// and sent as WebP, from the largest picture the source has. With none: the
// source's own medium picture as it came, as before widths (link previews
// and old pages still ask that way).
// The page offers the browser several widths and it picks by the slot and
// the screen (client lib/coverSizes.ts)
// one edition's cover sent: Open Library's by id, else its fallback.
// Hardcover's pictures are its readers': one has to be cover shaped (not a
// photo of the book) and is never sent at its full size. The publisher's,
// through PRH, has to be cover shaped too. "rejected": a Hardcover or PRH
// picture that's gone or failed that check, nothing sent (forgotten:
// covers.ts forgetFallbackCover)
async function sendCover(
  res: Response,
  id: number | null,
  fallback: string | null,
  width: CoverWidth | null,
  timeoutMs = COVER_FETCH_MS,
): Promise<"sent" | "none" | "rejected"> {
  const hardcover = Boolean(!id && fallback && isHardcoverCover(fallback));
  const publishers = Boolean(!id && fallback && isPrhCover(fallback));
  const forgettable = hardcover || publishers;
  try {
    const sent = await sendImage(
      res,
      coverSource(id, fallback, width),
      width ?? (hardcover ? HARDCOVER_PLAIN_WIDTH : null),
      { mustNotBeBlank: true, mustBeCoverShaped: forgettable, timeoutMs },
    );
    if (sent) return "sent";
    return forgettable ? "rejected" : "none";
  } catch (e) {
    const gone = /answered (?:403|404|410)/.test((e as Error).message);
    if (forgettable && gone) return "rejected";
    throw e;
  }
}

const cover = [
  ...isbnParam,
  async (req: Request, res: Response) => {
    const { isbn } = matchedData(req);
    const width = allowedWidth(req.query.w);
    // the owner's choice first (owner/catalog.ts): an address on a host the
    // cover routes already take covers from
    const chosen = ownerCover(isbn);
    if (chosen) {
      try {
        // kept an hour, not a month: a change or an undo shows soon
        const sent = await sendImage(res, chosen, width, {
          kept: "public, max-age=3600",
          mustNotBeBlank: true,
        });
        if (sent) return;
      } catch (e) {
        console.error("owner's cover failed:", (e as Error).message);
      }
    }
    try {
      const id = await editionCoverId(isbn);
      // none on Open Library: Google Books' cover of this edition, if it has
      // one (and today's lookups allow)
      // A crawler gets one already found, never spends a new lookup
      const fallback = id
        ? null
        : await fallbackCover(isbn, {
            ask: !isCrawler(req.get("user-agent")),
          }).catch((e: Error) => {
            console.error("fallback cover failed:", e.message);
            return null;
          });
      if (!id && !fallback) {
        // no cover for this edition: the page shows its drawn placeholder.
        // Kept a day only when we know there's none; when we didn't ask (a
        // crawler, today's lookups used up), never kept, or a cache would
        // hand the next visitor "no cover" too
        res.set(
          "Cache-Control",
          fallback === null ? "public, max-age=86400" : "no-store",
        );
        sendError(res, 404, "This edition has no cover.");
        return;
      }
      // the image itself, from this site: no chain of redirects for search
      // engines to give up on, and the covers count as this site's in image
      // search. Cloudflare keeps it (a Cache Rule on /api/prices/cover/)
      // Open Library's cover server not answering (skipped, or no answer in
      // 3 seconds): the same edition's cover from Hardcover instead
      const fromOpenLibrary = Boolean(id && !fallback);
      const backupReady = fromOpenLibrary && hasHardcover();
      if (fromOpenLibrary && isSkipped(coverImageUrl(id!))) {
        if (backupReady && (await sendHardcoverInstead(res, isbn, width)))
          return;
        // nothing else to send: no wait on a host that isn't answering, the
        // browser is sent to Open Library's image itself, as when its API
        // is out of reach (below)
        res.set("Cache-Control", "no-store");
        res.redirect(302, isbnCoverImageUrl(isbn, width ? "L" : "M"));
        return;
      }
      let sent: Awaited<ReturnType<typeof sendCover>>;
      try {
        sent = await sendCover(
          res,
          id,
          fallback ?? null,
          width,
          backupReady ? FALLBACK_FETCH_MS : COVER_FETCH_MS,
        );
      } catch (e) {
        const gone = /answered 404/.test((e as Error).message);
        if (
          backupReady &&
          !gone &&
          (await sendHardcoverInstead(res, isbn, width))
        )
          return;
        throw e;
      }
      // a Hardcover picture that's gone or isn't a cover (a photo of the
      // book): forgotten, and Google asked now instead of "no cover"
      if (sent === "rejected") {
        await forgetFallbackCover(isbn, fallback!);
        const google = await fallbackCover(isbn, {
          ask: !isCrawler(req.get("user-agent")),
        }).catch(() => undefined);
        sent = google ? await sendCover(res, null, google, width) : "none";
        // not known yet (Google not asked): never kept
        if (sent !== "sent" && google === undefined) {
          res.set("Cache-Control", "no-store");
          sendError(res, 404, "This edition has no cover.");
          return;
        }
      }
      // a blank page for a cover: none, as far as the page is concerned (its
      // stand-in shows). Kept a day, as any "no cover" is
      if (sent !== "sent") {
        res.set("Cache-Control", "public, max-age=86400");
        sendError(res, 404, "This edition has no cover.");
      }
    } catch (e) {
      if (!(e instanceof CoverLookupPaused)) {
        console.error("cover lookup failed:", (e as Error).message);
      }
      // Open Library's API is out of reach, but its image host usually
      // isn't: send the browser to the by-ISBN image. That one is limited
      // per visitor rather than per server, so it's fine as a stopgap.
      // Never cached, so the next visit gets the by-ID image again
      res.set("Cache-Control", "no-store");
      res.redirect(302, isbnCoverImageUrl(isbn, width ? "L" : "M"));
    }
  },
];

// An edition's cover from Hardcover, sent while Open Library's can't be had.
// Kept a day, so Open Library's (the saved one) takes its place once it's
// back. False when Hardcover has none to give (or not a cover-shaped one)
async function sendHardcoverInstead(
  res: Response,
  isbn: string,
  width: CoverWidth | null,
) {
  const cover = await hardcoverCoverSoon(isbn);
  if (!cover || isSmall(cover) || isSkipped(cover.url)) return false;
  try {
    return await sendImage(res, cover.url, width ?? HARDCOVER_PLAIN_WIDTH, {
      kept: KEPT_A_DAY,
      mustBeCoverShaped: true,
    });
  } catch {
    return false;
  }
}

// Where an edition's cover is fetched from. To be resized: the largest the
// source has (Open Library's large; Google's at the widest we make). With
// no width asked: what it always was, Open Library's medium or the Google
// cover as saved
const WIDEST = COVER_WIDTHS.at(-1)!;
// a Hardcover cover asked for with no width (link previews, old pages):
// about Open Library's medium, never the original (often 300 KB)
const HARDCOVER_PLAIN_WIDTH: CoverWidth = 330;
function coverSource(
  id: number | null,
  fallback: string | null | undefined,
  width: CoverWidth | null,
) {
  // Google's image host makes any width; Hardcover's is sent as it is
  if (fallback)
    return width && isGoogleCover(fallback)
      ? googleCoverAt(fallback, WIDEST)
      : fallback;
  return coverImageUrl(id!, width ? "L" : "M");
}

// GET /cover/series?name=<the series>&u=<its catalog cover>&w=170  a series'
// cover, resized. In this order, the first one that can be had:
//
//   1. the English one: its first US volume's cover, where the series'
//      volumes are saved (sources/englishCover.ts)
//   2. the Japanese one: the catalog's cover, `u` (AniList's, MangaUpdates'
//      or Hardcover's). Only those catalogs' own cover addresses are
//      fetched (covers.ts catalogSources)
//
// `first=japan` swaps the two (New's In Japan side is about the Japanese
// edition). Either `name` or `u` may be left out; with neither, a 400.
// Nothing to show at all is a 404, and the page draws its own cover
const SERIES_NAME_MAX = 200;
// a Japanese cover sent because the English one isn't known yet is kept a
// day, not 30: the English one takes its place once the volumes are saved
const KEPT_A_DAY = "public, max-age=86400";
const seriesCover = async (req: Request, res: Response) => {
  const width = allowedWidth(req.query.w);
  const { u, name, first } = req.query;
  const japanese =
    width && typeof u === "string" ? catalogSources(u, width) : [];
  const named = typeof name === "string" && name.length <= SERIES_NAME_MAX;
  if (!width || (!japanese.length && !named)) {
    sendError(res, 400, "That isn't a cover we can resize.");
    return;
  }
  const english = named
    ? await englishCoverSource(name, width).catch((e: Error) => {
        console.error("english cover lookup failed:", e.message);
        return null;
      })
    : null;
  const englishFirst = first !== "japan";
  const englishTry: CoverTry[] = english
    ? [{ url: english.url, mustBeCoverShaped: true, english: true }]
    : [];
  const japaneseTries: CoverTry[] = japanese.map((url) => ({ url }));
  const tries = englishFirst
    ? [...englishTry, ...japaneseTries]
    : [...japaneseTries, ...englishTry];
  // the Japanese cover is only a stand-in when the English one was wanted
  // first and isn't there, or couldn't be had just now (its host down): then
  // it's kept a day, so the English one takes its place once it can
  let englishMissed = named && englishFirst && !english;
  // when the English cover's host (Open Library, most days) can't give it,
  // the same volume 1 from Hardcover is tried next, once
  let hardcoverAsked = false;
  const tryHardcoverNext = async (i: number) => {
    if (hardcoverAsked || !english) return;
    hardcoverAsked = true;
    const backup = await hardcoverInstead(english);
    if (backup) tries.splice(i + 1, 0, backup);
  };

  for (let i = 0; i < tries.length; i++) {
    const { url, kept, mustBeCoverShaped, english: isEnglish } = tries[i]!;
    // a host that has stopped answering is passed over while there's
    // another picture to send (prices/sources/hostBreaker.ts); for the
    // English cover, Hardcover's is put next first
    if (isSkipped(url)) {
      if (isEnglish) {
        englishMissed = true;
        await tryHardcoverNext(i);
      }
      if (i < tries.length - 1) continue;
    }
    const fallsBack = i < tries.length - 1;
    try {
      const sent = await sendImage(res, url, width, {
        kept: kept ?? (!isEnglish && englishMissed ? KEPT_A_DAY : undefined),
        mustBeCoverShaped,
        timeoutMs: fallsBack ? FALLBACK_FETCH_MS : COVER_FETCH_MS,
      });
      if (sent) return;
    } catch (e) {
      if (isEnglish) {
        englishMissed = true;
        await tryHardcoverNext(i);
      }
      // a picture its host no longer has is expected, and the next one is
      // tried: only other failures are worth a line
      if (!/answered 404/.test((e as Error).message))
        console.error(
          `series cover failed for ${named ? name : "a series"}:`,
          (e as Error).message,
        );
    }
  }
  // none could be fetched from here: the saved picture itself, as the page
  // would have asked AniList for it before. Never MangaDex's, which doesn't
  // let other sites show its pictures straight from its own server
  const last = japanese.at(-1);
  if (last && !MANGADEX_COVER.test(last)) {
    res.set("Cache-Control", "no-store");
    res.redirect(302, last);
    return;
  }
  // no cover known for it: said again for an hour, then looked at afresh
  res.set("Cache-Control", "public, max-age=3600");
  sendError(res, 404, "No cover for this series.");
};
// GET /cover/banner?u=<an anime banner>&w=640  the After the anime page's
// banner, resized. Only AniList's and Kitsu's banner addresses are fetched,
// and only those the ANIME_BANNERS switch allows (prices/animeBanners.ts).
// When it can't be fetched from here, the page goes without it (404)
const animeBanner = async (req: Request, res: Response) => {
  const width = allowedBannerWidth(req.query.w);
  const { u } = req.query;
  if (!width || typeof u !== "string" || !mayShowBanner(u)) {
    sendError(res, 400, "That isn't a banner we can resize.");
    return;
  }
  try {
    await sendImage(res, u, width);
  } catch (e) {
    if (!/answered 404/.test((e as Error).message))
      console.error("anime banner failed:", (e as Error).message);
    res.set("Cache-Control", "public, max-age=3600");
    sendError(res, 404, "No banner.");
  }
};

// one picture to try: where it is, how long it may be kept (30 days unless
// said), and whether to pass over a store's "no image" picture
type CoverTry = {
  url: string;
  kept?: string;
  mustBeCoverShaped?: boolean;
  // the series' English cover, whose stand-in is kept only a day
  english?: boolean;
};

// Where the series' English cover is, or null when we don't have one.
// Only what's already found: Google Books is never asked from here
async function englishCoverSource(name: string, width: CoverWidth) {
  const isbn = await englishCoverIsbn(name);
  if (!isbn) return null;
  const id = await editionCoverId(isbn);
  const google = id ? null : await fallbackCover(isbn, { ask: false });
  return id || google ? { url: coverSource(id, google, width), isbn } : null;
}

// The English cover from Hardcover, when its first source couldn't send it
// (Open Library down): the same edition, by ISBN, asked together with the
// other covers wanted at that moment (sources/hardcoverBatch.ts). Never a
// thumbnail, and never when Hardcover's was the one that failed
async function hardcoverInstead(english: {
  url: string;
  isbn: string;
}): Promise<CoverTry | null> {
  if (isHardcoverCover(english.url)) return null;
  const cover = await hardcoverCoverSoon(english.isbn);
  if (!cover || isSmall(cover) || isSkipped(cover.url)) return null;
  return { url: cover.url, mustBeCoverShaped: true, english: true };
}

// GET /cover/shelf/:code  the picture a shared shelf's link shows when it's
// pasted somewhere (util/shelf/shelfCard.ts): its favourites, or what its
// owner has most of, fanned out. Kept a day: the shelf changes. 404 when
// the shelf isn't shared, or has no cover to show
const SHELF_CARD_KEPT = "public, max-age=86400";
const shelfCardImage = [
  param("code").matches(/^[\w-]{4,16}$/),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const shelf = await userQueries.getSharedShelf(matchedData(req).code);
    const manga = shelf?.manga ?? [];
    // the ones they put at the top, in their order; then five stars (only
    // if they share their ratings: the picture mustn't give them away);
    // then the most volumes owned
    const top = topOf(
      shelf?.prefs,
      manga.map((m) => m.name),
    );
    const showsRatings = shelf?.shareRatings !== false;
    const placeIn = (name: string) =>
      top.includes(name) ? top.indexOf(name) : top.length;
    const picked = [...manga]
      .sort(
        (a, b) =>
          placeIn(a.name) - placeIn(b.name) ||
          (showsRatings
            ? Number(b.rating === 5) - Number(a.rating === 5)
            : 0) ||
          (b.volumesOwned ?? 0) - (a.volumesOwned ?? 0),
      )
      // the catalogs' own covers only, AniList's at its medium size
      // (covers.ts)
      .flatMap((m) => catalogSources(m.image ?? "", 220).slice(-1))
      .slice(0, MOST_COVERS);
    const covers = (
      await Promise.all(picked.map((url) => coverBytes(url).catch(() => null)))
    ).filter((cover) => cover !== null);
    const card = await shelfCard(covers).catch(() => null);
    if (!card) {
      sendError(res, 404, "No picture for this shelf.");
      return;
    }
    res.set({ "Content-Type": "image/jpeg", "Cache-Control": SHELF_CARD_KEPT });
    res.end(card);
  },
];

// A cover image passed on, kept 30 days by browsers and Cloudflare: as it
// came, or (with a width) resized to it as WebP. Anything that isn't an
// image (a host's error page) throws, and the route falls back to sending
// the browser there itself
const COVER_FETCH_MS = 10_000;
const COVER_TYPES = /^image\/(jpeg|png|webp|gif|avif)\b/i;
const COVER_MAX_BYTES = 8 * 1024 * 1024;
// a picture fetched from its host: its bytes and what kind it is
// a picture with another to fall back on isn't waited on as long: a host
// that hangs (Open Library's covers, some days) costs 3 seconds, not 10
const FALLBACK_FETCH_MS = 3_000;
async function fetchImage(url: string, timeoutMs = COVER_FETCH_MS) {
  let upstream: globalThis.Response;
  try {
    upstream = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    // no answer in time, or no connection
    hostFailed(url);
    throw e;
  }
  if (upstream.status >= 500) hostFailed(url);
  const type = upstream.headers.get("content-type") ?? "";
  // pictures only, never an SVG (it can carry script, and this is our own
  // address), and nothing huge
  if (!upstream.ok || !upstream.body || !COVER_TYPES.test(type)) {
    if (upstream.status < 500) hostAnswered(url);
    throw new Error(`cover image answered ${upstream.status} ${type}`);
  }
  let image: Buffer;
  try {
    image = Buffer.from(await upstream.arrayBuffer());
  } catch (e) {
    // it started answering, then stalled
    hostFailed(url);
    throw e;
  }
  hostAnswered(url);
  if (image.length > COVER_MAX_BYTES)
    throw new Error(`cover image is ${image.length} bytes`);
  return { image, type };
}
const coverBytes = async (url: string) => (await fetchImage(url)).image;

// False (and nothing sent) when the picture was passed over for not being
// cover shaped
async function sendImage(
  res: Response,
  url: string,
  width: CoverWidth | BannerWidth | null = null,
  {
    kept = "public, max-age=2592000",
    mustBeCoverShaped = false,
    mustNotBeBlank = false,
    timeoutMs = COVER_FETCH_MS,
  }: {
    kept?: string;
    mustBeCoverShaped?: boolean;
    mustNotBeBlank?: boolean;
    timeoutMs?: number;
  } = {},
) {
  const { image, type } = await fetchImage(url, timeoutMs);
  if (mustBeCoverShaped && !(await isCoverShaped(image))) return false;
  // a blank page isn't a cover (a picture sharp can't read is let through)
  if (mustNotBeBlank && (await isBlankPage(image).catch(() => false)))
    return false;
  // a picture that can't be resized still goes out, as it came
  const resized = width
    ? await resizeCover(image, width).catch((e: Error) => {
        console.error("cover resize failed:", e.message);
        return null;
      })
    : null;
  res.set({
    "Content-Type": resized ? "image/webp" : type,
    "Cache-Control": kept,
  });
  res.end(resized ?? image);
  return true;
}

// GET /summary/volume/:isbn  for the site's link-preview server; DB only
const volumeSummary = [
  ...isbnParam,
  async (req: Request, res: Response) => {
    const { isbn } = matchedData(req);
    const data = await getVolumeSummary(isbn);
    if (data) return res.set("Cache-Control", CACHE_10_MIN).json(data);
    // nothing stored yet, but the page would still find it: no tags to give,
    // yet it isn't missing (204). Only a book no one can find is a 404
    if (await volumeExists(isbn)) return res.sendStatus(204);
    throw new NotFoundError();
  },
];

// GET /summary/series?name=  same, for series pages
const seriesSummary = [
  query("strict").optional().isBoolean().toBoolean(),
  ...seriesName,
  async (req: Request, res: Response) => {
    const { name, strict } = matchedData(req);
    const data = await getSeriesSummary(name);
    // a made-up address isn't described as the real series AniList guessed
    const fits = !strict || !data || fitsAddress(name, data);
    if (data && fits) return res.set("Cache-Control", CACHE_10_MIN).json(data);
    // nothing stored to describe it: not "missing" either. Finding out would
    // take the series page's whole catalog lookup, which crawlers sending
    // made-up names would turn into a flood of Open Library searches
    return res.sendStatus(204);
  },
];

// GET /known?isbns=a,b,c  each volume's known price: the cheapest new print
// price from its latest check, the very one a series page's Buy next shows
// (getKnownPrices). Saved prices only, never a lookup. For the app's
// "Cheapest now for your shelf", so it and Buy next say the same price
const whichVolumes = [
  query("isbns")
    .customSanitizer((typed: unknown) =>
      String(typed ?? "")
        .split(",")
        .map((isbn) => isbn.trim()),
    )
    .custom(
      (isbns: string[]) =>
        isbns.length >= 1 &&
        // a whole shelf's next volumes in one ask (the app's KNOWN_AT_ONCE)
        isbns.length <= 200 &&
        isbns.every((isbn) => /^97[89]\d{10}$/.test(isbn)),
    )
    .withMessage("Which volumes?"),
  rejectInvalid,
];
const known = [
  ...whichVolumes,
  async (req: Request, res: Response) => {
    const { isbns } = matchedData(req) as { isbns: string[] };
    const prices = await priceQueries.getKnownPrices(
      isbns,
      countryOf(req.query.country),
    );
    res.json(
      Object.fromEntries(
        [...prices].map(([isbn, price]) => [isbn, price.priceCents]),
      ),
    );
  },
];

// GET /copies?isbns=a,b,c  the copy behind each of those prices, and the way
// to it; &used=1: the used ones (prices/copies.ts copiesOf). For "See
// stores" on a series page. Saved prices only
const kindOf = (req: Request) => (req.query.used === "1" ? "used" : "new");
const copies = [
  ...whichVolumes,
  async (req: Request, res: Response) => {
    const { isbns } = matchedData(req) as { isbns: string[] };
    res.json(await copiesOf(isbns, kindOf(req), countryOf(req.query.country)));
  },
];

// GET /copies/check?isbns=a,b,c&human=  the same, after a free look at the
// few that need it (copies.ts checkCopies). `copies` null when nothing was
// looked at, and the page keeps what it has; `looked` says whether that's
// because nothing was due, or because it couldn't look. Only for a person,
// and never a paid search. US prices only: Canada's are few, and the background's
// every price on those volumes' cards after it, new and used with their days:
// only a few were looked at, and one kind found can change what the other shows
async function pricesNow(isbns: string[]) {
  const prices = await cardPrices(isbns, "us");
  return Object.fromEntries(
    isbns.map((isbn) => [isbn, onCard(prices.get(isbn.trim()))]),
  );
}
const copiesChecked = [
  ...whichVolumes,
  async (req: Request, res: Response) => {
    const { isbns } = matchedData(req) as { isbns: string[] };
    const kind = kindOf(req);
    const allowed =
      countryOf(req.query.country) === "us" &&
      !isCrawler(req.get("user-agent")) &&
      (carriesAppPass(req) || (await isHuman(req.query.human, clientIp(req))));
    const checked = allowed ? await checkCopies(isbns, kind) : null;
    res.set("Cache-Control", "no-store").json({
      looked: checked !== null,
      copies: checked ? await copiesOf(isbns, kind) : null,
      ...(checked && { prices: await pricesNow(isbns) }),
    });
  },
];

export default {
  known,
  copies,
  copiesChecked,
  seriesNear,
  japanVolume,
  stats,
  scan,
  editions,
  seriesSets,
  canadaVolume,
  search,
  seriesSearch,
  seriesCovers,
  volume,
  series,
  highlights,
  deals,
  dealsMine,
  cheapSeries,
  seriesIndex,
  editionsIndex,
  cover,
  seriesCover,
  animeBanner,
  shelfCardImage,
  volumeSummary,
  seriesSummary,
};
