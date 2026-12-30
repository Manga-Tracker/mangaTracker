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
  forgetDealPrices,
  type Country,
} from "../models/priceQueries.js";
import { monthOf } from "../models/apiAllowance.js";
import { ebayApiEnabled, ebayDay } from "../prices/providers/ebay.js";
import { DEALS_OF_A_SERIES, fewOfASeries } from "../prices/shelfDeals.js";
import { withoutRecentPrice } from "../prices/cardPrices.js";
import { FREE_STORES } from "../prices/volumeService.js";
import { dealHidden } from "../owner/ownerPrices.js";
import { seriesOfBook } from "../prices/stores/match.js";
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
  wantedVolumes,
  watchedVolumes,
  paced,
} from "./fillShared.js";
import { emailVolumes } from "./emailVolumes.js";

// often enough for a day's shares to fit in the day: one US volume a run
const EVERY_MS = 3 * 60_000;
// A volume on the deals page is looked at again once its price is this old
// (so about daily): a card opens the store itself, and the one eBay copy
// behind it may have sold. PRICE_FILL_DEALS a day. The volumes readers would
// buy next (fillShared.ts wantedVolumes) are looked at every 3 days, so there
// are deals for their shelves: PRICE_FILL_WANTED a day. Both after the To buy
// lists, before the rest of the queue
export const DEAL_CHECK_MS = 20 * 60 * 60_000;
// a To buy book someone named a price for (and gets alerts on): looked at
// this often, ahead of everything else, so their alert comes soon after the
// price does
export const WATCHED_MS = 6 * 60 * 60_000;
// a volume the weekly email can quote (emailVolumes.ts): looked at again
// once its price is this old, so it's under the email's 3 days
// (digestRules.ts PRICE_FRESH_DAYS) whenever the email goes
export const EMAIL_FRESH_MS = 2 * 24 * 60 * 60_000;
// as many as the deals page works from (prices/pagesService.ts)
const DEALS_LISTED = 480;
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
// `toBuy`: the ones of it on a To buy list
let queue = { at: 0, isbns: [] as string[], toBuy: new Set<string>() };
// the watched ones (WATCHED_MS) have their own, shorter wait, and at most
// this much of the day's share: past it they wait in the queue like any
// volume, so a long list of named prices never stops the rest being priced
const WATCHED_SHARE = 0.5;
export const watchedLabel = (country: Country, day = ebayDay()) =>
  `price-fill-watched-${country}:${day}`;
// watched books' part of the day's share: half, and never nothing while
// the share allows any (a share of 1 still has its one look)
const dayShare = (country: Country) =>
  paced(country === "ca" ? config.CANADA_FILL_DAILY : config.PRICE_FILL_DAILY);
// whether a country's share of today has any left
const shareLeft = (country: Country) => {
  const day = ebayDay();
  return priceQueries
    .anyCallsLeft(
      [country === "ca" ? fillCanadaLabel(day) : fillLabel(day)],
      dayShare(country),
      monthOf(day),
    )
    .catch(() => false);
};
const watchedPart = (country: Country) => {
  const share = dayShare(country);
  return share > 0 ? Math.max(1, Math.floor(share * WATCHED_SHARE)) : 0;
};
const triedWatched = triedLately(WATCHED_MS);
const triedWatchedInCanada = triedLately(WATCHED_MS);
// the deals' looks and the wanted volumes', each counted apart
export const dealsLabel = (day = ebayDay()) => `price-fill-deals:${day}`;
export const wantedLabel = (day = ebayDay()) => `price-fill-wanted:${day}`;
const ofItsOwn = (most: number) =>
  config.BACKGROUND_PACE === "off" ? 0 : most;
const triedDeals = triedLately(DEAL_CHECK_MS);
const triedWanted = triedLately();
// everyone's next volumes (read every hour), and the ones the weekly email
// can quote (emailVolumes.ts: every few hours, as it reads each of those
// readers' latest series)
let wantedList: { at: number; isbns: string[] } = { at: 0, isbns: [] };
const EMAIL_LIST_MS = 6 * 60 * 60_000;
const RETRY_EMAIL_LIST_MS = 10 * 60_000;
let forEmailList: { at: number; isbns: string[] } = { at: 0, isbns: [] };
// a look with a part of the day of its own
type OwnLook = {
  isbn13: string;
  wait: ReturnType<typeof triedLately>;
  freshFor: number;
  label: typeof dealsLabel;
  most: number;
};
let watched: Record<Country, { at: number; isbns: string[] }> = {
  us: { at: 0, isbns: [] },
  ca: { at: 0, isbns: [] },
};

export const resetFiller = () => {
  forgetDealPrices();
  tried.clear();
  triedWatched.clear();
  triedDeals.clear();
  triedWanted.clear();
  wantedList = { at: 0, isbns: [] };
  forEmailList = { at: 0, isbns: [] };
  triedWatchedInCanada.clear();
  queue = { at: 0, isbns: [], toBuy: new Set() };
  watched = { us: { at: 0, isbns: [] }, ca: { at: 0, isbns: [] } };
};

