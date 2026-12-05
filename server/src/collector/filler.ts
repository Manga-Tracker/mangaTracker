// Background pricing: volumes on readers' shelves that eBay's own API has
// never looked at get a look, one every few minutes, so shelf values and
// "to finish" totals become real prices instead of estimates. eBay's API is
// free; this only spends spare daily calls (PRICE_FILL_DAILY volumes, and
// only while eBay's day is under EBAY_SHARE used, leaving the rest to page
// visits). It runs the same check a volume page does (fetchProviders, the
// free sources only: eBay, and Books-A-Million and Better World Books when
// set up), marked as a
// background one so the home page's "recently checked" leaves it out. To buy
// lists come before shelves, then the books of the series' editions (an
// out-of-print VIZBIG only gets a price this way, as nobody opens its
// page). Once every one of those volumes has had a look,
// it prices the most popular series' volumes nobody has opened
// (popularQueue), then keeps priced volumes fresh, the ones people are
// waiting on first (staleQueue).
//
// Canada gets its own share alongside (CANADA_FILL_DAILY volumes a day, 50):
// the same volumes in the same order (pricingQueue), looked at on eBay.ca,
// so Canadians see Canadian prices on their shelves and series pages too
// (fillCanadaOne).
// Only eBay's free API: the background never spends a paid search.
//
// What it shares with the other two jobs is in fillShared.ts.
import config from "../config/config.js";
import { checkCanada, dueGroups } from "../prices/canada/canadaPrices.js";
import { prisma } from "../config/prisma.js";
import priceQueries, {
  tablesOf,
  type Country,
} from "../models/priceQueries.js";
import { monthOf } from "../models/apiAllowance.js";
import { ebayApiEnabled, ebayDay } from "../prices/providers/ebay.js";
import {
  checkAlone,
  dueProviders,
  fetchProviders,
  getOrCreateBook,
} from "../prices/service.js";
import {
  DAY_MS,
  editionBooks,
  fillSwitchOn,
  neverLooked,
  olderThan,
  popularVolumes,
  shelfVolumes,
  startEvery,
  toBuyVolumes,
  triedLately,
  watchedVolumes,
  paced,
} from "./fillShared.js";

const EVERY_MS = 5 * 60_000;
// a To buy book someone named a price for (and gets alerts on): looked at
// this often, ahead of everything else, so their alert comes soon after the
// price does
export const WATCHED_MS = 6 * 60 * 60_000;
// the queue is rebuilt now and then, not on every run
const QUEUE_MS = 60 * 60_000;
// page visits come first: the background stops once eBay's day is this far
// gone, leaving the rest of the allowance to people opening volumes
const EBAY_SHARE = 0.6;

// the day's share is counted by eBay's own day (midnight Pacific: ebayDay)
export const fillLabel = (day = ebayDay()) => `price-fill:${day}`;

const ebayHeadroom = () => {
  const day = ebayDay();
  return priceQueries.anyCallsLeft(
    [`ebay:${day}`],
    Math.floor(config.EBAY_DAILY_LIMIT * EBAY_SHARE),
    monthOf(day),
  );
};

export const fillerOn = () => fillSwitchOn() && ebayApiEnabled();

// tried lately, whatever came of it: a volume that fails doesn't hold up the
// queue, and gets another go a day later
const tried = triedLately();
let queue: { at: number; isbns: string[] } = { at: 0, isbns: [] };
// the watched ones (WATCHED_MS) have their own, shorter wait, and at most
// this much of the day's share: past it they wait in the queue like any
// volume, so a long list of named prices never stops the rest being priced
const WATCHED_SHARE = 0.5;
export const watchedLabel = (country: Country, day = ebayDay()) =>
  `price-fill-watched-${country}:${day}`;
// watched books' part of the day's share: half, and never nothing while
// the share allows any (a share of 1 still has its one look)
const watchedPart = (country: Country) => {
  const share = paced(
    country === "ca" ? config.CANADA_FILL_DAILY : config.PRICE_FILL_DAILY,
  );
  return share > 0 ? Math.max(1, Math.floor(share * WATCHED_SHARE)) : 0;
};
const triedWatched = triedLately(WATCHED_MS);
const triedWatchedInCanada = triedLately(WATCHED_MS);
let watched: Record<Country, { at: number; isbns: string[] }> = {
  us: { at: 0, isbns: [] },
  ca: { at: 0, isbns: [] },
};

