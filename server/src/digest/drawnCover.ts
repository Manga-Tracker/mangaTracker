// The cover the site draws for a series with no picture (client
// components/drawnCover/DrawnCover.tsx), as an email can have it: the same
// paper tint, screen pattern and layout, picked from the series' name in the
// same way, so a series looks the same in both. Change both together.
import { baseName } from "../prices/lightNovel.js";

// muted print paper: cream, warm, cool, rose, sage, straw
const TINTS = [
  "#fbf8f0",
  "#f3e3cf",
  "#e3eaec",
  "#f1dfdc",
  "#e4ecda",
  "#f2ebcc",
];
// the screen printed over it
const DOTS = "rgba(29,26,22,0.28)";
const PATTERNS = [
  `background-image:radial-gradient(${DOTS} 1px, transparent 1.2px); background-size:7px 7px;`,
  `background-image:repeating-linear-gradient(135deg, ${DOTS} 0, ${DOTS} 1px, transparent 1px, transparent 7px);`,
  `background-image:repeating-linear-gradient(0deg, ${DOTS} 0, ${DOTS} 1px, transparent 1px, transparent 9px);`,
  `background-image:radial-gradient(${DOTS} 1.4px, transparent 1.6px); background-size:11px 11px;`,
  "",
];
// about what four lines hold: mail apps can't be relied on to cut a title
const TITLE_MAX = 36;
const TITLE_LEAST = 12;

// a stable number from the title
const hash = (text: string) => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

// cut at a word where there is one, never through a letter of two halves
export function shortTitle(title: string, most: number) {
  const letters = [...title];
  if (letters.length <= most) return title;
  const cut = letters.slice(0, most - 1).join("");
  // (the last word is whole when a space comes next)
  const word = /\s/.test(letters[most - 1]!) ? cut : cut.replace(/\s+\S*$/, "");
  return `${(word.length >= most / 2 ? word : cut).trimEnd()}…`;
}

// The lettering's size in px: the largest at which no word is broken and
// every line fits, so the cover keeps its height. Counted for the plain bold
// face a phone shows (it has no Impact), which is wider: about seven letters
// to a line at 12px. With the "Out!" stamp at its foot there's less room
const SIZES = [12, 11, 10, 9, 8];
// and a novel's band takes some too
const roomFor = (stamped: boolean, novel: boolean) =>
  stamped ? (novel ? 27 : 40) : novel ? 50 : 52;
export const LINE_HEIGHT = 1.05;
function sizeFor(title: string, room: number) {
  const words = title.split(/\s+/).map((w) => [...w].length);
  const least = SIZES.at(-1)!;
  return SIZES.find((size) => {
    const perLine = Math.floor(88 / size);
    let lines = 1;
    let used = 0;
    for (const word of words) {
      // only the smallest lettering may break a word
      if (word > perLine && size > least) return false;
      if (used && used + 1 + word > perLine) {
        lines++;
        used = 0;
      }
      used += (used ? 1 : 0) + word;
      lines += Math.ceil(used / perLine) - 1;
      used = used % perLine || perLine;
    }
    return lines * size * LINE_HEIGHT <= room;
  });
}

// the title and its size: as much of it as fits, cut shorter when even the
// smallest lettering is too tall
function letteringOf(title: string, room: number) {
  for (let most = TITLE_MAX; most > TITLE_LEAST; most -= 3) {
    const short = shortTitle(title, most);
    const size = sizeFor(short, room);
    if (size) return { title: short, size };
  }
  return { title: shortTitle(title, TITLE_LEAST), size: SIZES.at(-1)! };
}

export function drawnCover(
  series: string,
  { stamped = false, novel = false } = {},
) {
  // a light novel is lettered with its plain name, as on the site
  const title = baseName(series);
  const h = hash(title.toLowerCase());
  return {
    ...letteringOf(title, roomFor(stamped, novel)),
    tint: TINTS[h % TINTS.length]!,
    pattern: PATTERNS[(h >>> 3) % PATTERNS.length]!,
    // where the lettering sits, and whether the top band is ink or red
    low: ((h >>> 6) & 1) === 1,
    red: ((h >>> 7) & 3) === 0,
    bandWide: ((h >>> 9) & 1) === 1,
  };
}
