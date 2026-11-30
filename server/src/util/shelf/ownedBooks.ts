// What an owned book is checked against, wherever one comes in (a scan's
// POST, an import's entries).
import { body } from "express-validator";

const EDITION_KINDS = ["single", "omnibus", "deluxe", "boxset"] as const;

// what they paid (cents, up to $100,000), the day they bought it
// ("2026-01-05"), and who it's lent to; null clears each
export const purchaseFields = (prefix = "") => [
  body(`${prefix}paidCents`)
    .optional({ values: "null" })
    .isInt({ min: 0, max: 10_000_000 })
    .toInt(),
  body(`${prefix}boughtOn`)
    .optional({ values: "null" })
    .isISO8601({ strict: true })
    .isLength({ min: 10, max: 10 }),
  body(`${prefix}lentTo`)
    .optional({ values: "null" })
    .isString()
    .trim()
    .isLength({ max: 40 })
    .withMessage("A name up to 40 letters."),
];

export const bookFields = (list: string, most: number) => [
  body(list).optional().isArray({ max: most }),
  body(`${list}.*.isbn13`)
    .optional({ values: "null" })
    .matches(/^97[89]\d{10}$/),
  body(`${list}.*.edition`).isIn(EDITION_KINDS),
  body(`${list}.*.number`)
    .optional({ values: "null" })
    .isFloat({ min: 0, max: 999 })
    .toFloat(),
  body(`${list}.*.title`)
    .optional({ values: "null" })
    .isString()
    .trim()
    .isLength({ max: 200 }),
  ...purchaseFields(`${list}.*.`),
  // a box set recorded again by an Undo: the day it was lent, and when it
  // was first recorded, kept as they were. A null createdAt is kept too (one
  // recorded before the day was): it's sent on, never read as "now"
  body(`${list}.*.lentOn`).optional({ values: "null" }).isISO8601().toDate(),
  body(`${list}.*.createdAt`)
    .optional()
    .if((value: unknown) => value !== null)
    .isISO8601()
    .toDate(),
  body(`${list}.*.volumes`).isArray({ min: 1, max: 200 }),
  body(`${list}.*.volumes.*`).isFloat({ min: 0, max: 999 }).toFloat(),
];