export const resetFiller = () => {
  tried.clear();
  triedWatched.clear();
  triedWatchedInCanada.clear();
  queue = { at: 0, isbns: [] };
  watched = { us: { at: 0, isbns: [] }, ca: { at: 0, isbns: [] } };
};

// a watched book due a look, if any: the list is read again every half hour.
// None once watched books have had their part of today's share
async function watchedDue(
  country: Country,
  wait: ReturnType<typeof triedLately>,
  now: number,
) {
  const day = ebayDay();
  const left = await priceQueries
    .anyCallsLeft(
      [watchedLabel(country, day)],
      watchedPart(country),
      monthOf(day),
    )
    .catch(() => false);
  if (!left) return undefined;
  if (now - watched[country].at > 30 * 60_000)
    watched[country] = {
      at: now,
      isbns: await watchedVolumes(country).catch(() => []),
    };
  return watched[country].isbns.find((isbn) => wait.isDue(isbn, now));
}

// the volumes a country's eBay has never looked at: To buy lists first, then
// shelves, owned ones before the ones still to get, then the books of the
// series' editions (fillShared.ts editionBooks)
export async function fillQueue(
  now = new Date(),
  country: Country = "us",
): Promise<string[]> {
  const [wanted, { owned, missing }, editions] = await Promise.all([
    toBuyVolumes(now),
    shelfVolumes(now),
    editionBooks(now).catch(() => []),
  ]);
  return neverLooked(
    [...wanted, ...owned, ...missing, ...editions],
    "ebay",
    country,
  );
}

// how many of the most popular series' volumes a queue takes
const POPULAR_BATCH = 500;

// the ones of those eBay has never looked at
export async function popularQueue(
  now = new Date(),
  country: Country = "us",
): Promise<string[]> {
  const waiting = await neverLooked(await popularVolumes(now), "ebay", country);
  return waiting.slice(0, POPULAR_BATCH);
}

// Then keeping prices fresh. A day's share is a few hundred volumes, far
// fewer than the site has priced, so the ones people are waiting on go
// first:
//   1. To buy lists       over 3 days old
//   2. shelves            over 3 days old
//   3. opened by a person over 3 days old (its page, in the last 30 days:
//                         books.opened_at, never a search engine's visit)
//   4. everything else    over 5 days old: still inside the week a price
//                         counts as fresh (models/priceAge.ts), and it
//                         leaves more of the share for the first three
// each oldest first. The last two are the pages search engines send people
// to, and a crawler's visit never sets off a check, so without this they'd
// only refresh when a person came
const STALE_MS = 3 * DAY_MS;
const REST_STALE_MS = 5 * DAY_MS;
const STALE_BATCH = 300;

const OPENED_LATELY_MS = 30 * DAY_MS;

// volumes whose eBay look is over this old, oldest first. `byAPerson`: only
// the ones whose page a person opened lately
async function anyOlderThan(
  ms: number,
  country: Country,
  now: Date,
  byAPerson = false,
) {
  const { checks } = tablesOf(country);
  const before = new Date(now.getTime() - ms);
  const openedSince = new Date(now.getTime() - OPENED_LATELY_MS);
  const rows = byAPerson
    ? await prisma.$queryRaw<{ isbn13: string }[]>`
        SELECT c.isbn13 FROM ${checks} c
        JOIN books b USING (isbn13)
        WHERE c.source = 'ebay' AND c.checked_at < ${before}
          AND b.opened_at > ${openedSince}
        ORDER BY c.checked_at ASC
        LIMIT ${STALE_BATCH}
      `
    : await prisma.$queryRaw<{ isbn13: string }[]>`
        SELECT isbn13 FROM ${checks}
        WHERE source = 'ebay' AND checked_at < ${before}
        ORDER BY checked_at ASC
        LIMIT ${STALE_BATCH}
      `;
  return rows.map((r) => r.isbn13.trim());
}

