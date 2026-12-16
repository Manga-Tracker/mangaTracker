// /api/owner/catalog: the owner's word on series pages (catalog.ts). The
// owner and moderators edit; a viewer looks. Every edit asks why, goes in
// the log, and can be undone from there (unless changed again since)
import { Router, type Request, type Response } from "express";
import { body, param, query } from "express-validator";
import { prisma } from "../config/prisma.js";
import { AppError, NotFoundError } from "../errors/AppError.js";
import { rejectInvalid } from "../middlewares/validate.js";
import { freshSignIn, ownerArea } from "./ownerAccess.js";
import { changedSince, ownerChange, registerUndo } from "./ownerLog.js";
import { reasonRule } from "./reasonRule.js";
import {
  coverAllowed,
  loadCatalog,
  ownerVolumesOf,
  STATUSES,
  storeLinkOk,
} from "./catalog.js";
import { getSeries } from "../prices/seriesService.js";
import { slugify } from "../prices/stores/match.js";
import { isbn13Ok, toIsbn13 } from "../prices/sources/catalog.js";
import { ANILIST_COVER, MANGAUPDATES_COVER } from "../prices/coverHosts.js";
import { getAfterAnime } from "../prices/afterAnime/afterAnime.js";
import type { Prisma } from "../../generated/prisma/client.js";

type Tx = Prisma.TransactionClient;

// two saved edits alike, field by field (a log line's JSON comes back with
// its keys in another order)
const same = (a: object, b: object) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every(
    (k) =>
      JSON.stringify((a as Record<string, unknown>)[k] ?? null) ===
      JSON.stringify((b as Record<string, unknown>)[k] ?? null),
  );
};
export const catalogRouter = Router();

const actor = (res: Response) =>
  res.locals.owner as { id: number; name: string };
const SLUG = param("slug")
  .isString()
  .matches(/^[a-z0-9-]{1,80}$/);
const DAY = /^(19|20)\d{2}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/;
// a day or month that exists ("2026-02-31" doesn't)
const dayOk = (text: string) => {
  if (!DAY.test(text)) return false;
  if (text.length === 7) return true;
  const d = new Date(`${text}T00:00:00Z`);
  return d.toISOString().slice(0, 10) === text;
};

// after an edit: the copies in memory read again, and the page built once
// more so the list the rest of the site reads (finalKey) has the edit
// (read here before answering, so the page the owner reloads has it)
const refresh = async (name?: string) => {
  await loadCatalog().catch((e: Error) => console.error("catalog:", e.message));
  if (name) void getSeries(name).catch(() => null);
};

// GET /series?name=  the series' page as readers see it, with the owner's
// edits beside it
catalogRouter.get(
  "/series",
  ownerArea("viewer"),
  query("name").isString().trim().isLength({ min: 1, max: 200 }),
  rejectInvalid,
  async (req: Request, res: Response) => {
    const series = await getSeries(String(req.query.name)).catch(() => null);
    if (!series) throw new NotFoundError("No series by that name.");
    const slug = slugify(series.info?.name ?? series.name);
    const [facts, volumes, sets, anime, fixes] = await Promise.all([
      prisma.ownerSeries.findUnique({ where: { slug } }),
      ownerVolumesOf(slug),
      prisma.ownerBoxSet.findMany({
        where: { seriesSlug: slug },
        orderBy: { id: "asc" },
      }),
      getAfterAnime(series.info?.name ?? series.name, false).catch(() => null),
      prisma.animeFix.findMany({
        where: { slug, status: "accepted" },
        orderBy: { id: "asc" },
      }),
    ]);
    res.set("Cache-Control", "no-store").json({
      name: series.info?.name ?? series.name,
      slug,
      info: series.info,
      page: {
        volumes: series.volumes.map((v) => ({
          isbn13: v.isbn13.trim(),
          volume: v.volume,
          title: v.title,
          published: v.published ?? null,
        })),
        boxSets: series.boxSets,
      },
      facts,
      volumes,
      sets,
      anime: anime?.stops ?? [],
      fixes,
    });
  },
);

// ---------- a series' facts ----------

