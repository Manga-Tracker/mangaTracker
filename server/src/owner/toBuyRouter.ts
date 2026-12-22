// /api/owner/to-buy: every reader's To buy list at once, for the owner (the
// owner area's To buy page): who wants which volume, since when, at what
// price they asked to be told, their note on it, and its price now. Readers
// on the team, closing their account or suspended are left out: these are
// the readers to write to. The owner's alone
import { Router, type Request, type Response } from "express";
import { prisma } from "../config/prisma.js";
import { ownerArea } from "./ownerAccess.js";
import { getKnownPrices } from "../models/priceHistory.js";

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
            weeklyEmail: true,
            _count: { select: { pushSubscriptions: true } },
          },
        },
      },
    });
    const cut = rows.length > MOST;
    const shown = rows.slice(0, MOST);
    const isbns = [...new Set(shown.map((r) => r.isbn13.trim()))];
    const [books, prices] = await Promise.all([
      prisma.book.findMany({
        where: { isbn13: { in: isbns } },
        select: { isbn13: true, title: true, coverUrl: true },
      }),
      getKnownPrices(isbns),
    ]);
    const bookOf = new Map(books.map((b) => [b.isbn13.trim(), b]));
    res.set("Cache-Control", "no-store").json({
      cut,
      rows: shown.map((r) => {
        const isbn13 = r.isbn13.trim();
        const book = bookOf.get(isbn13);
        const price = prices.get(isbn13);
        return {
          isbn13,
          title: book?.title ?? null,
          coverUrl: book?.coverUrl ?? null,
          addedAt: r.addedAt.toISOString(),
          alertCents: r.alertCents,
          note: r.note,
          priceCents: price?.priceCents ?? null,
          reader: {
            id: r.user.id,
            name: r.user.username,
            // how they can be reached: the weekly email, a phone or browser
            email: r.user.weeklyEmail,
            alerts: r.user._count.pushSubscriptions > 0,
          },
        };
      }),
    });
  },
);