export async function staleQueue(
  now = new Date(),
  country: Country = "us",
): Promise<string[]> {
  const [wanted, { owned, missing }] = await Promise.all([
    toBuyVolumes(now),
    shelfVolumes(now),
  ]);
  const at = now.getTime();
  const [toBuy, shelf, opened, rest] = await Promise.all([
    olderThan(wanted, STALE_MS, country, at),
    olderThan([...owned, ...missing], STALE_MS, country, at),
    anyOlderThan(STALE_MS, country, now, true),
    anyOlderThan(REST_STALE_MS, country, now),
  ]);
  return [...new Set([...toBuy, ...shelf, ...opened, ...rest])].slice(
    0,
    STALE_BATCH,
  );
}

// a country's whole queue, in order: never looked at (To buy, shelves, the
// popular series), then the stale ones
export async function pricingQueue(
  now = new Date(),
  country: Country = "us",
): Promise<string[]> {
  const [never, popular, stale] = await Promise.all([
    fillQueue(now, country),
    popularQueue(now, country).catch(() => []),
    staleQueue(now, country),
  ]);
  return [...new Set([...never, ...popular, ...stale])];
}

class ShareUsed extends Error {}

// one volume, if one is waiting and there are calls to spare. What happened,
// for the logs and the tests
export async function fillOne(
  now = Date.now(),
): Promise<"off" | "budget" | "done" | "nothing" | { isbn13: string }> {
  if (!fillerOn()) return "off";
  if (!(await ebayHeadroom().catch(() => false))) return "budget";
  if (now - queue.at > QUEUE_MS)
    queue = { at: now, isbns: await pricingQueue(new Date(now)) };
  // a watched To buy book first, on its own shorter wait
  const watchedIsbn = await watchedDue("us", triedWatched, now);
  const isbn13 =
    watchedIsbn ?? queue.isbns.find((isbn) => tried.isDue(isbn, now));
  if (!isbn13) return "nothing";
  const wait = watchedIsbn ? triedWatched : tried;
  const freshFor = watchedIsbn ? WATCHED_MS : STALE_MS;
  wait.mark(isbn13, now);
  // a book no catalog knows can't be priced: no share spent on it (it waits
  // a day like any volume tried). Made before the check's transaction, not
  // in it: making it can mean waiting on Open Library, and the wait used up
  // the transaction's minute ("A commit cannot be executed on an expired
  // transaction")
  const book = await getOrCreateBook(isbn13);
  if (!book) return { isbn13 };
  // One check of a volume at a time: none while a page visit's is running in
  // this server, and none while another server is pricing it (a database
  // lock held for the check). Looked at since the queue was built: skipped
  try {
    await checkAlone(isbn13, () =>
      prisma.$transaction(
        async (tx) => {
          const [lock] = await tx.$queryRaw<{ got: boolean }[]>`
            SELECT pg_try_advisory_xact_lock(hashtext(${`price-fill:${isbn13}`})) AS got`;
          if (!lock?.got) return;
          const looked = await tx.priceSourceCheck.findFirst({
            where: { isbn13, source: "ebay" },
          });
          // looked at since the queue was built (or lately enough): skipped
          if (looked && now - looked.checkedAt.getTime() < freshFor) return;
          // the free stores due for it, as a page visit asks them: Books-A-
          // Million and Better World Books aren't asked again when another
          // job priced it lately (newPriceFiller.ts, usedFiller.ts)
          const due = await dueProviders(
            isbn13,
            true,
            watchedIsbn ? WATCHED_MS : undefined,
          );
          if (!due.length) return;
          // today's share of volumes, taken before looking. A watched
          // book takes its own part first: gone meanwhile (another
          // server), it waits in the queue like any volume
          const day = ebayDay();
          if (
            watchedIsbn &&
            !(await priceQueries.claimApiCall(
              watchedLabel("us", day),
              watchedPart("us"),
              monthOf(day),
            ))
          )
            throw new ShareUsed();
          const claimed = await priceQueries.claimApiCall(
            fillLabel(day),
            paced(config.PRICE_FILL_DAILY),
            monthOf(day),
          );
          if (!claimed) {
            // (the watched part it took goes back, unspent)
            if (watchedIsbn)
              await priceQueries.releaseApiCall(
                watchedLabel("us", day),
                monthOf(day),
              );
            throw new ShareUsed();
          }
          await fetchProviders(isbn13, book, due, { background: true });
        },
        // the lock lasts the check: eBay's three searches, a few seconds
        { timeout: 60_000, maxWait: 10_000 },
      ),
    );
  } catch (e) {
    if (e instanceof ShareUsed) {
      // it wasn't looked at: it keeps its place for tomorrow's share
      wait.unmark(isbn13);
      return "done";
    }
    throw e;
  }
  return { isbn13 };
}

