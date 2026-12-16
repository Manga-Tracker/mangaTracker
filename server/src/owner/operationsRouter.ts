// /api/owner/settings, /jobs, /redirects, /restart  The owner area's
// Settings and Operations: switches and limits without a deploy
// (siteSettings.ts), every background job (run it now, pause it), old
// addresses sent on to new ones, and restarting the server. Each change
// carries a reason and goes into the log
import { Router, type Request, type Response } from "express";
import { body, param } from "express-validator";
import { prisma } from "../config/prisma.js";
import { jobs } from "../collector/fillShared.js";
import { AppError, NotFoundError } from "../errors/AppError.js";
import { rejectInvalid } from "../middlewares/validate.js";
import { freshSignIn, ownerArea } from "./ownerAccess.js";
import { ownerChange, registerUndo } from "./ownerLog.js";
import { reasonRule } from "./reasonRule.js";
import {
  checkValue,
  PAUSED_JOBS,
  pausedJobs,
  saveSetting,
  SETTINGS,
  settingsNow,
  settingValue,
} from "./siteSettings.js";

export const operationsRouter = Router();

// ---------- settings ----------

operationsRouter.get("/settings", ownerArea("owner"), (_req, res: Response) => {
  res.set("Cache-Control", "no-store").json({ settings: settingsNow() });
});

// PUT /settings/:key { value: string | null, reason }  null: back to
// Railway's value
operationsRouter.put(
  "/settings/:key",
  ownerArea("owner"),
  freshSignIn,
  param("key").isString(),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const def = SETTINGS.find((d) => d.key === req.params.key);
    if (!def) throw new NotFoundError("No such setting.");
    let value: string | null = null;
    if (req.body.value !== null) {
      const checked = checkValue(def, req.body.value);
      if (checked instanceof Error) throw new AppError(checked.message, 400);
      value = checked;
    }
    const before = settingValue(def.key) ?? null;
    await ownerChange(
      res.locals.owner,
      {
        action: "setting.change",
        reason: req.body.reason,
        target: `setting:${def.key}`,
        before: { key: def.key, value: before },
        after: { key: def.key, value },
      },
      () => saveSetting(def.key, value, res.locals.owner.name),
    );
    res.json({ applies: def.applies });
  },
);
registerUndo("setting.change", async (_tx, line) => {
  const { key, value } = line.before as { key: string; value: string | null };
  await saveSetting(key, value, "undo");
});

// ---------- background jobs ----------

operationsRouter.get("/jobs", ownerArea("viewer"), (_req, res: Response) => {
  res.set("Cache-Control", "no-store").json({
    jobs: [...jobs.values()]
      .map((job) => ({
        name: job.name,
        everyMinutes: Math.round(job.everyMs / 60_000),
        running: job.running,
        paused: job.paused,
        lastStart: job.lastStart?.toISOString() ?? null,
        lastEnd: job.lastEnd?.toISOString() ?? null,
        lastError: job.lastError,
        runs: job.runs,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  });
});

const jobNamed = (req: Request) => {
  const job = jobs.get(String(req.params.name));
  if (!job) throw new NotFoundError("No job by that name is running here.");
  return job;
};

// POST /jobs/:name/run { reason }  a run now, outside its timer
operationsRouter.post(
  "/jobs/:name/run",
  ownerArea("owner"),
  param("name").isString().isLength({ max: 80 }),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const job = jobNamed(req);
    if (job.running) throw new AppError("It's running right now.", 409);
    await ownerChange(
      res.locals.owner,
      { action: "job.run", reason: req.body.reason, target: `job:${job.name}` },
      async () => {
        job.runNow();
      },
    );
    res.sendStatus(202);
  },
);

// PUT /jobs/:name { paused, reason }  paused until resumed, restarts too
operationsRouter.put(
  "/jobs/:name",
  ownerArea("owner"),
  param("name").isString().isLength({ max: 80 }),
  body("paused").isBoolean(),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const job = jobNamed(req);
    const paused = Boolean(req.body.paused);
    if (job.paused === paused) return void res.sendStatus(204);
    await ownerChange(
      res.locals.owner,
      {
        action: "job.pause",
        reason: req.body.reason,
        target: `job:${job.name}`,
        before: { name: job.name, paused: job.paused },
        after: { name: job.name, paused },
      },
      () => setPaused(job.name, paused, res.locals.owner.name),
    );
    res.sendStatus(204);
  },
);
async function setPaused(name: string, paused: boolean, by: string) {
  const names = new Set(pausedJobs());
  if (paused) names.add(name);
  else names.delete(name);
  await saveSetting(PAUSED_JOBS, [...names].join("\n") || null, by);
  const job = jobs.get(name);
  if (job) job.paused = paused;
}
registerUndo("job.pause", async (_tx, line) => {
  const { name, paused } = line.before as { name: string; paused: boolean };
  await setPaused(name, paused, "undo");
});

// ---------- restarting ----------

// POST /restart { reason }  the server stops and Railway starts it again
// (its restart policy), so settings that apply at startup take effect.
// About a minute without the site
operationsRouter.post(
  "/restart",
  ownerArea("owner"),
  freshSignIn,
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    await ownerChange(
      res.locals.owner,
      { action: "server.restart", reason: req.body.reason },
      async () => {},
    );
    res.sendStatus(202);
    // after the answer has gone; a non-zero exit is what Railway restarts on
    setTimeout(() => process.exit(1), 1000).unref();
  },
);

