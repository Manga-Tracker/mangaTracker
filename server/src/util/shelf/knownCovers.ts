// Covers for shelf series that came in without one, from the series the
// server already knows (import_matches: real AniList matches, each checked
// before it was kept). Filled when a reader's shelf is sent, so a big import
// gets its covers at once, on every device, without asking AniList title by
// title (the browser's lib/coverFill.ts does that only for what's left).
//
// Safe by design:
//   - only a series whose title is the known one's (titleKey, the shelf's
//     own rule for "the same series")
//   - a title two different AniList series share ("Overlord" the manga and the
//     novel) is skipped, never guessed
//   - light novels are skipped: a known match doesn't say manga or novel
import { prisma } from "../../config/prisma.js";
import { titleKey } from "./titleKey.js";

// the known titles are read from the database at most this often
const KNOWN_FRESH_MS = 6 * 60 * 60 * 1000;
// a reader's shelf is looked at at most this often
const PER_READER_MS = 10 * 60 * 1000;

type Known = { anilistId: number; cover: string };
// one title key: its one series and cover, or null when two series share it
type KnownCovers = Map<string, Known | null>;

// Pure: the known titles by key, a shared key marked as not to be used
export function knownByTitle(
  rows: { name: string; anilistId: number; cover: string | null }[],
): KnownCovers {
  const known: KnownCovers = new Map();
  for (const row of rows) {
    if (!row.cover) continue;
    const key = titleKey(row.name);
    if (!key) continue;
    const before = known.get(key);
    if (before === undefined)
      known.set(key, { anilistId: row.anilistId, cover: row.cover });
    else if (before && before.anilistId !== row.anilistId) known.set(key, null);
  }
  return known;
}

type Series = {
  id: number;
  name: string;
  image: string | null;
  lightNovel?: boolean;
};

// Pure: the cover each coverless series gets, by its id
export function coversFor(shelf: Series[], known: KnownCovers) {
  const found = new Map<number, string>();
  for (const m of shelf) {
    if (m.image || m.lightNovel) continue;
    const hit = known.get(titleKey(m.name));
    if (hit) found.set(m.id, hit.cover);
  }
  return found;
}

let cache: { known: KnownCovers; at: number } | null = null;
let loading: Promise<KnownCovers> | null = null;

async function knownCovers(): Promise<KnownCovers> {
  if (cache && Date.now() - cache.at < KNOWN_FRESH_MS) return cache.known;
  loading ??= prisma.importMatch
    .findMany({
      where: { cover: { not: null } },
      select: { name: true, anilistId: true, cover: true },
    })
    .then((rows) => {
      const known = knownByTitle(rows);
      cache = { known, at: Date.now() };
      return known;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

const lastLook = new Map<number, number>();

// Fills this reader's coverless series it's sure of, saves them, and puts
// each cover on the shelf it was given. Never stops the shelf from opening
export async function fillKnownCovers(userId: number, shelf: Series[]) {
  if (!shelf.some((m) => !m.image && !m.lightNovel)) return;
  const now = Date.now();
  if (now - (lastLook.get(userId) ?? 0) < PER_READER_MS) return;
  lastLook.set(userId, now);
  try {
    const found = coversFor(shelf, await knownCovers());
    if (found.size === 0) return;
    // only where it still has none: never over a cover they've picked since
    await prisma.$transaction(
      [...found].map(([id, cover]) =>
        prisma.manga.updateMany({
          where: { id, userId, OR: [{ image: null }, { image: "" }] },
          data: { image: cover },
        }),
      ),
    );
    for (const m of shelf) {
      const cover = found.get(m.id);
      if (cover && !m.image) m.image = cover;
    }
  } catch (err) {
    console.error("known covers:", (err as Error).message);
  }
}