const factsOf = (
  row: {
    description: string | null;
    status: string | null;
    volumes: number | null;
    coverUrl: string | null;
    hiddenSetUrls: string[];
  } | null,
) =>
  row && {
    description: row.description,
    status: row.status,
    volumes: row.volumes,
    coverUrl: row.coverUrl,
    hiddenSetUrls: row.hiddenSetUrls,
  };
type Facts = NonNullable<ReturnType<typeof factsOf>>;
const EMPTY: Facts = {
  description: null,
  status: null,
  volumes: null,
  coverUrl: null,
  hiddenSetUrls: [],
};

async function setFacts(tx: Tx, slug: string, f: Facts | null, by: string) {
  const empty =
    !f ||
    (f.description === null &&
      f.status === null &&
      f.volumes === null &&
      f.coverUrl === null &&
      !f.hiddenSetUrls.length);
  if (empty) await tx.ownerSeries.deleteMany({ where: { slug } });
  else
    await tx.ownerSeries.upsert({
      where: { slug },
      create: { slug, ...f, updatedBy: by },
      update: { ...f, updatedAt: new Date(), updatedBy: by },
    });
}

// PUT /series/:slug { name, description?, status?, volumes?, coverUrl?,
// reason }  each given field set (null: back to the catalogs'); one left
// out stays as it is
catalogRouter.put(
  "/series/:slug",
  ownerArea("moderator"),
  SLUG,
  body("name").isString().trim().isLength({ min: 1, max: 200 }),
  body("description")
    .optional({ values: "undefined" })
    .custom((v) => v === null || (typeof v === "string" && v.length <= 3000)),
  body("status")
    .optional({ values: "undefined" })
    .custom((v) => v === null || STATUSES.includes(v)),
  body("volumes")
    .optional({ values: "undefined" })
    .custom((v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 500)),
  body("coverUrl")
    .optional({ values: "undefined" })
    .custom(
      (v) =>
        v === null ||
        (typeof v === "string" &&
          (ANILIST_COVER.test(v) || MANGAUPDATES_COVER.test(v))),
    )
    .withMessage("A series cover is an AniList or MangaUpdates image address."),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const slug = req.params.slug as string;
    const by = actor(res).name;
    await ownerChange(
      actor(res),
      {
        action: "catalog.facts",
        reason: req.body.reason,
        target: `series:${slug}`,
      },
      async (tx, line) => {
        const had = factsOf(
          await tx.ownerSeries.findUnique({ where: { slug } }),
        );
        const next: Facts = { ...(had ?? EMPTY) };
        for (const key of [
          "description",
          "status",
          "volumes",
          "coverUrl",
        ] as const)
          if (req.body[key] !== undefined)
            (next as Record<string, unknown>)[key] =
              typeof req.body[key] === "string"
                ? req.body[key].trim() || null
                : req.body[key];
        line.before = { slug, facts: had };
        line.after = { slug, facts: next };
        await setFacts(tx, slug, next, by);
      },
    );
    await refresh(req.body.name);
    res.sendStatus(204);
  },
);

// PUT /series/:slug/hidden-sets { name, url, hidden, reason }  a box set the
// scans found, hidden from (or back on) its page
catalogRouter.put(
  "/series/:slug/hidden-sets",
  ownerArea("moderator"),
  SLUG,
  body("name").isString().trim().isLength({ min: 1, max: 200 }),
  body("url").isString().isLength({ min: 1, max: 2000 }),
  body("hidden").isBoolean().toBoolean(),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const slug = req.params.slug as string;
    await ownerChange(
      actor(res),
      {
        action: "catalog.facts",
        reason: req.body.reason,
        target: `series:${slug}`,
      },
      async (tx, line) => {
        const had = factsOf(
          await tx.ownerSeries.findUnique({ where: { slug } }),
        );
        const urls = new Set(had?.hiddenSetUrls ?? []);
        if (req.body.hidden) urls.add(req.body.url);
        else urls.delete(req.body.url);
        if (urls.size > 200)
          throw new AppError("That's a lot hidden already.", 400);
        const next: Facts = { ...(had ?? EMPTY), hiddenSetUrls: [...urls] };
        line.before = { slug, facts: had };
        line.after = { slug, facts: next };
        await setFacts(tx, slug, next, actor(res).name);
      },
    );
    await refresh(req.body.name);
    res.sendStatus(204);
  },
);

