// The emails beside the weekly one, each to a reader with the weekly email
// on (it's their yes to email; switching it off stops these too), and each
// at most once:
//   welcome  half an hour after they join (time to add their series), at
//            any hour in their first two hours (they're up), in
//            their first two weeks, once their address is confirmed: the one
//            thing to do next, by what's on their shelf (welcomeShelf). Not
//            after a weekly email: real news was the better hello
//   start    three days on, only if their shelf or their prices are still
//            unwatched: the one step that makes the email say anything
//   back     away a month, with volumes out for their shelf they don't
//            have: what's waiting to catch up on (all of it, not only
//            what came out while they were away: the copy says so). Again
//            after 90 days at most, never the week their weekly email went
// Nothing here asks the database: lifeEmails.ts gathers, this decides.
import { ownedSet } from "../collector/shelfMath.js";
import { placeFor } from "../util/releases/releaseStatus.js";
import { dismissed, surelyOut, type DigestSeries } from "./digestRules.js";

const DAY_MS = 24 * 60 * 60 * 1000;
// a run every 15 minutes sends it, so 30 to 45 minutes after they join
export const WELCOME_AFTER_MS = 30 * 60_000;
// just joined: they're up, whatever the hour, so the welcome goes at once
// (lifeEmails.ts). Later than this it waits for their daytime, as the rest
export const WELCOME_ANY_HOUR_MS = 2 * 60 * 60_000;
export const WELCOME_WITHIN_DAYS = 14;
export const START_AFTER_DAYS = 3;
export const START_WITHIN_DAYS = 21;
// after the welcome, before the nudge: never two days running
export const START_AFTER_WELCOME_DAYS = 2;
export const AWAY_DAYS = 30;
export const BACK_AGAIN_DAYS = 90;
// the weekly email went this lately: no second email that week
export const WEEKLY_LATELY_DAYS = 5;
// the most series an away email lists
export const BACK_MOST_LINES = 8;

export type LifeKind = "welcome" | "start" | "back";
// in digest_items: told once ("life:welcome"), or again after a while
export const lifeKey = (kind: LifeKind) => `life:${kind}`;

// No two of our emails to a reader this close together, whichever went
// first: the weekly one (digestSender.ts) and these (lifeEmails.ts) each
// wait this long after the other. Under a day, so a welcome on Saturday
// morning still leaves Sunday's weekly email
export const MAILS_APART_MS = 20 * 60 * 60_000;
// the emails besides the weekly one, as digest_items names them once sent:
// these ones (lifeKey) and the owner's own (owner/emailRouter.ts mailKey)
export const OTHER_MAILS = ["life:", "mail:"] as const;

// The day's mail all our emails to readers share (weekly and these alike):
// one count, so together they keep to DIGEST_PER_DAY and leave Resend's
// daily room for confirm and reset emails
export const readerMailShare = (day: string) => `weekly-email:${day}`;

// What a new reader's shelf has, for their welcome:
//   empty       no series yet
//   no-volumes  series, but we don't know where they are in any of them, so
//               the weekly email has no release news for them
//   ready       a volume owned (or read, by a reader who tracks volumes)
// `onlyId`: their one series, when it's all they have
export type WelcomeShelf = {
  kind: "empty" | "no-volumes" | "ready";
  onlyId?: number;
};
type WelcomeRow = Parameters<typeof ownedSet>[0] &
  Parameters<typeof placeFor>[0] & { id: number };
export function welcomeShelf(
  rows: WelcomeRow[],
  trackBy: unknown,
): WelcomeShelf {
  if (!rows.length) return { kind: "empty" };
  // where they are, as the weekly email reads it (digestData.ts shelfOf)
  const placed = rows.some(
    (m) =>
      (placeFor(m, trackBy).readVolume ?? 0) >= 1 ||
      [...ownedSet(m)].some((v) => Number.isInteger(v) && v >= 1),
  );
  if (placed) return { kind: "ready" };
  return {
    kind: "no-volumes",
    ...(rows.length === 1 && { onlyId: rows[0]!.id }),
  };
}

// a series with volumes out past where they are: "Blue Box, vols. 15-17"
export type BacklogLine = {
  mangaId: number;
  series: string;
  // the light novel, not the manga of the same name
  novel?: boolean;
  from: number;
  to: number;
  // where they are, when it isn't the one before `from` (they hid some)
  upTo?: number;
  // the first of them, when its ISBN is known: its prices are next to buy
  isbn13?: string | null;
  // the series' covers, best first, for when the book has none of its own
  seriesCovers?: string[];
  // the ones found to be there, just before the email goes (emailCovers.ts
  // withWorkingCovers): the book's own, or the series' in its place
  coverUrl?: string | null;
  seriesCoverUrl?: string | null;
};

