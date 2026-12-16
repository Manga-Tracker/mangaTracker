// /api/owner/settings, /jobs, /redirects, /restart  The owner area's
// Settings and Operations: switches and limits without a deploy
// (siteSettings.ts), every background job (run it now, pause it), old
// addresses sent on to new ones, and restarting the server. Each change
// carries a reason and goes into the log
import { forgetRedirects } from "./siteRouter.js";
import { safeMessage } from "./health.js";
import { Router, type Request, type Response } from "express";
import { body, param } from "express-validator";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../config/prisma.js";
import { jobs } from "../collector/fillShared.js";
import { AppError, NotFoundError } from "../errors/AppError.js";
import { rejectInvalid } from "../middlewares/validate.js";
import { freshSignIn, ownerArea } from "./ownerAccess.js";
import { changedSince, ownerChange, registerUndo } from "./ownerLog.js";
import { reasonRule } from "./reasonRule.js";
import {
  applySetting,
  checkValue,
  PAUSED_JOBS,
  savedIn,
  SETTINGS,
  settingsNow,
  writeSetting,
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
    const apply = await ownerChange(
      res.locals.owner,
      {
        action: "setting.change",
        reason: req.body.reason,
        target: `setting:${def.key}`,
      },
      async (tx, line) => {
        line.before = { key: def.key, value: await savedIn(tx, def.key) };
        line.after = { key: def.key, value };
        return writeSetting(tx, def.key, value, res.locals.owner.name);
      },
    );
    apply();
    res.json({ applies: def.applies });
  },
);
registerUndo("setting.change", async (tx, line) => {
  const { key, value } = line.before as { key: string; value: string | null };
  const after = (line.after as { value: string | null }).value;
  if ((await savedIn(tx, key)) !== after) throw changedSince();
  return writeSetting(tx, key, value, "undo");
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
        lastError: job.lastError && safeMessage(new Error(job.lastError)),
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
      async () => {},
    );
    // started once its line is written; one that began meanwhile is told
    if (!job.runNow()) throw new AppError("It's running right now.", 409);
    res.sendStatus(202);
  },
);

