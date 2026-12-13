// Which shelf entry a scan is, when names differ by a number, and what it
// takes for readers' answers to count for everyone
import { closeDb, emptyDb, prisma } from "./testDb.js";
import { findOnShelf } from "../../prices/shelfService.js";
import { agreedSeries } from "../../util/shelf/importPicks.js";
import { matchKey } from "../../util/shelf/matchRule.js";
import {
  answeredVolumes,
  saveBookVolumes,
} from "../../util/shelf/bookVolumeAnswers.js";

beforeEach(emptyDb);
afterAll(closeDb);
const ISBN = "9790000000117";
const old = new Date("2026-01-01");
const reader = async (n: number, createdAt = old) =>
  (await prisma.user.create({ data: { username: `voter${n}`, createdAt } })).id;

test("a series is never another with its number changed", async () => {
  const on = async (shelf: string, scanned: string) =>
    (await findOnShelf([{ name: shelf }], scanned))?.name ?? null;
  expect(await on("Persona 5", "Persona 4")).toBeNull();
  expect(await on("No. 6", "No. 5")).toBeNull();
  expect(await on("Persona 4", "Persona 4")).toBe("Persona 4");
  expect(await on("Kaiju No. 8", "Kaiju No. 8")).toBe("Kaiju No. 8");
  expect(await on("Mob Psycho", "Mob Psycho 100")).toBe("Mob Psycho");
  expect(await on("Vagabond VIZBIG Edition", "Vagabond")).not.toBeNull();
});

test("what a book holds is everyone's only when most agree, and not by new accounts", async () => {
  const today = new Date();
  for (const n of [1, 2, 3])
    await saveBookVolumes(await reader(n, today), ISBN, [9]);
  expect(await answeredVolumes(ISBN)).toBeNull();
  for (const n of [4, 5, 6])
    await saveBookVolumes(await reader(n), ISBN, [1, 2]);
  expect(await answeredVolumes(ISBN)).toEqual([1, 2]);
  // three say otherwise: no answer for everyone, and each keeps their own
  for (const n of [7, 8, 9]) await saveBookVolumes(await reader(n), ISBN, [3]);
  expect(await answeredVolumes(ISBN)).toBeNull();
  const own = await prisma.user.findUniqueOrThrow({
    where: { username: "voter1" },
  });
  expect(await answeredVolumes(ISBN, own.id)).toEqual([9]);
});

test("three accounts made today can't choose a series for everyone", async () => {
  const search = { name: "One Piece", lightNovel: false, exactOnly: false };
  const key = matchKey(search.name, false, false);
  const pick = async (userId: number, anilistId: number) =>
    prisma.importPick.create({
      data: { userId, key, anilistId, name: "x", pickedAt: new Date() },
    });
  for (const n of [1, 2, 3]) await pick(await reader(n, new Date()), 30002);
  expect(await agreedSeries(search)).toBeNull();
  for (const n of [4, 5, 6]) await pick(await reader(n), 30013);
  expect(await agreedSeries(search)).toBe(30013);
});
