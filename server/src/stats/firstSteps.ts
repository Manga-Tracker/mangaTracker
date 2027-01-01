// How far a new reader gets towards their first series, for the owner's
// stats page: which steps they reached, each once, the first time. Only in
// their first week and only while their shelf is empty; never what they
// typed or scanned. Kept 90 days, and gone with the account. Privacy policy:
// "How Manga Tracker is used"
import { prisma } from "../config/prisma.js";
import { dayIn, LEFT_OUT } from "./siteUse.js";
import { statsDay } from "./visits.js";
import { startEvery } from "../collector/fillShared.js";

// in the order the stats page lists them
export const STEPS = [
  "shelf", // saw the empty shelf
  "add", // opened Add by name
  "searched", // a title they typed was looked up
  "nothing", // ...and nothing was found for it
  "picked", // picked a series: the rest of the form is open
  "scanner", // opened the scanner
  "nocamera", // ...and its camera was refused or missing
  "scanned", // a barcode was read, or an ISBN typed
  "import", // opened Import
] as const;
export type Step = (typeof STEPS)[number];

const DAY_MS = 86_400_000;
const FIRST_DAYS = 7;
export const KEEP_STEPS_DAYS = 90;
export const REPORT_DAYS = 30;

// anyone past their first week, or who has or had a series, changes nothing
export async function noteStep(userId: number, step: Step, now = new Date()) {
  const from = new Date(now.getTime() - FIRST_DAYS * DAY_MS);
  await prisma.$executeRaw`
    INSERT INTO first_steps (user_id, step, at)
    SELECT id, ${step}, ${now} FROM users
    WHERE id = ${userId} AND created_at >= ${from} AND manga_count = 0
      AND NOT EXISTS (SELECT 1 FROM shelf_events e WHERE e.user_id = users.id)
    ON CONFLICT DO NOTHING`;
}

export type FirstSteps = {
  // who joined from this day on: the last 30 days, or since the first step
  // kept; null before there is one
  since: string | null;
  // who joined in these days, and of them: how many said a step (an older
  // version of the phone app says none), and how many added a series
  joined: number;
  followed: number;
  added: number;
  // who said no step and has a series all the same (an older version of the
  // app, a shared shelf's "I have this too")
  silentAdded: number;
  // of those followed: how many reached each, and added a series
  steps: { step: Step; people: number; added: number }[];
};

export async function firstSteps(
  ownerId: number,
  now = new Date(),
): Promise<FirstSteps> {
  const from = new Date(statsDay(now).getTime() - (REPORT_DAYS - 1) * DAY_MS);
  const [first] = await prisma.$queryRaw<{ since: Date | null }[]>`
    SELECT MIN(${dayIn("at")}) AS since FROM first_steps
    WHERE user_id <> ${ownerId} AND user_id NOT IN (${LEFT_OUT})`;
  if (!first?.since)
    return {
      since: null,
      joined: 0,
      followed: 0,
      added: 0,
      silentAdded: 0,
      steps: [],
    };
  const since = first.since > from ? first.since : from;
  // added: has a series, or had one (as siteUse.ts counts it)
  const rows = await prisma.$queryRaw<{ steps: Step[]; added: boolean }[]>`
    SELECT
      ARRAY(SELECT step::text FROM first_steps f WHERE f.user_id = u.id)
        AS steps,
      (u.manga_count > 0 OR EXISTS
        (SELECT 1 FROM shelf_events e WHERE e.user_id = u.id)) AS added
    FROM users u
    WHERE ${dayIn("u.created_at")} >= ${since}::date
      AND u.id <> ${ownerId} AND u.id NOT IN (${LEFT_OUT})`;
  const followed = rows.filter((r) => r.steps.length);
  return {
    since: since.toISOString().slice(0, 10),
    joined: rows.length,
    followed: followed.length,
    added: followed.filter((r) => r.added).length,
    silentAdded: rows.filter((r) => r.added && !r.steps.length).length,
    steps: STEPS.map((step) => {
      const reached = followed.filter((r) => r.steps.includes(step));
      return {
        step,
        people: reached.length,
        added: reached.filter((r) => r.added).length,
      };
    }),
  };
}

export async function forgetOldSteps(now = new Date()) {
  const { count } = await prisma.firstStep.deleteMany({
    where: { at: { lt: new Date(now.getTime() - KEEP_STEPS_DAYS * DAY_MS) } },
  });
  return count;
}
export const startForgetOldSteps = () =>
  startEvery("Forgetting old first steps", forgetOldSteps, {
    everyMs: DAY_MS,
    firstAfterMs: 15 * 60 * 1000,
  });