// ---------- Canada: eBay.ca, CANADA_FILL_DAILY volumes a day ----------

export const fillCanadaLabel = (day = ebayDay()) => `price-fill-ca:${day}`;

// the same volumes the US share looks at, in the same order, on eBay.ca
export const canadaQueue = (now = new Date()) => pricingQueue(now, "ca");

const triedInCanada = triedLately();
let canadaList: { at: number; isbns: string[] } = { at: 0, isbns: [] };

// one Canadian volume, if one is waiting and today's Canadian share and
// eBay's day both have room
export async function fillCanadaOne(
  now = Date.now(),
): Promise<"off" | "budget" | "done" | "nothing" | { isbn13: string }> {
  if (!fillerOn() || config.CANADA_PRICES === "off") return "off";
  if (!(await ebayHeadroom().catch(() => false))) return "budget";
  if (now - canadaList.at > QUEUE_MS)
    canadaList = { at: now, isbns: await canadaQueue(new Date(now)) };
  // a watched To buy book first, on its own shorter wait
  const watchedIsbn = await watchedDue("ca", triedWatchedInCanada, now);
  const isbn13 =
    watchedIsbn ??
    canadaList.isbns.find((isbn) => triedInCanada.isDue(isbn, now));
  if (!isbn13) return "nothing";
  const wait = watchedIsbn ? triedWatchedInCanada : triedInCanada;
  wait.mark(isbn13, now);
  // the Canadian check prices only a book that's stored (canadaPrices.ts
  // runCheck): made first, as the sweep does, and no share spent on one no
  // catalog knows
  if (!(await getOrCreateBook(isbn13).catch(() => null))) return { isbn13 };
  // looked at lately (a page visit): no share spent on it
  const freshFor = watchedIsbn ? WATCHED_MS : undefined;
  if (!(await dueGroups(isbn13, ["ebay"], freshFor)).length) return { isbn13 };
  const day = ebayDay();
  // a watched book's own part first (as fillOne)
  if (
    watchedIsbn &&
    !(await priceQueries.claimApiCall(
      watchedLabel("ca", day),
      watchedPart("ca"),
      monthOf(day),
    ))
  ) {
    wait.unmark(isbn13);
    return "done";
  }
  const claimed = await priceQueries.claimApiCall(
    fillCanadaLabel(day),
    paced(config.CANADA_FILL_DAILY),
    monthOf(day),
  );
  if (!claimed) {
    if (watchedIsbn)
      await priceQueries.releaseApiCall(watchedLabel("ca", day), monthOf(day));
    wait.unmark(isbn13);
    return "done";
  }
  await checkCanada(isbn13, ["ebay"], {
    background: true,
    watchedFor: freshFor,
  });
  return { isbn13 };
}

let timer: ReturnType<typeof setInterval> | null = null;

// started by server.ts, never by the tests
export function startFiller() {
  if (timer || !fillerOn()) return;
  timer = startEvery(
    "Background pricing",
    async () => {
      await fillOne();
      await fillCanadaOne();
    },
    { everyMs: EVERY_MS, firstAfterMs: 60_000 },
  );
  console.log(
    `Background pricing on: up to ${paced(config.PRICE_FILL_DAILY)} US and ${paced(config.CANADA_FILL_DAILY)} Canadian volumes a day (pace ${config.BACKGROUND_PACE})`,
  );
}
