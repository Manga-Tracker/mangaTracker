import { withoutDirectionMarks } from "../directionMarks.js";
// Names for anyone who hasn't picked their own. Each account always gets the same
// one (with a number, below) until they do, and the profile page offers them
// all through "Surprise me".
export const READER_NAMES = [
  "Chapter Goblin",
  "Cliffhanger Survivor",
  "Tsundoku Champion",
  "Filler Arc Defender",
  "Backlog Wizard",
  "Panel Gremlin",
  "Margin Doodler",
  "Spoiler Dodger",
  "Volume Hoarder",
  "Screentone Spirit",
  "Ink-Stained Menace",
  "Sleepless Reader",
  "Plot Armor Enjoyer",
  "Side Character #7",
  "Hiatus Survivor",
  "Last Panel Peeker",
  "Final Arc Crier",
  "Bookmark Bandit",
  "Right-to-Left Legend",
  "Bonus Page Enjoyer",
  "Power of Friendship",
  "Mysterious Transfer Student",
  "Flashback Enthusiast",
  "Tournament Arc Fan",
  "Author's Note Reader",
  "Cover Art Collector",
  "Dramatic Wind Haver",
  "One More Chapter",
  "Sweat Drop Specialist",
  "Unnamed Background Girl",
];

// The stand-in name: one of the names above and a four-digit number,
// "Spoiler Dodger #4821", so two readers without a name of their own are
// told apart (30 names alone repeated every 30th account). Both come from
// the account's number, so it's always the same for one account and
// nothing is stored; they're stepped by primes, so accounts made one after
// another get names and numbers that look unrelated, and no two of the
// first 30,000 accounts share both
const NAME_STEP = 17;
const NUMBER_STEP = 7919;
const NUMBER_START = 1234;
const NUMBERS = 10_000;

export function defaultReaderName(userId: number) {
  const name = READER_NAMES[(userId * NAME_STEP) % READER_NAMES.length]!;
  const number = (userId * NUMBER_STEP + NUMBER_START) % NUMBERS;
  const digits = String(number).padStart(4, "0");
  // "Side Character #7" carries a number already: it takes this one
  return /#\d+$/.test(name)
    ? name.replace(/#\d+$/, `#${digits}`)
    : `${name} #${digits}`;
}

// the name others see for a reader: theirs, cleaned of characters that
// would turn it around (directionMarks.ts), or else the one picked for them
export const readerName = (user: { id: number; displayName: string | null }) =>
  withoutDirectionMarks(user.displayName ?? "").trim() ||
  defaultReaderName(user.id);

// the number that undoes NUMBER_STEP: (n * NUMBER_STEP * UNDO_STEP) leaves
// n, counting in ten thousands. Found once by trying each (7919 shares no
// factor with 10,000, so one always works)
const UNDO_STEP = (() => {
  for (let k = 1; k < NUMBERS; k++)
    if ((NUMBER_STEP * k) % NUMBERS === 1) return k;
  throw new Error("NUMBER_STEP has no inverse");
})();

// The accounts, up to the highest id, whose stand-in name is this one
// ("spoiler dodger #4821" in any capitals), worked back from its number:
// every id whose number is 4821 is one id plus ten thousands, and of those
// only the ones with the name too. Empty when it isn't a stand-in name
export function idsWithDefaultName(text: string, maxId: number) {
  const wanted = text.trim().toLowerCase();
  const digits = /#(\d{4})$/.exec(wanted)?.[1];
  if (!digits) return [];
  const number = Number(digits);
  const first =
    ((((number - NUMBER_START) * UNDO_STEP) % NUMBERS) + NUMBERS) % NUMBERS;
  const ids: number[] = [];
  for (let id = first || NUMBERS; id <= maxId; id += NUMBERS) {
    if (defaultReaderName(id).toLowerCase() === wanted) ids.push(id);
  }
  return ids;
}

// whether a name is in the stand-in form: one of READER_NAMES, then " #" and
// four digits ("Spoiler Dodger #4821", in any capitals). Each such name is,
// or one day will be, some account's own stand-in, so only that account may
// choose it ("Surprise me" uses five digits, a form stand-ins never take)
export function looksLikeStandIn(text: string) {
  const match = /^(.*) #\d{4}$/.exec(text.trim().toLowerCase());
  if (!match) return false;
  return READER_NAMES.some(
    (name) => name.replace(/\s*#\d+$/, "").toLowerCase() === match[1],
  );
}
