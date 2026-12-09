// Covers for exact US editions. Open Library's by-ISBN cover images are
// rate limited, and so is its API: a burst of ~40 lookups gets 429s and then
// a short block of the whole server. So the server finds each edition's
// cover ID once, keeps it in Postgres, and points the browser at the
// unlimited by-ID image. Lookups that do reach Open Library are gathered
// into batches (one request answers up to 40 ISBNs), go out one at a time,
// and stop for a while when Open Library asks us to slow down.
//
//   browser ── GET /api/prices/cover/:isbn ──> editionCoverId(isbn)
//     memory (known) ─> database (edition_covers) ─> Open Library batch
//   then 302 to https://covers.openlibrary.org/b/id/<id>-M.jpg
//
// https://openlibrary.org/dev/docs/api/books
// https://openlibrary.org/dev/docs/api/covers
import { mayCallGoogle } from "../callLog.js";
import {
  hardcoverEditionCovers,
  hasHardcover,
  type HardcoverCover,
} from "./hardcover.js";
import {
  ANILIST_COVER,
  HARDCOVER_COVER,
  MANGADEX_COVER,
  MANGAUPDATES_COVER,
} from "../coverHosts.js";
export { isGoogleCover, isHardcoverCover, isPrhCover } from "../coverHosts.js";
import { isPrhCover } from "../coverHosts.js";
import { openLibraryFetch } from "./openLibrary.js";
import config from "../../config/config.js";
import { prisma } from "../../config/prisma.js";
import priceQueries from "../../models/priceQueries.js";

const BOOKS_URL = "https://openlibrary.org/api/books";
const BATCH_SIZE = 40;
// how long to wait for more lookups before sending a batch; a series page
// asks for all its covers within a few milliseconds
const GATHER_MS = 40;
// how long to back off when throttled and Open Library doesn't say
const DEFAULT_PAUSE_MS = 60_000;

type CoverId = number | null;

// thrown while we're backing off, so the cover route can say "later"
export class CoverLookupPaused extends Error {
  constructor(public retryAfterMs: number) {
    super("Open Library asked us to slow down");
  }
}

type Waiting = {
  isbn13: string;
  resolve: (id: CoverId) => void;
  reject: (e: Error) => void;
};

// isbn -> cover id, for covers found. Capped, oldest out first, so asking
// about endless ISBNs can't grow memory without end: the database still has
// every answer. "Has none" isn't kept here: the database says how long that
// answer holds (getCoverIds), and a server that runs for weeks must still
// ask Open Library again when it's time
const KNOWN_MAX = 20_000;
const known = new Map<string, CoverId>();
const remember = (isbn13: string, id: CoverId) => {
  if (id === null) return;
  known.set(isbn13, id);
  if (known.size > KNOWN_MAX) known.delete(known.keys().next().value!);
};
// isbn -> lookup in progress, so a lookup is only made once at a time
const inFlight = new Map<string, Promise<CoverId>>();
// lookups waiting for the next batch
let waiting: Waiting[] = [];
let gatherTimer: NodeJS.Timeout | null = null;
let pausedUntil = 0;
// batches go to Open Library one after another, never side by side
let upstream: Promise<void> = Promise.resolve();

// where the browser asks for a cover; answered by the cover route
export const coverPath = (isbn13: string) => `/api/prices/cover/${isbn13}`;

export function editionCoverId(isbn13: string): Promise<CoverId> {
  if (known.has(isbn13)) return Promise.resolve(known.get(isbn13) ?? null);
  const pending = inFlight.get(isbn13);
  if (pending) return pending;

  const lookup = new Promise<CoverId>((resolve, reject) => {
    waiting.push({ isbn13, resolve, reject });
    gatherTimer ??= setTimeout(sendBatch, GATHER_MS);
  });
  inFlight.set(isbn13, lookup);
  // a failed lookup is forgotten so it's tried again later
  lookup
    .then((id) => remember(isbn13, id))
    .catch(() => {})
    .finally(() => inFlight.delete(isbn13));
  return lookup;
}