export type LifeReader = {
  createdAt: Date;
  // their life emails, and when each went
  sent: Map<string, Date>;
  // the last day they opened the site or app (null: never, since visits
  // were counted)
  lastVisit: Date | null;
  digestSentAt: Date | null;
  series: number;
  toBuy: number;
  backlog: BacklogLine[];
  // when these emails began on this server (lifeEmails.ts launchedAt);
  // LIFE_EMAILS_SINCE when it isn't known
  since?: Date;
};

const daysSince = (then: Date, now: Date) =>
  (now.getTime() - then.getTime()) / DAY_MS;

// the one email a reader is due now, if any (the first that fits)
// The welcome and the day-3 nudge are for accounts made from when they
// shipped: readers who signed up before are left as they were (no late
// welcome). When they shipped is read from the database (lifeEmails.ts);
// this date only stands in when it can't be
export const LIFE_EMAILS_SINCE = new Date("2026-12-17T00:00:00Z");

export function lifeEmailFor(r: LifeReader, now: Date): LifeKind | null {
  const age = daysSince(r.createdAt, now);
  const welcomed = r.sent.get(lifeKey("welcome"));
  const newSinceLaunch = r.createdAt >= (r.since ?? LIFE_EMAILS_SINCE);
  if (
    !welcomed &&
    newSinceLaunch &&
    !r.digestSentAt &&
    now.getTime() - r.createdAt.getTime() >= WELCOME_AFTER_MS &&
    age <= WELCOME_WITHIN_DAYS
  )
    return "welcome";
  if (
    welcomed &&
    newSinceLaunch &&
    !r.sent.has(lifeKey("start")) &&
    age >= START_AFTER_DAYS &&
    age <= START_WITHIN_DAYS &&
    daysSince(welcomed, now) >= START_AFTER_WELCOME_DAYS &&
    (r.series === 0 || r.toBuy === 0)
  )
    return "start";
  const back = r.sent.get(lifeKey("back"));
  if (
    r.lastVisit &&
    daysSince(r.lastVisit, now) >= AWAY_DAYS &&
    (!back || daysSince(back, now) >= BACK_AGAIN_DAYS) &&
    (!r.digestSentAt || daysSince(r.digestSentAt, now) >= WEEKLY_LATELY_DAYS) &&
    r.backlog.length > 0
  )
    return "back";
  return null;
}

// The volumes out for their shelf past where they are, by series: single
// volumes only (an edition's books are their own question), each out for
// certain (surelyOut), and none they've hidden or seen on the site. Most first; so many series at most
export function backlogOf(shelf: DigestSeries[], today: string) {
  const lines = shelf.flatMap((series): BacklogLine[] => {
    if (series.line) return [];
    const whole = series.owned.filter((v) => Number.isInteger(v) && v >= 1);
    const furthest = Math.max(0, series.readVolume ?? 0, ...whole);
    if (furthest < 1) return [];
    const mine = new Set(whole);
    const out = series.volumes
      .filter(
        (v) =>
          v.volume != null &&
          Number.isInteger(v.volume) &&
          v.volume > furthest &&
          !mine.has(v.volume) &&
          surelyOut(v.published, today),
      )
      .map((v) => v.volume!);
    if (!out.length) return [];
    // from the one after theirs, as far as it runs unbroken
    const has = new Set(out);
    let from = furthest + 1;
    while (has.has(from) && dismissed(series, from)) from++;
    if (!has.has(from)) return [];
    let to = from;
    while (has.has(to + 1) && !dismissed(series, to + 1)) to++;
    const first = series.volumes.find((v) => v.volume === from);
    return [
      {
        mangaId: series.mangaId,
        series: series.name,
        ...(series.novel && { novel: true }),
        from,
        to,
        ...(from > furthest + 1 && { upTo: furthest }),
        isbn13: first?.isbn13?.trim() || null,
        ...(series.seriesCovers?.length && {
          seriesCovers: series.seriesCovers,
        }),
      },
    ];
  });
  return lines
    .sort((a, b) => b.to - b.from - (a.to - a.from))
    .slice(0, BACK_MOST_LINES);
}

// "Vol. 15", "Vols. 15-17"
export const upToOf = (line: BacklogLine) => line.upTo ?? line.from - 1;
export const volumesText = (line: BacklogLine) =>
  line.from === line.to ? `Vol. ${line.from}` : `Vols. ${line.from}-${line.to}`;
