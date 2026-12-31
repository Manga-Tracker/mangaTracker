// /api/owner/prices: the owner's word on a volume's prices (ownerPrices.ts):
// a price added for a while, a store's wrong price hidden, a volume kept
// off the deals. The owner's alone (it's what readers are told to pay);
// every change asks why, is logged, and is undone from the Log
import { Router, type Request, type Response } from "express";
import { body, param } from "express-validator";
import { prisma } from "../config/prisma.js";
import { AppError, NotFoundError } from "../errors/AppError.js";
import { rejectInvalid } from "../middlewares/validate.js";
import { freshSignIn, ownerArea } from "./ownerAccess.js";
import { changedSince, ownerChange, registerUndo } from "./ownerLog.js";
import { reasonRule } from "./reasonRule.js";
import { loadOwnerPrices } from "./ownerPrices.js";
import { storeLinkOk } from "./catalog.js";
import { isbn13Ok, toIsbn13 } from "../prices/sources/catalog.js";
import { getCurrentRows } from "../models/priceBooks.js";
import { forgetDeals } from "../prices/pagesService.js";
import { checkEveryStore, getOrCreateBook } from "../prices/volumeService.js";
import { storeName } from "../prices/stores/storeLinks.js";

export const ownerPricesRouter = Router();

const actor = (res: Response) =>
  res.locals.owner as { id: number; name: string };
const ISBN = param("isbn")
  .customSanitizer(toIsbn13)
  .custom((v) => v !== null && isbn13Ok(v))
  .withMessage("That isn't a valid ISBN.");
const COUNTRY = body("country").optional().isString().isIn(["us", "ca"]);
const MOST_DAYS = 365;

// after a change: read again here, and the deals worked out afresh
const refresh = async () => {
  await loadOwnerPrices().catch((e: Error) =>
    console.error("owner prices:", e.message),
  );
  forgetDeals();
};

// GET /:isbn  what its page shows now (US and Canada), and the owner's
// word on it
ownerPricesRouter.get(
  "/:isbn",
  ownerArea("viewer"),
  ISBN,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const isbn13 = req.params.isbn as string;
    const [book, us, ca, added, hidden, deal] = await Promise.all([
      prisma.book.findUnique({ where: { isbn13 } }),
      getCurrentRows(isbn13, "us"),
      getCurrentRows(isbn13, "ca"),
      prisma.ownerPrice.findMany({
        where: { isbn13 },
        orderBy: { id: "desc" },
        take: 50,
      }),
      prisma.ownerPriceHide.findMany({ where: { isbn13 } }),
      prisma.ownerDealHide.findUnique({ where: { isbn13 } }),
    ]);
    const shown = (rows: typeof us) =>
      rows.map((r) => ({
        store: r.store,
        source: r.source,
        format: r.format,
        condition: r.condition,
        priceCents: r.priceCents,
        currency: r.currency,
        inStock: r.inStock,
        url: r.url,
        fetchedAt: r.fetchedAt,
      }));
    res.set("Cache-Control", "no-store").json({
      isbn13,
      title: book?.title ?? null,
      prices: { us: shown(us), ca: shown(ca) },
      added,
      hidden,
      dealHidden: Boolean(deal),
    });
  },
);

// ---------- every store asked again ----------

// POST /:isbn/check { reason }  the US prices looked up at every store now,
// not when each is next due. The owner's alone: it's up to three paid searches
ownerPricesRouter.post(
  "/:isbn/check",
  ownerArea("owner"),
  freshSignIn,
  ISBN,
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const isbn13 = req.params.isbn as string;
    // (as its page finds it: under the title its series list has now)
    const book = await getOrCreateBook(isbn13);
    if (!book) throw new NotFoundError("We have no book with that ISBN yet.");
    const shown = async () =>
      (await getCurrentRows(isbn13, "us"))
        .filter((r) => r.source !== "owner")
        .map(({ store, format, condition, priceCents }) => ({
          store,
          format,
          condition,
          priceCents,
        }));
    const before = await shown();
    const check = await checkEveryStore(book);
    if (!check)
      throw new AppError(
        "This volume is being checked already. Give it a minute.",
        409,
      );
    forgetDeals();
    const prices = await shown();
    // logged whatever came of it: the searches are spent either way
    await ownerChange(
      actor(res),
      {
        action: "price.check",
        reason: req.body.reason,
        target: `book:${isbn13}`,
        before: { prices: before },
        after: { prices, ...check },
      },
      async () => {},
    );
    if (!check.answered.length)
      throw new AppError(
        "No store answered. The last prices are kept; try again later.",
        409,
      );
    res.json({ prices, ...check });
  },
);

// ---------- a price added ----------

type Added = {
  id: number;
  isbn13: string;
  country: string;
  store: string;
  condition: string;
  priceCents: number;
  url: string;
  until: string;
};

// POST /:isbn { country?, store, condition?, priceCents, url, days, reason }
// shown like any store's price for `days`
ownerPricesRouter.post(
  "/:isbn",
  ownerArea("owner"),
  // what readers are told to pay: a recent sign-in, as undoing needs
  freshSignIn,
  ISBN,
  COUNTRY,
  body("store").isString().trim().isLength({ min: 1, max: 60 }),
  body("condition").optional().isIn(["new", "used"]),
  body("priceCents").isInt({ min: 1, max: 1_000_000 }).toInt(),
  body("url")
    .isString()
    .trim()
    .custom(storeLinkOk)
    .withMessage("The store's page for it, starting https://"),
  body("days").isInt({ min: 1, max: MOST_DAYS }).toInt(),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const isbn13 = req.params.isbn as string;
    if (!(await prisma.book.findUnique({ where: { isbn13 } })))
      throw new NotFoundError("We have no book with that ISBN yet.");
    const until = new Date(Date.now() + req.body.days * 86_400_000);
    const made = await ownerChange(
      actor(res),
      {
        action: "price.add",
        reason: req.body.reason,
        target: `book:${isbn13}`,
      },
      async (tx, line) => {
        const row = await tx.ownerPrice.create({
          data: {
            isbn13,
            country: req.body.country ?? "us",
            store: storeName(req.body.store),
            condition: req.body.condition ?? "new",
            priceCents: req.body.priceCents,
            url: req.body.url,
            until,
            createdBy: actor(res).name,
          },
        });
        line.after = { row };
        return row;
      },
    );
    await refresh();
    res.status(201).json({ id: made.id });
  },
);