async function sendBatch() {
  gatherTimer = null;
  const batch = waiting;
  waiting = [];
  const settle = (isbn13: string, outcome: CoverId | Error) =>
    batch
      .filter((w) => w.isbn13 === isbn13)
      .forEach((w) =>
        outcome instanceof Error ? w.reject(outcome) : w.resolve(outcome),
      );
  let isbns = [...new Set(batch.map((w) => w.isbn13))];

  // most answers are already in the database
  try {
    const rows = await priceQueries.getCoverIds(isbns);
    for (const row of rows) settle(row.isbn13.trim(), row.coverId);
    const cached = new Set(rows.map((row) => row.isbn13.trim()));
    isbns = isbns.filter((i) => !cached.has(i));
  } catch (e) {
    console.error("cover cache read failed:", (e as Error).message);
  }
  if (isbns.length === 0) return;

  for (let i = 0; i < isbns.length; i += BATCH_SIZE) {
    const chunk = isbns.slice(i, i + BATCH_SIZE);
    upstream = upstream.then(() =>
      lookUpChunk(chunk).then(
        (ids) => chunk.forEach((isbn) => settle(isbn, ids.get(isbn) ?? null)),
        (e: Error) => chunk.forEach((isbn) => settle(isbn, e)),
      ),
    );
  }
}

type Editions = Record<string, { cover?: { medium?: string; large?: string } }>;

async function lookUpChunk(isbns: string[]): Promise<Map<string, CoverId>> {
  const wait = pausedUntil - Date.now();
  if (wait > 0) throw new CoverLookupPaused(wait);

  const url = new URL(BOOKS_URL);
  url.searchParams.set("bibkeys", isbns.map((i) => `ISBN:${i}`).join(","));
  url.searchParams.set("jscmd", "data");
  url.searchParams.set("format", "json");

  let res: Response;
  try {
    res = await openLibraryFetch(url, 15_000);
  } catch (e) {
    // a refused connection is how Open Library's block looks from here
    pausedUntil = Date.now() + DEFAULT_PAUSE_MS / 2;
    throw e;
  }
  if (res.status === 429 || res.status === 503) {
    const retryAfter = Number(res.headers.get("Retry-After"));
    const pause = retryAfter > 0 ? retryAfter * 1000 : DEFAULT_PAUSE_MS;
    pausedUntil = Date.now() + pause;
    throw new CoverLookupPaused(pause);
  }
  if (!res.ok) throw new Error(`Open Library responded ${res.status}`);

  const editions = (await res.json()) as Editions;
  const ids = new Map<string, CoverId>(
    isbns.map((isbn) => {
      const cover = editions[`ISBN:${isbn}`]?.cover;
      const match = (cover?.medium ?? cover?.large ?? "").match(/\/id\/(\d+)-/);
      return [isbn, match ? Number(match[1]) : null];
    }),
  );
  priceQueries
    .saveCoverIds([...ids])
    .catch((e: Error) => console.error("cover cache write failed:", e.message));
  return ids;
}

type CoverSize = "M" | "L";

export const coverImageUrl = (id: number, size: CoverSize = "M") =>
  `https://covers.openlibrary.org/b/id/${id}-${size}.jpg`;

// the same cover found by ISBN on the image host; rate limited per visitor,
// so only a fallback. default=false makes a missing cover a 404, not a blank
export const isbnCoverImageUrl = (isbn13: string, size: CoverSize = "M") =>
  `https://covers.openlibrary.org/b/isbn/${isbn13}-${size}.jpg?default=false`;

// ---------- Google Books, for editions Open Library has no cover for ----------

// About half of the US volumes we list have no cover on Open Library.
// Hardcover is asked first (below, by ISBN), then Google Books. Asked only for those, once per edition (the
// answer is kept in edition_covers; a "none" is asked again after 30 days),
// and never more than COVER_LOOKUPS_A_DAY a day, counted in api_usage like
// the stores' budgets: Google Books allows about 1,000 calls a day for the
// whole site, and the catalog lookups need most of them.
const GOOGLE_URL = "https://www.googleapis.com/books/v1/volumes";
const COVER_LOOKUPS_A_DAY = 300;
const RETRY_NONE_MS = 30 * 24 * 60 * 60 * 1000;
const coverDay = () => new Date().toISOString().slice(0, 10);
const googleCoverLabel = (day = coverDay()) => `gbcover:${day}`;

// the thumbnail Google gives is 128px wide; its image host serves a sharper
// one when asked for a size (fife), and only over https
const sharper = (thumbnail: string) =>
  `${thumbnail.replace(/^http:/, "https:").replace(/&edge=curl/, "")}&fife=w400-h600`;