// PUT /jobs/:name { paused, reason }  paused until resumed, restarts too
operationsRouter.put(
  "/jobs/:name",
  ownerArea("owner"),
  freshSignIn,
  param("name").isString().isLength({ max: 80 }),
  body("paused").isBoolean(),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const job = jobNamed(req);
    const paused = Boolean(req.body.paused);
    if (job.paused === paused) return void res.sendStatus(204);
    const apply = await ownerChange(
      res.locals.owner,
      {
        action: "job.pause",
        reason: req.body.reason,
        target: `job:${job.name}`,
        before: { name: job.name, paused: job.paused },
        after: { name: job.name, paused },
      },
      (tx) => writePaused(tx, job.name, paused, res.locals.owner.name),
    );
    apply();
    res.sendStatus(204);
  },
);
// the paused list, changed in the transaction; laid over the jobs after
async function writePaused(
  tx: Prisma.TransactionClient,
  name: string,
  paused: boolean,
  by: string,
) {
  const names = new Set(
    ((await savedIn(tx, PAUSED_JOBS)) ?? "").split("\n").filter(Boolean),
  );
  if (paused) names.add(name);
  else names.delete(name);
  const value = [...names].join("\n") || null;
  await writeSetting(tx, PAUSED_JOBS, value, by);
  return () => {
    applySetting(PAUSED_JOBS, value);
    const job = jobs.get(name);
    if (job) job.paused = paused;
  };
}
registerUndo("job.pause", async (tx, line) => {
  const { name, paused } = line.before as { name: string; paused: boolean };
  const now = ((await savedIn(tx, PAUSED_JOBS)) ?? "")
    .split("\n")
    .includes(name);
  if (now !== (line.after as { paused: boolean }).paused) throw changedSince();
  return writePaused(tx, name, paused, "undo");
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

// An address on this site, and nothing else: one starting "//" or "/\\"
// is another website to a browser, and a backslash anywhere can turn into
// one. `from` is a page address only (no file: /assets, /sw.js), compared
// in lowercase as the website's server does
const SAFE_TO = /^\/(?![/\\])[^\s\\]*$/;
const SAFE_FROM = /^\/[a-z0-9][a-z0-9\-_/]*$/;
// the site's own routes and files: never sent elsewhere
const KEPT = [
  "/api",
  "/owner",
  "/assets",
  "/fonts",
  "/signin",
  "/signup",
  "/settings",
  "/shelf",
  "/prices",
  "/u",
  "/.well-known",
];
const MAX_PATH = 250;

export const fromPath = (raw: unknown) =>
  String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/\/+$/, "") || "/";

// where a target really goes, as a browser reads it: "/old/.",
// "/x/../old" and "/x/%2e%2e/old" all go to /old
export function landsOn(to: string) {
  try {
    return fromPath(new URL(to, "http://site.invalid").pathname);
  } catch {
    return null;
  }
}

function checkRedirect(from: string, to: string) {
  if (from.length > MAX_PATH || to.length > MAX_PATH)
    throw new AppError("That address is too long.", 400);
  if (!SAFE_FROM.test(from))
    throw new AppError(
      "From is a page address on the site: letters, numbers, - and /.",
      400,
    );
  if (KEPT.some((kept) => from === kept || from.startsWith(`${kept}/`)))
    throw new AppError("That address is one of the site's own.", 400);
  if (!SAFE_TO.test(to))
    throw new AppError(
      "To is an address on this site, starting with one /.",
      400,
    );
  if (/(^|\/)(\.|%2e){1,2}(\/|$|[?#])/i.test(to))
    throw new AppError("Write the address without . or .. in it.", 400);
  const lands = landsOn(to);
  if (!lands || lands === from)
    throw new AppError("It would send the address to itself.", 400);
}

// never a chain or a loop: where it lands isn't itself sent on, and no
// other redirect lands on this one. Read in the change's transaction
async function checkNoChain(
  tx: Prisma.TransactionClient,
  from: string,
  to: string,
) {
  const others = await tx.siteRedirect.findMany({
    where: { NOT: { fromPath: from } },
  });
  const lands = landsOn(to);
  if (others.some((r) => r.fromPath === lands || landsOn(r.toPath) === from))
    throw new AppError(
      "That would chain two redirects. Send it straight to the final page.",
      400,
    );
}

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
  freshSignIn,
  body("from").isString(),
  body("to").isString(),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const from = fromPath(req.body.from);
    const to = String(req.body.to).trim();
    checkRedirect(from, to);
    await ownerChange(
      res.locals.owner,
      {
        action: "redirect.set",
        reason: req.body.reason,
        target: `path:${from}`,
      },
      async (tx, line) => {
        await checkNoChain(tx, from, to);
        const had = await tx.siteRedirect.findUnique({
          where: { fromPath: from },
        });
        line.before = { from, to: had?.toPath ?? null };
        line.after = { from, to };
        await tx.siteRedirect.upsert({
          where: { fromPath: from },
          create: { fromPath: from, toPath: to },
          update: { toPath: to },
        });
      },
    );
    forgetRedirects();
    res.sendStatus(204);
  },
);

// DELETE /redirects { from, reason }
operationsRouter.delete(
  "/redirects",
  ownerArea("owner"),
  freshSignIn,
  body("from").isString(),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const from = fromPath(req.body.from);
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
      (tx) => tx.siteRedirect.deleteMany({ where: { fromPath: from } }),
    );
    forgetRedirects();
    res.sendStatus(204);
  },
);
registerUndo("redirect.set", async (tx, line) => {
  const { from, to } = line.before as { from: string; to: string | null };
  const now = await tx.siteRedirect.findUnique({ where: { fromPath: from } });
  if ((now?.toPath ?? null) !== (line.after as { to: string | null }).to)
    throw changedSince();
  if (to === null)
    await tx.siteRedirect.deleteMany({ where: { fromPath: from } });
  else {
    // put back only if it's still safe: no chain or loop with what's there now
    checkRedirect(from, to);
    await checkNoChain(tx, from, to);
  }
  if (to !== null)
    await tx.siteRedirect.upsert({
      where: { fromPath: from },
      create: { fromPath: from, toPath: to },
      update: { toPath: to },
    });
  return () => forgetRedirects();
});