registerUndo("catalog.facts", async (tx, line) => {
  const { slug, facts: before } = line.before as {
    slug: string;
    facts: Facts | null;
  };
  const after = (line.after as { facts: Facts }).facts;
  const now = factsOf(await tx.ownerSeries.findUnique({ where: { slug } }));
  if (!same(now ?? EMPTY, after)) throw changedSince();
  await setFacts(tx, slug, before, "undo");
  return () => void loadCatalog().catch(() => {});
});

// ---------- volumes ----------

type VolumeEdit = {
  isbn13: string;
  seriesSlug: string;
  volume: number | null;
  title: string | null;
  published: string | null;
  coverUrl: string | null;
  hidden: boolean;
};
const volumeOf = (r: VolumeEdit | null): VolumeEdit | null =>
  r && {
    isbn13: r.isbn13,
    seriesSlug: r.seriesSlug,
    volume: r.volume,
    title: r.title,
    published: r.published,
    coverUrl: r.coverUrl,
    hidden: r.hidden,
  };
async function setVolume(
  tx: Tx,
  isbn13: string,
  v: VolumeEdit | null,
  by: string,
) {
  if (!v) return void (await tx.ownerVolume.deleteMany({ where: { isbn13 } }));
  await tx.ownerVolume.upsert({
    where: { isbn13 },
    create: { ...v, updatedBy: by },
    update: { ...v, updatedAt: new Date(), updatedBy: by },
  });
}

const ISBN = param("isbn")
  .customSanitizer(toIsbn13)
  .custom((v) => v !== null && isbn13Ok(v))
  .withMessage("That isn't a valid ISBN.");

// PUT /volumes/:isbn { name, seriesSlug, volume?, title?, published?,
// coverUrl?, hidden?, reason }  the owner's word on one book: added with a
// number (in the place of the list's book of that number, if any), given a
// title, day or cover, or hidden. Fields left out stay as they were
catalogRouter.put(
  "/volumes/:isbn",
  ownerArea("moderator"),
  ISBN,
  body("name").isString().trim().isLength({ min: 1, max: 200 }),
  body("seriesSlug")
    .isString()
    .matches(/^[a-z0-9-]{1,80}$/),
  body("volume")
    .optional({ values: "undefined" })
    .custom(
      (v) =>
        v === null ||
        (typeof v === "number" &&
          v > 0 &&
          v <= 2000 &&
          Number.isInteger(v * 2)),
    ),
  body("title")
    .optional({ values: "undefined" })
    .custom(
      (v) => v === null || (typeof v === "string" && v.trim().length <= 300),
    ),
  body("published")
    .optional({ values: "undefined" })
    .custom((v) => v === null || (typeof v === "string" && dayOk(v)))
    .withMessage('A day like "2026-03-17", or a month like "2026-03".'),
  body("coverUrl")
    .optional({ values: "undefined" })
    .custom((v) => v === null || (typeof v === "string" && coverAllowed(v)))
    .withMessage(
      "A cover from AniList, MangaUpdates, Hardcover, Penguin Random House, MangaDex or Google Books.",
    ),
  body("hidden").optional().isBoolean().toBoolean(),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const isbn13 = req.params.isbn as string;
    await ownerChange(
      actor(res),
      {
        action: "catalog.volume",
        reason: req.body.reason,
        target: `book:${isbn13}`,
      },
      async (tx, line) => {
        const had = volumeOf(
          await tx.ownerVolume.findUnique({ where: { isbn13 } }),
        );
        if (had && had.seriesSlug !== req.body.seriesSlug)
          throw new AppError(
            "That book is already edited under another series.",
            409,
          );
        // a copy: `had` stays what was there, for the log and its undo
        const next: VolumeEdit = {
          ...(had ?? {
            isbn13,
            seriesSlug: req.body.seriesSlug,
            volume: null,
            title: null,
            published: null,
            coverUrl: null,
            hidden: false,
          }),
        };
        for (const key of [
          "volume",
          "title",
          "published",
          "coverUrl",
          "hidden",
        ] as const)
          if (req.body[key] !== undefined)
            (next as Record<string, unknown>)[key] =
              typeof req.body[key] === "string"
                ? req.body[key].trim() || null
                : req.body[key];
        if (next.volume !== null && !next.hidden) {
          const twin = await tx.ownerVolume.findFirst({
            where: {
              seriesSlug: next.seriesSlug,
              volume: next.volume,
              hidden: false,
              NOT: { isbn13 },
            },
          });
          if (twin)
            throw new AppError(
              `Vol. ${next.volume} is already set to ${twin.isbn13}. Change that one instead.`,
              409,
            );
        }
        line.before = { isbn13, row: had };
        line.after = { isbn13, row: next };
        await setVolume(tx, isbn13, next, actor(res).name);
      },
    );
    await refresh(req.body.name);
    res.sendStatus(204);
  },
);