// DELETE /added/:id { reason }  an added price taken off at once
ownerPricesRouter.delete(
  "/added/:id",
  ownerArea("owner"),
  freshSignIn,
  param("id").isInt({ min: 1, max: 2_147_483_647 }).toInt(),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    await ownerChange(
      actor(res),
      { action: "price.add", reason: req.body.reason },
      async (tx, line) => {
        const row = await tx.ownerPrice.findUnique({ where: { id } });
        if (!row) throw new NotFoundError("That price is gone already.");
        line.target = `book:${row.isbn13}`;
        line.before = { row };
        await tx.ownerPrice.delete({ where: { id } });
      },
    );
    await refresh();
    res.sendStatus(204);
  },
);

registerUndo("price.add", async (tx, line) => {
  const before = (line.before as { row: Added } | null)?.row;
  const after = (line.after as { row: Added } | null)?.row;
  if (after) {
    const gone = await tx.ownerPrice.deleteMany({ where: { id: after.id } });
    if (!gone.count) throw changedSince();
  } else if (before) {
    if (await tx.ownerPrice.findUnique({ where: { id: before.id } }))
      throw changedSince();
    await tx.ownerPrice.create({
      data: { ...before, until: new Date(before.until) },
    });
  }
  return () => void refresh();
});

// ---------- a store's price hidden ----------

// PUT /:isbn/hidden { country?, store, hidden, reason }  a store's price for
// this volume hidden (the checks keep finding a wrong one), or shown again
ownerPricesRouter.put(
  "/:isbn/hidden",
  ownerArea("owner"),
  // what readers are told to pay: a recent sign-in, as undoing needs
  freshSignIn,
  ISBN,
  COUNTRY,
  body("store").isString().trim().isLength({ min: 1, max: 60 }),
  body("hidden").isBoolean().toBoolean(),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const isbn13 = req.params.isbn as string;
    const country = req.body.country ?? "us";
    const store = storeName(req.body.store.trim());
    const key = { isbn13_country_store: { isbn13, country, store } };
    await ownerChange(
      actor(res),
      {
        action: "price.hide",
        reason: req.body.reason,
        target: `book:${isbn13}`,
      },
      async (tx, line) => {
        const had = Boolean(await tx.ownerPriceHide.findUnique({ where: key }));
        if (had === req.body.hidden)
          throw new AppError(
            req.body.hidden ? "It's hidden already." : "It isn't hidden.",
            409,
          );
        line.before = { isbn13, country, store, hidden: had };
        line.after = { isbn13, country, store, hidden: req.body.hidden };
        if (req.body.hidden)
          await tx.ownerPriceHide.create({
            data: { isbn13, country, store, createdBy: actor(res).name },
          });
        else await tx.ownerPriceHide.delete({ where: key });
      },
    );
    await refresh();
    res.sendStatus(204);
  },
);

registerUndo("price.hide", async (tx, line) => {
  const { isbn13, country, store, hidden } = line.before as {
    isbn13: string;
    country: string;
    store: string;
    hidden: boolean;
  };
  const key = { isbn13_country_store: { isbn13, country, store } };
  const now = Boolean(await tx.ownerPriceHide.findUnique({ where: key }));
  if (now === hidden) throw changedSince();
  if (hidden)
    await tx.ownerPriceHide.create({ data: { isbn13, country, store } });
  else await tx.ownerPriceHide.delete({ where: key });
  return () => void refresh();
});

// ---------- kept off the deals ----------

// PUT /:isbn/deal { hidden, reason }
ownerPricesRouter.put(
  "/:isbn/deal",
  ownerArea("owner"),
  // what readers are told to pay: a recent sign-in, as undoing needs
  freshSignIn,
  ISBN,
  body("hidden").isBoolean().toBoolean(),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const isbn13 = req.params.isbn as string;
    await ownerChange(
      actor(res),
      {
        action: "deal.hide",
        reason: req.body.reason,
        target: `book:${isbn13}`,
      },
      async (tx, line) => {
        const had = Boolean(
          await tx.ownerDealHide.findUnique({ where: { isbn13 } }),
        );
        if (had === req.body.hidden)
          throw new AppError(
            req.body.hidden
              ? "It's off the deals already."
              : "It isn't hidden.",
            409,
          );
        line.before = { isbn13, hidden: had };
        line.after = { isbn13, hidden: req.body.hidden };
        if (req.body.hidden)
          await tx.ownerDealHide.create({
            data: { isbn13, createdBy: actor(res).name },
          });
        else await tx.ownerDealHide.delete({ where: { isbn13 } });
      },
    );
    await refresh();
    res.sendStatus(204);
  },
);

registerUndo("deal.hide", async (tx, line) => {
  const { isbn13, hidden } = line.before as { isbn13: string; hidden: boolean };
  const now = Boolean(await tx.ownerDealHide.findUnique({ where: { isbn13 } }));
  if (now === hidden) throw changedSince();
  if (hidden) await tx.ownerDealHide.create({ data: { isbn13 } });
  else await tx.ownerDealHide.delete({ where: { isbn13 } });
  return () => void refresh();
});
