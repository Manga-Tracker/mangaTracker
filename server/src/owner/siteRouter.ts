// /api/site  What every visitor's page asks of the owner's settings: the
// notice at the top of the page, and the old addresses sent elsewhere (for
// the website's server, client/server.ts). Public, cached briefly
import { Router, type Response } from "express";
import { prisma } from "../config/prisma.js";
import { readOnly, siteNotice, appControls } from "./siteSettings.js";

export const siteRouter = Router();

// never kept by the browser: a notice changed or read-only switched on is
// seen on the next page opened
siteRouter.get("/notice", (_req, res: Response) => {
  res
    .set("Cache-Control", "no-store")
    .json({ notice: siteNotice(), readOnly: readOnly() });
});

// what the phone apps read at start (owner area, Settings: Phone apps)
siteRouter.get("/app", (_req, res: Response) => {
  res.set("Cache-Control", "no-store").json(appControls());
});

// kept a little while in memory: anyone may ask, and each ask mustn't be a
// database read (the website's server asks each minute)
let redirectsKept: { at: number; pairs: [string, string][] } | null = null;
export const forgetRedirects = () => {
  redirectsKept = null;
};
siteRouter.get("/redirects", async (_req, res: Response) => {
  if (!redirectsKept || Date.now() - redirectsKept.at > 30_000) {
    const rows = await prisma.siteRedirect.findMany();
    redirectsKept = {
      at: Date.now(),
      pairs: rows.map((r) => [r.fromPath, r.toPath]),
    };
  }
  res
    .set("Cache-Control", "public, max-age=60")
    .json({ redirects: redirectsKept.pairs });
});
