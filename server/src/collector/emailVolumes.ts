// The volumes a weekly email can quote a price for, kept fresh ahead of it.
// The email says a volume is cheaper than usual only from a price looked at
// in the last 3 days (digest/digestRules.ts PRICE_FRESH_DAYS), and the
// background otherwise looks again only after 3 days: about half of what the
// email could tell was too old by Saturday. So the background prices these
// first, again once 2 days old (collector/filler.ts EMAIL_FRESH_MS).
//
// Which volumes: the ones the email itself prices (digest/digestData.ts):
// each reader's To buy list, and the next volume of each series on their
// shelf, read by the email's own rule (shelfNextVolumes), so the two never
// disagree on what "next" is. Only for readers it goes to, and only while
// emails carry prices at all (a mailing address in Settings). Canadian
// readers are left out: their email quotes eBay.ca, which this job's look
// (eBay US) doesn't refresh. Database only.
import { prisma } from "../config/prisma.js";
import { isShelfOnly, type Prefs } from "../models/userQueries.js";
import { mailingAddress } from "../owner/siteSettings.js";
import { shelfNextVolumes, shelfOf } from "../digest/digestData.js";
import { toBuyVolumes } from "./fillShared.js";

// A reader with a huge shelf (one has 1,700 series) would take the whole
// day's share: their To buy list, then their newest series, up to this many
export const EMAIL_VOLUMES_PER_READER = 25;
// and their shelf is read a page at a time, the series they changed most
// lately first, until that many are found: a series they're caught up on
// has none, so a long shelf of those is read further. Never more than
// EMAIL_SERIES_READ_MOST, so a huge shelf (one has 1,700 series) costs no
// more than a few pages
export const EMAIL_SERIES_PAGE = 40;
export const EMAIL_SERIES_READ_MOST = 200;

export async function emailVolumes(now = new Date()): Promise<string[]> {
  if (!mailingAddress()) return [];
  // whom the weekly email goes to (digest/digestSender.ts sendDueDigests)
  const readers = await prisma.user.findMany({
    where: {
      weeklyEmail: true,
      emailConfirmed: true,
      recoveryEmail: { not: null },
      emailCode: { not: null },
      deletingAt: null,
      OR: [{ suspendedUntil: null }, { suspendedUntil: { lt: now } }],
    },
    orderBy: { id: "asc" },
    select: { id: true, prefs: true },
  });
  const today = now.toISOString().slice(0, 10);
  // a To buy volume still to come has no price to find yet: only the ones
  // out now (or of no known day), as the rest of the background reads them
  const outNow = new Set(readers.length ? await toBuyVolumes(now) : []);
  const wanted = new Set<string>();
  for (const reader of readers) {
    const prefs = (reader.prefs ?? {}) as Prefs;
    // (Canada: its own prices; shelf-only mode: none at all)
    if (prefs.country === "ca" || isShelfOnly(prefs)) continue;
    try {
      const toBuy = (
        await prisma.toBuy.findMany({
          where: { userId: reader.id },
          orderBy: { addedAt: "desc" },
          select: { isbn13: true },
        })
      )
        .map((row) => row.isbn13.trim())
        .filter((isbn) => outNow.has(isbn));
      const theirs = new Set(toBuy.slice(0, EMAIL_VOLUMES_PER_READER));
      const onToBuy = new Set(toBuy);
      // release checks off: their email has no shelf news, nor its prices
      for (
        let skip = 0;
        prefs.releaseChecks !== "off" &&
        theirs.size < EMAIL_VOLUMES_PER_READER &&
        skip < EMAIL_SERIES_READ_MOST;
        skip += EMAIL_SERIES_PAGE
      ) {
        const page = await shelfOf(reader.id, prefs.trackBy, {
          take: EMAIL_SERIES_PAGE,
          skip,
        });
        for (const next of shelfNextVolumes(page, onToBuy, today))
          if (theirs.size < EMAIL_VOLUMES_PER_READER) theirs.add(next.isbn13);
        if (page.length < EMAIL_SERIES_PAGE) break;
      }
      for (const isbn of theirs) wanted.add(isbn);
    } catch (e) {
      // one reader's shelf that can't be read doesn't stop the rest
      console.error(`email volumes for user ${reader.id}:`, e);
    }
  }
  return [...wanted];
}