// A saved fallback cover that turned out unusable (its picture gone, or
// not a cover at all: a photo of the book): forgotten, so Google is asked
// next time. When Hardcover was asked stays, so it isn't asked again soon;
// a Hardcover picture is remembered as turned down, so asking it again
// later never saves the same one
export const forgetFallbackCover = async (isbn13: string, url: string) => {
  thumbnails.delete(isbn13);
  // the publisher's picture through PRH that isn't a cover: not offered again
  await prisma.trustedBook.updateMany({
    where: { isbn13, coverUrl: url },
    data: { coverUrl: null },
  });
  return prisma.editionCover.updateMany({
    where: { isbn13, fallbackUrl: url },
    data: {
      fallbackUrl: null,
      ...(HARDCOVER_COVER.test(url) ? { hardcoverRejectedUrl: url } : {}),
    },
  });
};

// A saved Google cover at another width. Its image host makes any width
// (up to its own scan's), and a different width is only a different
// address: it costs none of the day's lookups
export const googleCoverAt = (url: string, width: number) => {
  const sized = `fife=w${width}-h${Math.round(width * 1.5)}`;
  return /[?&]fife=[^&]*/.test(url)
    ? url.replace(/([?&])fife=[^&]*/, `$1${sized}`)
    : `${url}&${sized}`;
};

// ---------- AniList, for a series' cover ----------

// A series cover on AniList's image host (coverHosts.ts has the shapes)
// AniList's medium is 230px wide
const ANILIST_MEDIUM = 230;

// The AniList pictures to resize from, for a cover wanted at `width`, best
// first: its medium when that's wide enough, else its large; then the size
// saved on the shelf entry, which is known to exist. (An older cover has no
// large at all: "The History of the West Wing" answered 404 for it, and the
// page showed an empty frame.) Empty for any address that isn't an AniList
// cover
export function anilistSources(url: string, width: number): string[] {
  const found = url.match(ANILIST_COVER);
  if (!found) return [];
  const [, base, saved, file] = found;
  const wanted = width <= ANILIST_MEDIUM ? "medium" : "large";
  const sizes = wanted === saved ? [saved] : [wanted, saved];
  return sizes.map((size) => `${base}${size}${file}`);
}

// ---------- the other catalogs' series covers (prices/seriesSources.ts) ----------

// MangaUpdates' covers (one size, about 160px wide) and Hardcover's, only
// in the shapes coverHosts.ts allows

// A series cover from any catalog we take them from, to resize from: AniList's
// at the size that fits, the others as they are. Empty for anything else
export function catalogSources(url: string, width: number): string[] {
  const anilist = anilistSources(url, width);
  if (anilist.length) return anilist;
  return MANGAUPDATES_COVER.test(url) ||
    HARDCOVER_COVER.test(url) ||
    MANGADEX_COVER.test(url)
    ? [url]
    : [];
}

// ---------- Hardcover, by ISBN, before Google ----------

// Hardcover holds each volume as its own edition: asked by ISBN, the exact
// book, up to 50 in one call. Lookups made within GATHER_MS of each other
// (a series page's covers, and its warm-up below) go out together, and an
// edition already being asked about isn't asked twice
type HardcoverAnswer = HardcoverCover | null | undefined;
let hardcoverWaiting = new Map<string, (answer: HardcoverAnswer) => void>();
let hardcoverTimer: NodeJS.Timeout | null = null;
const hardcoverPending = new Map<string, Promise<HardcoverAnswer>>();

// a picture narrower than this is a thumbnail: blurry at a card's size, so
// Google's (which it makes at any width its scan has) is preferred
const SMALL_WIDTH = 200;
export const isSmall = (cover: HardcoverCover) =>
  cover.width != null && cover.width < SMALL_WIDTH;

// Hardcover thumbnails a series page found and didn't save (the cover route
// weighs each against Google's): remembered here, so a page opened again
// doesn't ask Hardcover about them every time. In memory only: after a
// restart, one is asked again once
const thumbnails = new Map<string, { cover: HardcoverCover; at: number }>();
const THUMBNAILS_KEPT = 5000;
function rememberThumbnail(isbn13: string, cover: HardcoverCover) {
  thumbnails.delete(isbn13);
  thumbnails.set(isbn13, { cover, at: Date.now() });
  if (thumbnails.size > THUMBNAILS_KEPT)
    thumbnails.delete(thumbnails.keys().next().value!);
}
const rememberedThumbnail = (isbn13: string) => {
  const kept = thumbnails.get(isbn13);
  return kept && Date.now() - kept.at < RETRY_NONE_MS ? kept.cover : null;
};

