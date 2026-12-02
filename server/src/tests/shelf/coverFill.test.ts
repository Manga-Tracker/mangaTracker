// The shelf's cover look-ups (client/src/lib/coverFill.ts): a series is
// marked as asked about (and left alone for a week) only when AniList
// answered. A failure for now (offline, AniList busy, the server down)
// marks nothing and stops that visit's look-ups, so the next visit asks again
import { jest } from "@jest/globals";

type Hit = { title: string; cover: string; lightNovel: boolean };
let answers: (() => Promise<Hit[]>)[] = [];
let saveStatus = 204;
const kept = new Map<string, string>();

jest.unstable_mockModule("../../../../client/src/lib/anilist.js", () => ({
  searchCovers: () => answers.shift()!(),
}));
jest.unstable_mockModule("../../../../client/src/lib/api.js", () => ({
  apiFetch: async () => new Response(null, { status: saveStatus }),
}));
jest.unstable_mockModule("../../../../client/src/lib/prefs.js", () => ({
  readLocal: (key: string) => kept.get(key) ?? null,
  writeLocal: (key: string, value: string) => kept.set(key, value),
}));
const { fillCovers } = await import("../../../../client/src/lib/coverFill.js");
import type { Manga } from "../../../../client/src/lib/types.js";

const series = (id: number, name: string) =>
  ({ id, name, image: null, lightNovel: false }) as unknown as Manga;
const shelf = [series(1, "Vagabond"), series(2, "Berserk")];
const found = (title: string) => async () => [
  { title, cover: `https://img/${title}.png`, lightNovel: false },
];
const fails = (status?: number) => async () => {
  throw status === undefined
    ? new TypeError("Network request failed")
    : Object.assign(new Error(`AniList responded ${status}`), { status });
};

const run = async () => {
  const shown: number[] = [];
  const done = fillCovers(shelf, new AbortController().signal, (id) =>
    shown.push(id),
  );
  await jest.runAllTimersAsync();
  await done;
  const tried = Object.keys(JSON.parse(kept.get("coverFillTried") ?? "{}"));
  return { shown, tried: tried.map(Number), left: answers.length };
};

beforeEach(() => {
  jest.useFakeTimers();
  kept.clear();
  saveStatus = 204;
});
afterEach(() => jest.useRealTimers());

test("found and saved, or no match: both marked as asked about", async () => {
  answers = [found("Vagabond"), async () => []];
  expect(await run()).toEqual({ shown: [1], tried: [1, 2], left: 0 });
});

test("offline, or AniList busy or down: nothing marked, the rest wait", async () => {
  for (const status of [undefined, 429, 500, 503]) {
    kept.clear();
    answers = [fails(status), found("Berserk")];
    // the second isn't asked about this visit
    expect(await run()).toEqual({ shown: [], tried: [], left: 1 });
  }
});

test("a lasting refusal for one series is an answer: the rest go on", async () => {
  answers = [fails(400), found("Berserk")];
  expect(await run()).toEqual({ shown: [2], tried: [1, 2], left: 0 });
});

test("found but the save failed for now: asked about again next visit", async () => {
  for (const status of [503, 500, 429]) {
    kept.clear();
    saveStatus = status;
    answers = [found("Vagabond"), found("Berserk")];
    expect(await run()).toEqual({ shown: [], tried: [], left: 1 });
  }
  // refused for good (the series gone): marked, never asked about again
  kept.clear();
  saveStatus = 404;
  answers = [found("Vagabond"), async () => []];
  expect(await run()).toEqual({ shown: [], tried: [1, 2], left: 0 });
});

test("the next visit asks about what failed before", async () => {
  answers = [fails(undefined)];
  await run();
  answers = [found("Vagabond"), found("Berserk")];
  expect(await run()).toEqual({ shown: [1, 2], tried: [1, 2], left: 0 });
});