// DELETE /volumes/:isbn { name, reason }  the owner's word on it taken back:
// the book is as the catalogs have it again
catalogRouter.delete(
  "/volumes/:isbn",
  ownerArea("moderator"),
  ISBN,
  body("name").isString().trim().isLength({ min: 1, max: 200 }),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const isbn13 = req.params.isbn as string;
    await ownerChange(
      actor(res),
      {
        action: "catalog.volume",
        reason: req.body.reason,
        target: `book:${isbn13}`,
      },
      async (tx, line) => {
        const had = volumeOf(
          await tx.ownerVolume.findUnique({ where: { isbn13 } }),
        );
        if (!had) throw new NotFoundError("Nothing is set for that book.");
        line.before = { isbn13, row: had };
        line.after = { isbn13, row: null };
        await setVolume(tx, isbn13, null, actor(res).name);
      },
    );
    await refresh(req.body.name);
    res.sendStatus(204);
  },
);

registerUndo("catalog.volume", async (tx, line) => {
  const { isbn13, row: before } = line.before as {
    isbn13: string;
    row: VolumeEdit | null;
  };
  const after = (line.after as { row: VolumeEdit | null }).row;
  const now = volumeOf(await tx.ownerVolume.findUnique({ where: { isbn13 } }));
  if (!(now === null ? after === null : after !== null && same(now, after)))
    throw changedSince();
  await setVolume(tx, isbn13, before, "undo");
  return () => void loadCatalog().catch(() => {});
});

// ---------- box sets ----------

// POST /series/:slug/box-sets { name, title, store, priceCents, url, reason }
catalogRouter.post(
  "/series/:slug/box-sets",
  // a store link on a public page: the owner's, after a recent sign-in
  ownerArea("owner"),
  freshSignIn,
  SLUG,
  body("name").isString().trim().isLength({ min: 1, max: 200 }),
  body("title").isString().trim().isLength({ min: 1, max: 200 }),
  body("store").isString().trim().isLength({ min: 1, max: 60 }),
  body("priceCents").isInt({ min: 1, max: 1_000_000 }).toInt(),
  body("url")
    .isString()
    .trim()
    .custom(storeLinkOk)
    .withMessage("The store's page, starting https://"),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const slug = req.params.slug as string;
    if ((await prisma.ownerBoxSet.count({ where: { seriesSlug: slug } })) >= 20)
      throw new AppError("That series has 20 added already.", 400);
    const made = await ownerChange(
      actor(res),
      {
        action: "catalog.boxset",
        reason: req.body.reason,
        target: `series:${slug}`,
      },
      async (tx, line) => {
        const row = await tx.ownerBoxSet.create({
          data: {
            seriesSlug: slug,
            title: req.body.title,
            store: req.body.store,
            priceCents: req.body.priceCents,
            url: req.body.url,
            createdBy: actor(res).name,
          },
        });
        line.after = { row };
        return row;
      },
    );
    await refresh(req.body.name);
    res.status(201).json({ id: made.id });
  },
);

// DELETE /box-sets/:id { name, reason }
catalogRouter.delete(
  "/box-sets/:id",
  // a store link on a public page: the owner's, after a recent sign-in
  ownerArea("owner"),
  freshSignIn,
  param("id").isInt({ min: 1, max: 2_147_483_647 }).toInt(),
  body("name").isString().trim().isLength({ min: 1, max: 200 }),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    await ownerChange(
      actor(res),
      { action: "catalog.boxset", reason: req.body.reason },
      async (tx, line) => {
        const row = await tx.ownerBoxSet.findUnique({ where: { id } });
        if (!row) throw new NotFoundError("That box set is gone already.");
        line.target = `series:${row.seriesSlug}`;
        line.before = { row };
        await tx.ownerBoxSet.delete({ where: { id } });
      },
    );
    await refresh(req.body.name);
    res.sendStatus(204);
  },
);