// ---------- redirects ----------

const pathRule = (field: string) =>
  body(field)
    .isString()
    .trim()
    .matches(/^\/[^\s]*$/)
    .withMessage("An address on the site, starting with /.")
    .isLength({ max: 300 });

operationsRouter.get(
  "/redirects",
  ownerArea("viewer"),
  async (_req, res: Response) => {
    res.json({
      redirects: await prisma.siteRedirect.findMany({
        orderBy: { fromPath: "asc" },
      }),
    });
  },
);

// PUT /redirects { from, to, reason }
operationsRouter.put(
  "/redirects",
  ownerArea("owner"),
  pathRule("from"),
  pathRule("to"),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const from = String(req.body.from).trim().replace(/\/+$/, "") || "/";
    const to = String(req.body.to).trim();
    if (from === "/" || from.startsWith("/api") || from.startsWith("/owner"))
      throw new AppError("That address can't be sent elsewhere.", 400);
    if (from.toLowerCase() === to.toLowerCase())
      throw new AppError("It would send the address to itself.", 400);
    const had = await prisma.siteRedirect.findUnique({
      where: { fromPath: from },
    });
    await ownerChange(
      res.locals.owner,
      {
        action: "redirect.set",
        reason: req.body.reason,
        target: `path:${from}`,
        before: { from, to: had?.toPath ?? null },
        after: { from, to },
      },
      (tx) =>
        tx.siteRedirect.upsert({
          where: { fromPath: from },
          create: { fromPath: from, toPath: to },
          update: { toPath: to },
        }),
    );
    res.sendStatus(204);
  },
);

// DELETE /redirects { from, reason }
operationsRouter.delete(
  "/redirects",
  ownerArea("owner"),
  pathRule("from"),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const from = String(req.body.from).trim();
    const had = await prisma.siteRedirect.findUnique({
      where: { fromPath: from },
    });
    if (!had) return void res.sendStatus(204);
    await ownerChange(
      res.locals.owner,
      {
        action: "redirect.set",
        reason: req.body.reason,
        target: `path:${from}`,
        before: { from, to: had.toPath },
        after: { from, to: null },
      },
      (tx) => tx.siteRedirect.delete({ where: { fromPath: from } }),
    );
    res.sendStatus(204);
  },
);
registerUndo("redirect.set", async (tx, line) => {
  const { from, to } = line.before as { from: string; to: string | null };
  if (to === null)
    await tx.siteRedirect.deleteMany({ where: { fromPath: from } });
  else
    await tx.siteRedirect.upsert({
      where: { fromPath: from },
      create: { fromPath: from, toPath: to },
      update: { toPath: to },
    });
});
