// /api/collector/sales/*  the site owner's stores' sales (storeSales.ts),
// for /sales/manage: list, add, edit, turn off or on, feature, delete. Only the
// owner's account (ADMIN_USERNAME); anyone else is told there's nothing here.
// Readers get theirs from /api/collector/deals
import { Router, type Request, type Response } from "express";
import { body, matchedData, param } from "express-validator";
import { requireOwnerOfSite } from "../middlewares/ownerOfSite.js";
import { sendError } from "../middlewares/errorHandler.js";
import { ROW_ID, rejectInvalid } from "../middlewares/validate.js";
import { SALE_PAGES, SALE_SPOTS } from "./deals.js";
import {
  addSale,
  allSales,
  deleteSale,
  editSale,
  featureSale,
  showSale,
  type SaleDraft,
} from "./storeSales.js";

export const salesRouter = Router();
salesRouter.use(requireOwnerOfSite);

const idParam = param("id").isInt(ROW_ID).toInt();

// the form's fields, the same for adding and editing
const saleFields = [
  body("store")
    .isString()
    .withMessage("Name the store (up to 60 letters).")
    .trim()
    .isLength({ min: 1, max: 60 })
    .withMessage("Name the store (up to 60 letters)."),
  body("text")
    .isString()
    .withMessage("Say what the sale is (up to 120 letters).")
    .trim()
    .isLength({ min: 1, max: 120 })
    .withMessage("Say what the sale is (up to 120 letters)."),
  body("code")
    .optional({ values: "null" })
    .isString()
    .withMessage("A code is up to 40 letters.")
    .trim()
    .isLength({ max: 40 })
    .withMessage("A code is up to 40 letters."),
  body("url")
    .isString()
    .withMessage("Paste the full link, starting with https://")
    .trim()
    .isURL({ protocols: ["http", "https"], require_protocol: true })
    .withMessage("Paste the full link, starting with https://"),
  // none (or empty): it runs until it's turned off
  body("ends")
    .optional({ values: "falsy" })
    .isString()
    .withMessage("Pick a real last day, or leave it empty.")
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .withMessage("Pick a real last day, or leave it empty.")
    .isISO8601({ strict: true })
    .withMessage("Pick a real last day, or leave it empty."),
  body("pages")
    .isArray({ min: 1 })
    .withMessage("Pick at least one page to show it on.")
    .bail()
    .custom((pages: unknown[]) =>
      pages.every((page) => SALE_PAGES.some((known) => known === page)),
    )
    .withMessage("Pick at least one page to show it on."),
  body("spot")
    .isIn([...SALE_SPOTS])
    .withMessage("Pick where on the page it goes."),
  rejectInvalid,
];

const draftOf = (req: Request): SaleDraft => {
  const { store, text, code, url, ends, pages, spot } = matchedData(req);
  return {
    store,
    text,
    code: code || null,
    url,
    ends: ends || null,
    pages,
    spot,
  };
};

// GET /  every sale, past ones too
salesRouter.get("/", async (_req: Request, res: Response) => {
  res.set("Cache-Control", "no-store").json({ sales: await allSales() });
});

// POST /  { store, text, code?, url, ends?, pages, spot }  a new sale, shown
// at once
salesRouter.post("/", saleFields, async (req: Request, res: Response) => {
  res.status(201).json(await addSale(draftOf(req)));
});

// PUT /:id  the same fields as adding
salesRouter.put(
  "/:id",
  idParam,
  saleFields,
  async (req: Request, res: Response) => {
    const sale = await editSale(matchedData(req).id, draftOf(req));
    if (!sale) return void sendError(res, 404, "That sale is gone.");
    res.json(sale);
  },
);

// PATCH /:id/shown  { shown }  turns a sale off, or back on
salesRouter.patch(
  "/:id/shown",
  idParam,
  body("shown").isBoolean({ strict: true }).toBoolean(),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { id, shown } = matchedData(req);
    const sale = await showSale(id, shown);
    if (!sale) return void sendError(res, 404, "That sale is gone.");
    res.json(sale);
  },
);

// PATCH /:id/featured  { featured }  first in All Deals' sales box, or not
salesRouter.patch(
  "/:id/featured",
  idParam,
  body("featured").isBoolean({ strict: true }).toBoolean(),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const { id, featured } = matchedData(req);
    const sale = await featureSale(id, featured);
    if (!sale) return void sendError(res, 404, "That sale is gone.");
    res.json(sale);
  },
);

// DELETE /:id  gone for good
salesRouter.delete(
  "/:id",
  idParam,
  rejectInvalid,
  async (req: Request, res: Response) => {
    if (!(await deleteSale(matchedData(req).id)))
      return void sendError(res, 404, "That sale is gone.");
    res.status(204).end();
  },
);