async function sendHardcoverBatch() {
  hardcoverTimer = null;
  const batch = hardcoverWaiting;
  hardcoverWaiting = new Map();
  const covers = await hardcoverEditionCovers([...batch.keys()]).catch(
    (e: Error) => {
      console.error("hardcover covers failed:", e.message);
      return new Map<string, HardcoverCover | null>();
    },
  );
  // one left out couldn't be asked: not known. One in a shape the cover
  // route can't send counts as none
  for (const [isbn13, done] of batch) {
    const cover = covers.get(isbn13);
    done(
      cover === undefined
        ? undefined
        : cover && HARDCOVER_COVER.test(cover.url)
          ? cover
          : null,
    );
  }
}

// An edition's cover on Hardcover: its picture, null when it has none, or
// undefined when Hardcover couldn't be asked
function hardcoverCoverOf(isbn13: string): Promise<HardcoverAnswer> {
  const pending = hardcoverPending.get(isbn13);
  if (pending) return pending;
  const asked = new Promise<HardcoverAnswer>((done) => {
    hardcoverWaiting.set(isbn13, done);
    hardcoverTimer ??= setTimeout(sendHardcoverBatch, GATHER_MS);
  }).finally(() => hardcoverPending.delete(isbn13));
  hardcoverPending.set(isbn13, asked);
  return asked;
}

const askedLately = (at: Date | null | undefined) =>
  Boolean(at && Date.now() - at.getTime() < RETRY_NONE_MS);

// keeps what Hardcover said of an edition, on the row Open Library's
// answer made (only asked once there is one): a new row would read as
// "Open Library has none" (getCoverIds, hasNoCover)
const saveHardcoverAnswer = (isbn13: string, url: string | null) =>
  prisma.editionCover.updateMany({
    where: { isbn13 },
    data: {
      ...(url ? { fallbackUrl: url } : {}),
      hardcoverCheckedAt: new Date(),
    },
  });

const asking = new Map<string, Promise<string | null | undefined>>();

// An edition's cover when Open Library has none: Hardcover's, else the
// publisher's own through PRH (a trusted book's, saved by the release fill
// once PRH said it has the picture: Kodansha's and Dark Horse's preorders
// too), else Google Books'. A Hardcover thumbnail (under SMALL_WIDTH) only
// when Google has none. `ask`: false gives only a cover already found (a crawler's
// request, or a list of covers, never spends a lookup). The answer: the
// cover's address, null when neither has one, or undefined when we don't
// know (not asked: a crawler, today's lookups used up, a site down). Only a
// known answer may be kept by a cache
export function fallbackCover(
  isbn13: string,
  { ask = true }: { ask?: boolean } = {},
): Promise<string | null | undefined> {
  const pending = asking.get(isbn13);
  if (pending) return pending;
  const lookup = (async () => {
    const [saved, trusted] = await Promise.all([
      prisma.editionCover.findUnique({ where: { isbn13 } }),
      prisma.trustedBook
        .findUnique({ where: { isbn13 }, select: { coverUrl: true } })
        .catch(() => null),
    ]);
    if (saved?.fallbackUrl) return saved.fallbackUrl;
    const publishers = isPrhCover(trusted?.coverUrl) ? trusted!.coverUrl : null;
    // Hardcover counts as asked when there's no key to ask it with
    const hardcoverAsked =
      !hasHardcover() || Boolean(saved?.hardcoverCheckedAt);
    if (!ask)
      return (
        publishers ??
        (hardcoverAsked && saved?.fallbackCheckedAt ? null : undefined)
      );

    // Hardcover once Open Library's answer is saved, so its own is kept.
    // A thumbnail isn't saved yet: only once Google is known to have none
    // (below), so a day Google couldn't be asked never makes it the cover
    // for good. Till then it's remembered here
    let hardcover: HardcoverAnswer = null;
    if (saved && hasHardcover()) {
      const remembered = rememberedThumbnail(isbn13);
      if (remembered) hardcover = remembered;
      else if (!askedLately(saved.hardcoverCheckedAt)) {
        hardcover = await hardcoverCoverOf(isbn13);
        // the one the cover route turned down before: none
        if (hardcover && hardcover.url === saved.hardcoverRejectedUrl)
          hardcover = null;
        const small = hardcover ? isSmall(hardcover) : false;
        if (hardcover && small) rememberThumbnail(isbn13, hardcover);
        if (hardcover !== undefined)
          await saveHardcoverAnswer(
            isbn13,
            hardcover && !small ? hardcover.url : null,
          );
      }
      if (hardcover && !isSmall(hardcover)) return hardcover.url;
    }
    if (publishers) return publishers;
    // Google's, else Hardcover's thumbnail: kept for good only when Google
    // has none. Google's "none" when Hardcover couldn't be asked: not known
    // yet
    const google = await googleCover(isbn13, saved?.fallbackCheckedAt).catch(
      () => undefined,
    );
    if (google) return google;
    if (hardcover) {
      if (google === null) {
        await saveHardcoverAnswer(isbn13, hardcover.url);
        thumbnails.delete(isbn13);
      }
      return hardcover.url;
    }
    return hardcover === undefined ? undefined : google;
  })();
  asking.set(isbn13, lookup);
  return lookup.finally(() => asking.delete(isbn13));
}

