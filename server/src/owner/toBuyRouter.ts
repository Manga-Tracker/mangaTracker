// /api/owner/to-buy: every reader's To buy list at once, for the owner (the
// owner area's To buy page): who wants which volume, since when, at what
// price they asked to be told, their note on it, and its price now. Readers
// on the team, closing their account or suspended are left out: these are
// the readers to write to. The owner's alone
import { Router, type Request, type Response } from "express";
import { prisma } from "../config/prisma.js";
import { ownerArea } from "./ownerAccess.js";
import { getKnownPrices } from "../models/priceHistory.js";
import { isSiteOwner } from "../util/siteOwner.js";
import type { Prefs } from "../models/userQueries.js";

export const ownerToBuyRouter = Router();

// more than the site has today by far; the page says if it's cut
const MOST = 5000;

ownerToBuyRouter.get(
  "/",
  ownerArea("owner"),
  async (_req: Request, res: Response) => {
    const now = new Date();
    const rows = await prisma.toBuy.findMany({
      where: {
        user: {
          role: null,
          deletingAt: null,
          OR: [{ suspendedUntil: null }, { suspendedUntil: { lt: now } }],
        },
      },
      orderBy: { addedAt: "desc" },
      take: MOST + 1,
      select: {
        isbn13: true,
        addedAt: true,
        alertCents: true,
        note: true,
        user: {
          select: {
            id: true,
            username: true,
            ownerAs: true,
            prefs: true,
            weeklyEmail: true,
            emailConfirmed: true,
            recoveryEmail: true,
            emailCode: true,
            _count: { select: { pushSubscriptions: true } },
          },
        },
      },
    });
    const cut = rows.length > MOST;
    // (not the owner's own list: theirs isn't a reader's)
    const shown = rows.slice(0, MOST).filter((r) => !isSiteOwner(r.user));
    const countryOf = (r: (typeof shown)[number]) =>
      (r.user.prefs as Prefs | null)?.country === "ca" ? "ca" : "us";
    const isbns = [...new Set(shown.map((r) => r.isbn13.trim()))];
    // each reader's price where they shop (a Canadian's in CA$)
    const canadian = [
      ...new Set(
        shown.filter((r) => countryOf(r) === "ca").map((r) => r.isbn13.trim()),
      ),
    ];
    const [books, prices, pricesCa] = await Promise.all([
      prisma.book.findMany({
        where: { isbn13: { in: isbns } },
        select: { isbn13: true, title: true, coverUrl: true },
      }),
      getKnownPrices(isbns),
      canadian.length ? getKnownPrices(canadian, "ca") : new Map(),
    ]);
    const bookOf = new Map(books.map((b) => [b.isbn13.trim(), b]));
    res.set("Cache-Control", "no-store").json({
      cut,
      rows: shown.map((r) => {
        const isbn13 = r.isbn13.trim();
        const book = bookOf.get(isbn13);
        const country = countryOf(r);
        const price = (country === "ca" ? pricesCa : prices).get(isbn13);
        return {
          isbn13,
          title: book?.title ?? null,
          coverUrl: book?.coverUrl ?? null,
          addedAt: r.addedAt.toISOString(),
          alertCents: r.alertCents,
          note: r.note,
          // in their own country's dollars, as their target is
          country,
          priceCents: price?.priceCents ?? null,
          reader: {
            id: r.user.id,
            name: r.user.username,
            // how they can be reached: the weekly email, a phone or browser
            email:
              r.user.weeklyEmail &&
              r.user.emailConfirmed &&
              Boolean(r.user.recoveryEmail && r.user.emailCode),
            alerts: r.user._count.pushSubscriptions > 0,
          },
        };
      }),
    });
  },
);