type SetRow = {
  id: number;
  seriesSlug: string;
  title: string;
  store: string;
  priceCents: number;
  url: string;
  createdBy: string | null;
};
registerUndo("catalog.boxset", async (tx, line) => {
  const before = (line.before as { row: SetRow } | null)?.row;
  const after = (line.after as { row: SetRow } | null)?.row;
  if (after) {
    // added: taken off again
    const gone = await tx.ownerBoxSet.deleteMany({ where: { id: after.id } });
    if (!gone.count) throw changedSince();
  } else if (before) {
    if (await tx.ownerBoxSet.findUnique({ where: { id: before.id } }))
      throw changedSince();
    await tx.ownerBoxSet.create({ data: before });
  }
});

// ---------- After the anime ----------

// POST /series/:slug/anime { name, label, chapter?, volume?, reason }
// where a season ends, as the owner has it: laid over MangaUpdates' answer
// as an accepted correction is (afterAnime/animeFixes.ts), or a season of
// its own when there's none by that name. The newest for a season wins
catalogRouter.post(
  "/series/:slug/anime",
  ownerArea("moderator"),
  SLUG,
  body("name").isString().trim().isLength({ min: 1, max: 200 }),
  body("label").isString().trim().isLength({ min: 1, max: 60 }),
  body("chapter")
    .optional({ values: "null" })
    .isFloat({ min: 0, max: 5000 })
    .toFloat(),
  body("volume")
    .optional({ values: "null" })
    .isInt({ min: 1, max: 500 })
    .toInt(),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const slug = req.params.slug as string;
    if (req.body.chapter == null && req.body.volume == null)
      throw new AppError(
        "Give the last chapter, the volume to start from, or both.",
        400,
      );
    const made = await ownerChange(
      actor(res),
      {
        action: "catalog.anime",
        reason: req.body.reason,
        target: `series:${slug}`,
      },
      async (tx, line) => {
        const fix = await tx.animeFix.create({
          data: {
            slug,
            name: req.body.name,
            label: req.body.label,
            chapter: req.body.chapter ?? null,
            volume: req.body.volume ?? null,
            source: `Owner area (${actor(res).name})`,
            note: String(req.body.reason).slice(0, 500),
            status: "accepted",
            decidedAt: new Date(),
          },
        });
        line.after = { id: fix.id, status: "accepted" };
        return fix;
      },
    );
    res.status(201).json({ id: made.id });
  },
);

// DELETE /anime/:id { reason }  a correction (anyone's accepted one) taken
// off the page
catalogRouter.delete(
  "/anime/:id",
  ownerArea("moderator"),
  param("id").isInt({ min: 1, max: 2_147_483_647 }).toInt(),
  reasonRule,
  rejectInvalid,
  async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    await ownerChange(
      actor(res),
      { action: "catalog.anime", reason: req.body.reason },
      async (tx, line) => {
        const fix = await tx.animeFix.findUnique({ where: { id } });
        if (!fix || fix.status !== "accepted")
          throw new NotFoundError("That correction isn't on the page.");
        line.target = `series:${fix.slug}`;
        line.before = { id, status: "accepted" };
        line.after = { id, status: "rejected" };
        await tx.animeFix.update({
          where: { id },
          data: { status: "rejected", decidedAt: new Date() },
        });
      },
    );
    res.sendStatus(204);
  },
);

registerUndo("catalog.anime", async (tx, line) => {
  const after = line.after as { id: number; status: string };
  const before = line.before as { id: number; status: string } | null;
  const fix = await tx.animeFix.findUnique({ where: { id: after.id } });
  if (!fix || fix.status !== after.status) throw changedSince();
  await tx.animeFix.update({
    where: { id: after.id },
    data: {
      status: before ? before.status : "rejected",
      decidedAt: new Date(),
    },
  });
});