// a watched book due a look, if any: the list is read again every half hour.
// None once watched books have had their part of today's share, or the share
// itself is gone (one picked then would hold up the looks after it)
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
  if (!left || !(await shareLeft(country))) return undefined;
  if (now - watched[country].at > 30 * 60_000)
    watched[country] = {
      at: now,
      isbns: await watchedVolumes(country).catch(() => []),
    };
  return watched[country].isbns.find((isbn) => wait.isDue(isbn, now));
}

const roomIn = (label: typeof dealsLabel, most: number) => {
  const day = ebayDay();
  return priceQueries
    .anyCallsLeft([label(day)], ofItsOwn(most), monthOf(day))
    .catch(() => false);
};

// the volumes readers need next, the ones the weekly email can quote first
async function wantedNow(now: number) {
  if (now - forEmailList.at > EMAIL_LIST_MS)
    forEmailList = await emailVolumes(new Date(now)).then(
      (isbns) => ({ at: now, isbns }),
      (e: unknown) => {
        console.error("email volumes:", e);
        // asked again in a while, not after a whole 6 hours
        return { at: now - EMAIL_LIST_MS + RETRY_EMAIL_LIST_MS, isbns: [] };
      },
    );
  if (now - wantedList.at > QUEUE_MS)
    wantedList = {
      at: now,
      isbns: await wantedVolumes(new Date(now)).catch(() => []),
    };
  return {
    isbns: [...new Set([...forEmailList.isbns, ...wantedList.isbns])],
    forEmail: new Set(forEmailList.isbns),
  };
}

// A deal due another look, if any, the longest unchecked first: the ones
// readers see, so the top of the page (as many as a day can look at, a few
// to a series) and the ones somebody needs next. One too old to be shown is
// still known (priceLists.ts), so it can come back
async function dealDue(now: number): Promise<OwnLook | undefined> {
  if (!(await roomIn(dealsLabel, config.PRICE_FILL_DEALS))) return undefined;
  const [deals, wanted] = await Promise.all([
    priceQueries.getDeals(DEALS_LISTED).catch(() => []),
    wantedNow(now),
  ]);
  const needed = new Set(wanted.isbns);
  const top = new Set(
    fewOfASeries(deals, (d) => seriesOfBook(d.title), DEALS_OF_A_SERIES).slice(
      0,
      config.PRICE_FILL_DEALS,
    ),
  );
  const isbn13 = deals
    // another store's price can't be asked again here, and one the owner hid
    // isn't shown
    .filter((d) => FREE_STORES.has(d.source) && !dealHidden(d.isbn13))
    .filter((d) => top.has(d) || needed.has(d.isbn13.trim()))
    .filter((d) => now - d.fetchedAt.getTime() >= DEAL_CHECK_MS)
    .sort((a, b) => a.fetchedAt.getTime() - b.fetchedAt.getTime())
    .map((d) => d.isbn13.trim())
    .find((isbn) => triedDeals.isDue(isbn, now));
  return isbn13
    ? {
        isbn13,
        wait: triedDeals,
        freshFor: DEAL_CHECK_MS,
        label: dealsLabel,
        most: config.PRICE_FILL_DEALS,
      }
    : undefined;
}