// Google Books' cover of an edition, as fallbackCover's last try: its
// address, null when it has none, undefined when not asked
async function googleCover(
  isbn13: string,
  checkedAt: Date | null | undefined,
): Promise<string | null | undefined> {
  if (askedLately(checkedAt)) return null;
  const day = coverDay();
  // today's share used: not known yet, asked again another day
  if (
    !(await priceQueries.claimApiCall(
      googleCoverLabel(day),
      COVER_LOOKUPS_A_DAY,
      `${day.slice(0, 7)}-01`,
    ))
  )
    return undefined;
  const url = new URL(GOOGLE_URL);
  url.searchParams.set("q", `isbn:${isbn13}`);
  url.searchParams.set("fields", "items(volumeInfo/imageLinks/thumbnail)");
  if (config.GOOGLE_BOOKS_API_KEY)
    url.searchParams.set("key", config.GOOGLE_BOOKS_API_KEY);
  // the background's share of Google used up: asked another day
  if (!(await mayCallGoogle())) return undefined;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  // out of quota or down: nothing saved, so it's asked another time
  if (!res.ok) return undefined;
  const body = (await res.json()) as {
    items?: { volumeInfo?: { imageLinks?: { thumbnail?: string } } }[];
  };
  const thumbnail = body.items?.[0]?.volumeInfo?.imageLinks?.thumbnail;
  const found = thumbnail ? sharper(thumbnail) : null;
  await prisma.editionCover.upsert({
    where: { isbn13 },
    create: {
      isbn13,
      coverId: null,
      fallbackUrl: found,
      fallbackCheckedAt: new Date(),
    },
    // Google's "none" never wipes a cover Hardcover gave meanwhile
    update: {
      ...(found ? { fallbackUrl: found } : {}),
      fallbackCheckedAt: new Date(),
    },
  });
  return found;
}

// A series page's volumes that Open Library has no cover for, asked of
// Hardcover in one go (through the same queue as the covers the page asks
// for, so none is asked twice), so its vol. 1 (the series' English cover,
// englishCover.ts) and the rest are ready before anyone opens them. Only
// Hardcover: Google is asked one edition at a time, when it's shown. A
// thumbnail isn't kept here: the cover route weighs it against Google's
export async function warmHardcoverCovers(isbns: string[]) {
  if (!hasHardcover() || !isbns.length) return;
  const rows = await prisma.editionCover.findMany({
    where: { isbn13: { in: isbns }, coverId: null, fallbackUrl: null },
  });
  const turnedDown = new Map(
    rows.map((r) => [r.isbn13, r.hardcoverRejectedUrl]),
  );
  const wanted = rows
    .filter((r) => !askedLately(r.hardcoverCheckedAt))
    .map((r) => r.isbn13)
    .filter((isbn13) => !rememberedThumbnail(isbn13));
  await Promise.all(
    wanted.map(async (isbn13) => {
      let cover = await hardcoverCoverOf(isbn13);
      // the one the cover route turned down before: none
      if (cover && cover.url === turnedDown.get(isbn13)) cover = null;
      if (cover === undefined) return;
      if (cover && isSmall(cover)) rememberThumbnail(isbn13, cover);
      else await saveHardcoverAnswer(isbn13, cover?.url ?? null);
    }),
  );
}

// for the tests
export const forgetThumbnails = () => thumbnails.clear();