// a volume readers need next: the first never looked at, else the one looked
// at longest ago, if over 3 days (so a long list gets round to all of it).
// The weekly email's volumes come first, and are due after 2 days
// (EMAIL_FRESH_MS)
async function wantedDue(now: number): Promise<OwnLook | undefined> {
  if (!(await roomIn(wantedLabel, config.PRICE_FILL_WANTED))) return undefined;
  const wanted = await wantedNow(now);
  const isbns = wanted.isbns.filter((i) => triedWanted.isDue(i, now));
  const looks = isbns.length
    ? await prisma.priceSourceCheck.findMany({
        where: { isbn13: { in: isbns }, source: "ebay" },
        select: { isbn13: true, checkedAt: true },
        orderBy: { checkedAt: "asc" },
      })
    : [];
  const looked = new Set(looks.map((l) => l.isbn13.trim()));
  // one the weekly email can quote once its look is 2 days old, so it's
  // under 3 by the email; the rest after 3 days
  const staleAfter = (isbn: string) =>
    wanted.forEmail.has(isbn) ? EMAIL_FRESH_MS : STALE_MS;
  const stale = looks
    .map((l) => ({ isbn: l.isbn13.trim(), at: l.checkedAt.getTime() }))
    .filter((l) => now - l.at > staleAfter(l.isbn));
  // the longest unchecked first, whichever list it's on: the email's are due
  // a day sooner, which is all their head start is, so with many readers
  // they share the day's part rather than take it all
  const isbn13 = isbns.find((isbn) => !looked.has(isbn)) ?? stale[0]?.isbn;
  return isbn13
    ? {
        isbn13,
        wait: triedWanted,
        freshFor: staleAfter(isbn13),
        label: wantedLabel,
        most: config.PRICE_FILL_WANTED,
      }
    : undefined;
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
//   3. an edition's book with no recent price (blankEditions), in turn with
//   4. opened by a person over 3 days old (its page, in the last 30 days:
//                         books.opened_at, never a search engine's visit)
//   5. everything else    over 5 days old: still inside the week a price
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

// the series' edition books asked again, after the ones people opened and
// a few at a time: a book's price shows for 30 days, and most are only ever
// looked at once. US only: Canada's day is small, and the editions are US
// books
const EDITION_STALE_MS = 21 * DAY_MS;
const EDITIONS_A_QUEUE = 40;
// The ones whose card has nothing from the last 30 days (an old price, or
// none) don't wait behind the opened pages, which alone can fill a queue:
// they take turns with them. Two weeks between looks, so a book nobody sells
// isn't asked about over and over
const BLANK_EDITION_STALE_MS = 14 * DAY_MS;
// the longest unchecked looked through for them
const EDITIONS_LOOKED_THROUGH = 600;
const blankEditions = async (
  editions: string[],
  country: Country,
  now: number,
) =>
  (
    await withoutRecentPrice(
      (await olderThan(editions, BLANK_EDITION_STALE_MS, country, now)).slice(
        0,
        EDITIONS_LOOKED_THROUGH,
      ),
      country,
    )
  ).slice(0, EDITIONS_A_QUEUE);

// one of each in turn, then what's left of the longer
export const inTurn = (a: string[], b: string[]) =>
  Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [
    ...a.slice(i, i + 1),
    ...b.slice(i, i + 1),
  ]).flat();

export async function staleQueue(
  now = new Date(),
  country: Country = "us",
): Promise<string[]> {
  const [wanted, { owned, missing }, editions] = await Promise.all([
    toBuyVolumes(now),
    shelfVolumes(now),
    country === "us" ? editionBooks(now).catch(() => []) : [],
  ]);
  const at = now.getTime();
  const [toBuy, shelf, opened, blank, staleEditions, rest] = await Promise.all([
    olderThan(wanted, STALE_MS, country, at),
    olderThan([...owned, ...missing], STALE_MS, country, at),
    anyOlderThan(STALE_MS, country, now, true),
    blankEditions(editions, country, at).catch(() => []),
    olderThan(editions, EDITION_STALE_MS, country, at),
    anyOlderThan(REST_STALE_MS, country, now),
  ]);
  return [
    ...new Set([
      ...toBuy,
      ...shelf,
      ...inTurn(blank, opened),
      ...staleEditions.slice(0, EDITIONS_A_QUEUE),
      ...rest,
    ]),
  ].slice(0, STALE_BATCH);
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
    queue = {
      at: now,
      isbns: await pricingQueue(new Date(now)),
      toBuy: new Set(await toBuyVolumes(new Date(now))),
    };
  // a watched To buy book first, on its own shorter wait
  const watchedIsbn = await watchedDue("us", triedWatched, now);
  const waiting = queue.isbns.find((isbn) => tried.isDue(isbn, now));
  // then the To buy lists, while the day's share lasts; then a deal shown,
  // then a volume readers need next
  const toBuyFirst =
    !watchedIsbn &&
    waiting !== undefined &&
    queue.toBuy.has(waiting) &&
    (await shareLeft("us"));
  const own =
    watchedIsbn || toBuyFirst
      ? undefined
      : ((await dealDue(now)) ?? (await wantedDue(now)));
  const isbn13 = watchedIsbn ?? own?.isbn13 ?? waiting;
  if (!isbn13) return "nothing";
  const wait = watchedIsbn ? triedWatched : (own?.wait ?? tried);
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
          // (a deal may be another store's: which are due says)
          if (!own && looked && now - looked.checkedAt.getTime() < freshFor)
            return;
          // the free stores due for it, as a page visit asks them: Books-A-
          // Million and Better World Books aren't asked again when another
          // job priced it lately (newPriceFiller.ts, usedFiller.ts)
          const due = await dueProviders(
            isbn13,
            true,
            watchedIsbn ? WATCHED_MS : own?.freshFor,
          );
          if (!due.length) return;
          // today's share of volumes, taken before looking. A watched
          // book takes its own part first: gone meanwhile (another
          // server), it waits in the queue like any volume
          const day = ebayDay();
          // one with its own part of the day comes out of that alone
          if (own) {
            if (
              !(await priceQueries.claimApiCall(
                own.label(day),
                ofItsOwn(own.most),
                monthOf(day),
              ))
            )
              throw new ShareUsed();
            await fetchProviders(isbn13, book, due, { background: true });
            return;
          }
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
