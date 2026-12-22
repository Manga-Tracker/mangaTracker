// Draws the emails' pictures (src/util/email/emailLook.ts): the moving manga
// strips, with Kenji on the left and what the email is about on the right,
// and the small stills. Writes them to client/public/email, which the site
// serves.
//
//   npx tsx scripts/emailArt.ts                  all of them
//   ONLY=back-reading,weekly-out npx tsx ...     those alone
//
// Kenji is read from the site's own drawing (client Mascot.tsx). Needs Chrome
// (CHROME, else the Mac's) and ffmpeg. Each plays twice, under five seconds
// in all, and rests on its last frame; Outlook shows the first one only, so
// that one has to make sense alone. An email already sent keeps loading its
// file: never delete one, and give changed art a new name.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// (CLIENT and OUT: to draw somewhere else, without touching the site)
const CLIENT =
  process.env.CLIENT ??
  fileURLToPath(new URL("../../client/", import.meta.url));
const CHROME =
  process.env.CHROME ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const W = 530;
const H = 240;
const FRAMES = 22;
const FPS = 10;

// the site's colours (client index.css), and print colours for the spines
const INK = "#1d1a16";
const CARD = "#fbf8f0";
const RED = "#b14a3c";
const YELLOW = "#f2b630";
const TEAL = "#5f7f86";
const GREEN = "#7f9a6c";
const ROSE = "#d79a8f";
// the panels behind Kenji: one colour an email
const SKY = "#9cc0c4";
const PINK = "#e9ada1";
const LEAF = "#b3c99b";
const LILAC = "#b9add0";
const TAN = "#d9c09a";
const ORANGE = "#e79a5c";

// ---------- Kenji, from the site's drawing ----------

type Mood = "confused" | "panic" | "happy" | "curious" | "reading";
const LINE = `fill="none" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round"`;
const PARTS: Record<string, string> = {
  skin: `fill="${CARD}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"`,
  hair: `fill="${INK}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"`,
  book: `fill="${RED}" stroke="${INK}" stroke-width="3"`,
  ink: `${LINE} stroke-width="3.5"`,
  line: `${LINE} stroke-width="3.5"`,
  brow: `${LINE} stroke-width="5"`,
  thin: `${LINE} stroke-width="2"`,
  eye: `fill="${INK}"`,
  shine: `fill="${CARD}"`,
  mouth: `fill="${RED}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"`,
  sweat: `fill="#f3eee2" stroke="${INK}" stroke-width="2.5"`,
  spark: `fill="${CARD}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"`,
  sfx: `fill="${RED}" stroke="${INK}" stroke-width="1.5" font-family="Bangers" font-size="34"`,
};
const source = readFileSync(
  `${CLIENT}src/components/mascot/Mascot.tsx`,
  "utf8",
);
const drawing = source
  .slice(source.indexOf("{/* hoodie"), source.lastIndexOf("</svg>"))
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
  .replace(/className=\{S\.(\w+)\}/g, (_, part: string) => {
    if (!PARTS[part]) throw new Error(`Mascot.tsx has a new part: ${part}`);
    return PARTS[part];
  });
const faceOf = (mood: Mood) => {
  const face = drawing.match(
    new RegExp(`\\{mood === "${mood}" && \\(([\\s\\S]*?)\\n\\s*\\)\\}`),
  )?.[1];
  if (!face) throw new Error(`Mascot.tsx has no "${mood}" face`);
  return face;
};
const body = drawing.slice(0, drawing.indexOf("{mood ==="));
// Kenji without the manga in his hands, so they can do something
const free = body.replace(
  /<rect[\s\S]*?\/>\s*<path[^>]*rotate\(-6[^>]*\/>/,
  "",
);

type Pose = { x?: number; y?: number; turn?: number; size?: number };
const placed = (
  inner: string,
  { x = 14, y = 0, turn = 0, size = 1.2 }: Pose = {},
) =>
  `<g transform="translate(${x} ${H + 4 - 158 * size + y}) scale(${size}) rotate(${turn} 70 150)">${inner}</g>`;
// a sleeve along `d`, and the hand at its end
const arm = (d: string, x: number, y: number) =>
  `<path d="${d}" fill="none" stroke="${INK}" stroke-width="23" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${CARD}" stroke-width="17" stroke-linecap="round"/><circle cx="${x}" cy="${y}" r="10" fill="${CARD}" stroke="${INK}" stroke-width="3"/>`;
const cheer =
  arm("M42 150Q18 147 12 126", 9, 114) +
  arm("M98 150Q126 146 136 122", 140, 110);
const pointing = arm("M98 150Q120 150 132 134", 140, 126);
const binoculars = (glint: number) =>
  // (the fringe filled in: the gaps in it read as a frown over the lenses)
  `<path d="M42 42H98V70H42Z" fill="${INK}"/>${arm("M38 152Q4 138 22 104", 26, 92)}${arm("M102 152Q136 138 118 104", 114, 92)}
  <rect x="60" y="64" width="20" height="20" rx="3" fill="${RED}" stroke="${INK}" stroke-width="4"/>
  ${[48, 92]
    .map(
      (
        x,
      ) => `<circle cx="${x}" cy="76" r="22" fill="${RED}" stroke="${INK}" stroke-width="4"/><circle cx="${x}" cy="76" r="14.500" fill="${SKY}" stroke="${INK}" stroke-width="4"/>
    <path d="M${x - 4 + glint} 83l9-14M${x - 9 + glint} 79l6-9" stroke="${CARD}" stroke-width="4" stroke-linecap="round"/>`,
    )
    .join("")}`;

// ---------- movement ----------

const clamp = (t: number) => Math.min(1, Math.max(0, t));
const part = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
// pops past its size, then settles
const pop = (t: number, at: number) => {
  const k = clamp((t - at) / 0.16);
  return k === 0
    ? 0
    : k < 0.6
      ? (k / 0.6) * 1.2
      : 1.2 - ((k - 0.6) / 0.4) * 0.2;
};
const hop = (t: number, a: number, b: number, high: number) =>
  -high * Math.sin(part(t, a, b) * Math.PI);

// ---------- the things in it ----------

const FLOOR = 214;
const TALL = [112, 104, 116, 107, 112];
type Book = { x: number; w: number; i: number; fill?: string };
const COLOURS = [RED, TEAL, YELLOW, GREEN, ROSE];

const volume = ({ x, w, i, fill }: Book, dx = 0, dy = 0, turn = 0) => {
  const h = TALL[i % 5]!;
  return `<g transform="translate(${(x + dx).toFixed(1)} ${(FLOOR - h + dy).toFixed(1)}) rotate(${turn.toFixed(1)} ${w / 2} ${h / 2})">
    <rect width="${w}" height="${h}" rx="3" fill="${fill ?? COLOURS[i % 5]}" stroke="${INK}" stroke-width="4"/>
    <path d="M8 24V${h - 24}" stroke="#fff" stroke-opacity=".45" stroke-width="4" stroke-linecap="round"/>
    <path d="M2 15h${w - 4}M2 ${h - 14}h${w - 4}" stroke="${INK}" stroke-width="3"/>
    <circle cx="${w / 2}" cy="${h / 2 + 1}" r="${w * 0.33}" fill="${CARD}" stroke="${INK}" stroke-width="3"/>
    <text x="${w / 2}" y="${h / 2 + 1 + w * 0.2}" text-anchor="middle" font-family="Bangers" font-size="${w * 0.56}" fill="${INK}">${i + 1}</text>
  </g>`;
};
// one with no number on it, and its empty place
const plain = ({ x, w, i }: Book, dy = 0, turn = 0) => {
  const h = TALL[i % 5]!;
  return `<g transform="translate(${x} ${(FLOOR - h + dy).toFixed(1)}) rotate(${turn.toFixed(1)} ${w / 2} ${h / 2})"><rect width="${w}" height="${h}" rx="3" fill="${COLOURS[i % 5]}" stroke="${INK}" stroke-width="4"/><path d="M8 24V${h - 24}" stroke="#fff" stroke-opacity=".45" stroke-width="4" stroke-linecap="round"/><path d="M2 15h${w - 4}M2 ${h - 14}h${w - 4}" stroke="${INK}" stroke-width="3"/><rect x="${w * 0.3}" y="28" width="${w * 0.4}" height="${h - 56}" fill="${CARD}" stroke="${INK}" stroke-width="3"/></g>`;
};
const blank = ({ x, w, i }: Book) =>
  `<rect x="${x}" y="${FLOOR - TALL[i % 5]!}" width="${w}" height="${TALL[i % 5]}" rx="3" fill="${CARD}" stroke="${INK}" stroke-opacity=".6" stroke-width="3" stroke-dasharray="8 6"/>`;
const ribbon = ({ x, w, i }: Book) =>
  `<path d="M${x + w - 18} ${FLOOR - TALL[i % 5]! - 12}v36l7-7 7 7v-36Z" fill="${YELLOW}" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"/>`;
// where one is missing; `wanted`: the next one
const gap = ({ x, w, i }: Book, wanted = false) => {
  const h = TALL[i % 5]!;
  return `<g transform="translate(${x} ${FLOOR - h})">
    <rect width="${w}" height="${h}" rx="3" fill="${wanted ? "#fbe3a6" : CARD}" stroke="${INK}" stroke-opacity="${wanted ? 1 : 0.6}" stroke-width="3" stroke-dasharray="8 6"/>
    <text x="${w / 2}" y="${h / 2 + w * 0.2}" text-anchor="middle" font-family="Bangers" font-size="${w * 0.56}" fill="${INK}" fill-opacity="${wanted ? 1 : 0.62}">${i + 1}</text>
  </g>`;
};
const plank = (x: number) =>
  `<path d="M${x} ${FLOOR + 6}H540" stroke="${INK}" stroke-width="10"/>`;

// a speech bubble; its tail ends at Kenji's cheek
const bubble = (
  text: string,
  x: number,
  width: number,
  [tx, ty]: [number, number],
  size = 1,
) => {
  const a = x + 16;
  return `<g transform="translate(${x + width / 2} 34) scale(${size}) translate(${-x - width / 2} -34)">
    <path d="M${x + 18} 9H${x + width - 18}Q${x + width} 9 ${x + width} 27V41Q${x + width} 59 ${x + width - 18} 59H${a + 24}L${tx} ${ty}L${a} 59H${x + 18}Q${x} 59 ${x} 41V27Q${x} 9 ${x + 18} 9Z" fill="${CARD}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <text x="${x + width / 2}" y="45.5" text-anchor="middle" font-family="Bangers" font-size="32" letter-spacing=".6" fill="${INK}">${text}</text>
  </g>`;
};

// a jagged sound-effect burst, its lettering big enough for a phone
const burst = (
  text: string,
  x: number,
  y: number,
  size: number,
  fill = YELLOW,
) => {
  if (size <= 0) return "";
  const points = Array.from({ length: 22 }, (_, i) => {
    const far = i % 2 ? 0.78 : i % 4 ? 1.06 : 0.96;
    const a = (i / 22) * Math.PI * 2;
    return `${(Math.cos(a) * 60 * far).toFixed(1)},${(Math.sin(a) * 36 * far).toFixed(1)}`;
  }).join(" ");
  return `<g transform="translate(${x} ${y}) rotate(-8) scale(${size.toFixed(2)})">
    <polygon points="${points}" transform="translate(4 4)" fill="${INK}"/>
    <polygon points="${points}" fill="${fill}" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"/>
    <text y="11.5" text-anchor="middle" font-family="Bangers" font-size="33" fill="${fill === RED ? CARD : INK}">${text}</text>
  </g>`;
};
const tick = ({ x, i }: Book, size: number) =>
  size <= 0
    ? ""
    : `<g transform="translate(${x + 15} ${FLOOR - TALL[i % 5]! + 4}) scale(${size.toFixed(2)})">
    <circle r="19" fill="${CARD}" stroke="${INK}" stroke-width="4"/>
    <path d="M-9 0l6.500 7.500L10-8" fill="none" stroke="${RED}" stroke-width="6.500" stroke-linecap="round" stroke-linejoin="round"/>
  </g>`;
// a fat red marker, its tip at x, y
const marker = (x: number, y: number) =>
  `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(64)" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round">
    <path d="M-5 -12L0 0L5 -12Z" fill="${RED}"/><path d="M-11 -26L-6 -12H6L11 -26Z" fill="${CARD}"/><rect x="-11" y="-76" width="22" height="50" rx="3" fill="${RED}"/><path d="M-11 -40H11" /></g>`;
const star = (x: number, y: number, size: number) =>
  size <= 0
    ? ""
    : `<path transform="translate(${x} ${y}) scale(${size.toFixed(2)})" d="M0-15l4 11 11 4-11 4-4 11-4-11-11-4 11-4Z" fill="${YELLOW}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`;

// ---------- the panels ----------

const dots = (id: string) =>
  `<defs>
      <pattern id="d${id}" width="11" height="11" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="5.5" cy="5.5" r="2.6" fill="${INK}" fill-opacity=".2"/></pattern>
      <linearGradient id="g${id}" x2="0" y2="1"><stop offset=".3" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient>
      <mask id="m${id}"><rect width="${W}" height="${H}" fill="url(#g${id})"/></mask>
    </defs>`;
const screen = (id: string) =>
  `<rect width="${W}" height="${H}" fill="url(#d${id})" mask="url(#m${id})"/>`;
// two panels, the gutter between them from `top` to `foot`
const two = (
  id: string,
  colour: string,
  top: number,
  foot: number,
  me: string,
  it: string,
) => `${dots(id)}<clipPath id="l${id}"><path d="M0 0H${top}L${foot} ${H}H0Z"/></clipPath>
    <rect width="${W}" height="${H}" fill="${CARD}"/>
    ${plank(Math.min(top, foot))}
    <g clip-path="url(#l${id})"><rect width="${W}" height="${H}" fill="${colour}"/>${screen(id)}${me}</g>
    <path d="M${top} -4L${foot} ${H + 4}" stroke="${INK}" stroke-width="6"/>
    ${it}`;

// ---------- the strips ----------

const row = (n: number, from: number, step: number, w: number): Book[] =>
  Array.from({ length: n }, (_, i) => ({ x: from + i * step, w, i }));

const STRIPS: Record<string, (t: number, id: string) => string> = {
  // nothing on the shelf: the first volume drops in, and he cheers
  "welcome-first": (t, id) => {
    const books = row(4, 222, 76, 64);
    const fall = part(t, 0.16, 0.36) ** 2;
    const landed = t >= 0.36;
    const squash = t > 0.36 && t < 0.5 ? Math.sin(t * 90) * 2.5 : 0;
    const up = 1 - fall;
    return two(
      id,
      YELLOW,
      206,
      178,
      landed
        ? placed(free + faceOf("happy") + cheer, {
            x: 6,
            size: 1.1,
            y: hop(t, 0.36, 0.56, 14) + hop(t, 0.58, 0.76, 9),
          })
        : placed(free + faceOf("curious") + pointing, { x: 4, size: 1.1 }),
      `${books.map((b) => gap(b)).join("")}
      ${volume(books[0]!, 0, -26 * up + squash, 10 * up)}
      ${burst("Tok!", 340, 100, pop(t, 0.37), RED)}
      ${bubble("What's first?", 192, 212, [166, 112])}`,
    );
  },
  // series, but no volumes marked: each one he marks gets its colour, and
  // the next one shows
  "welcome-marks": (t, id) => {
    const books = row(4, 222, 76, 64);
    const at = [-1, 0.18, 0.42];
    const next = 0.64;
    // the marker goes from book to book, then leaves
    const stops = [
      [318, 146],
      [326, 118],
      [402, 108],
      [600, 60],
    ] as const;
    const legs = [
      [0.02, 0.16],
      [0.26, 0.4],
      [0.5, 0.66],
    ] as const;
    let [px, py]: readonly [number, number] = stops[0];
    legs.forEach(([a, b], i) => {
      const k = part(t, a, b);
      const ease = k * k * (3 - 2 * k);
      px += (stops[i + 1]![0] - stops[i]![0]) * ease;
      py +=
        (stops[i + 1]![1] - stops[i]![1]) * ease - 14 * Math.sin(k * Math.PI);
    });
    const face = t < 0.3 ? "confused" : t < next ? "curious" : "happy";
    return two(
      id,
      SKY,
      180,
      204,
      placed(body + faceOf(face), {
        x: 10,
        turn: t < next ? 3 * Math.sin(t * Math.PI * 4) : 0,
        y: hop(t, next, next + 0.18, 13),
      }),
      `${books
        .map((b, i) =>
          i < 3 && t >= at[i]!
            ? volume(b, 0, hop(t, at[i]!, at[i]! + 0.14, 8))
            : gap(b, i === 3 && t >= next),
        )
        .join("")}
      ${[0, 1, 2].map((i) => tick(books[i]!, pop(t, at[i]!))).join("")}
      ${px < 580 ? marker(px, py) : ""}
      ${burst("Next!", 464, 102, 0.92 * pop(t, next))}
      ${bubble("Which ones do you own?", 196, 326, [172, 118])}`,
    );
  },
  // volumes marked: he looks out for the next one
  "welcome-ready": (t, id) => {
    const books = row(5, 226, 59, 51);
    const look = 4.5 * Math.cos(part(t, 0, 0.72) * Math.PI * 2);
    return two(
      id,
      PINK,
      214,
      186,
      placed(free + faceOf("happy") + binoculars(look), {
        x: 8,
        size: 1.2,
        turn: 3.5 * Math.sin(part(t, 0, 0.72) * Math.PI * 2),
        y: hop(t, 0.72, 0.9, 10),
      }),
      `${books
        .slice(0, 4)
        .map((b, i) =>
          volume(b, 0, hop(t, 0.1 + i * 0.11, 0.34 + i * 0.11, 14)),
        )
        .join("")}${gap(books[4]!, true)}
      ${burst("Next!", 453, 100, 1 + 0.1 * Math.sin(part(t, 0.6, 0.78) * Math.PI))}
      ${bubble("Nice shelf! I'm on watch.", 176, 346, [176, 108])}`,
    );
  },
  // the welcome that names their series: the same watch, and he's impressed
  "welcome-picks": (t, id) => {
    const books = row(5, 226, 59, 51);
    const look = 4.5 * Math.cos(part(t, 0, 0.72) * Math.PI * 2);
    return two(
      id,
      PINK,
      214,
      186,
      placed(free + faceOf("happy") + binoculars(look), {
        x: 8,
        size: 1.2,
        turn: 3.5 * Math.sin(part(t, 0, 0.72) * Math.PI * 2),
        y: hop(t, 0.72, 0.9, 10),
      }),
      `${books
        .slice(0, 4)
        .map((b, i) =>
          volume(b, 0, hop(t, 0.1 + i * 0.11, 0.34 + i * 0.11, 14)),
        )
        .join("")}${gap(books[4]!, true)}
      ${burst("Next!", 453, 100, 1 + 0.1 * Math.sin(part(t, 0.6, 0.78) * Math.PI))}
      ${bubble("Sick picks!", 176, 346, [176, 108])}`,
    );
  },
  // day 3, still empty: the list kept somewhere else, in a box. The volumes
  // jump out of it onto the shelf. One wide panel
  "reminder-list": (t, id) => {
    const books = row(4, 300, 57, 49);
    const done = 0.68;
    const flying = books.map((b, i) => {
      const k = part(t, -0.34 + i * 0.22, -0.02 + i * 0.22);
      if (k === 0)
        return volume(b, 178 + i * 14 - b.x, -18 - (i % 2) * 8, -8 + i * 5);
      const from = 190 + i * 8 - b.x;
      return volume(
        b,
        from * (1 - k),
        -18 * (1 - k) - 36 * Math.sin(k * Math.PI),
        k === 1 ? 0 : 40 * Math.sin(k * Math.PI),
      );
    });
    const out = books.map((_, i) => t >= -0.34 + i * 0.22 && i < 4);
    const jolt = books.some((_, i) => {
      const a = -0.34 + i * 0.22;
      return t > a && t < a + 0.08;
    })
      ? 3
      : 0;
    return `${dots(id)}<rect width="${W}" height="${H}" fill="${LEAF}"/>${screen(id)}
      <rect x="286" y="84" width="260" height="${FLOOR - 82}" fill="${CARD}" stroke="${INK}" stroke-width="4"/>
      ${books.map((b) => gap(b)).join("")}
      ${plank(286)}
      ${flying
        .filter((_, i) => !out[i])
        .reverse()
        .join("")}
      <g transform="translate(0 ${jolt})"><path d="M172 162L158 146H196L206 162M270 162L284 146H246L236 162" fill="#d9b98a" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
        <rect x="172" y="162" width="98" height="${H - 160}" fill="#e6c99c" stroke="${INK}" stroke-width="4"/>
        <rect x="192" y="174" width="58" height="46" fill="${CARD}" stroke="${INK}" stroke-width="3" transform="rotate(-3 221 197)"/>
        <path d="M208 187h32M208 198h32M207 209h32" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><path d="M199 187.500h1M199 198.500h1M198 209.500h1" stroke="${RED}" stroke-width="6" stroke-linecap="round"/></g>
      ${
        t < done
          ? placed(free + faceOf("curious") + pointing, {
              x: 0,
              size: 1.08,
              turn: 2 * Math.sin(t * Math.PI * 6),
            })
          : placed(free + faceOf("happy") + cheer, {
              x: 2,
              size: 1.08,
              y: hop(t, done, 0.86, 16),
            })
      }
      ${flying.filter((_, i) => out[i]).join("")}
      ${star(296, 76, pop(t, 0.72))}${star(514, 84, pop(t, 0.78))}
      ${bubble("Bring them all!", 182, 240, [150, 112])}`;
  },
  // away a month (digestEmail.ts backMail): lost in a book while the next
  // ones land on the shelf. No numbers: which ones is for the email to say
  "back-reading": (t, id) => {
    const books = row(5, 226, 59, 51);
    const at = [-1, -1, 0.14, 0.34, 0.54];
    const up = t >= 0.74;
    return two(
      id,
      LILAC,
      214,
      186,
      placed(body + faceOf(up ? "happy" : "reading"), {
        x: 8,
        size: 1.2,
        turn: up ? 0 : 2 * Math.sin(t * Math.PI * 4),
        y: hop(t, 0.74, 0.92, 12),
      }),
      `${books
        .map((b, i) => {
          const a = at[i]!;
          if (a < 0) return plain(b) + (i === 1 ? ribbon(b) : "");
          if (t < a) return blank(b);
          const k = part(t, a, a + 0.1) ** 2;
          return (
            (k < 1 ? blank(b) : "") +
            plain(b, -34 * (1 - k) + hop(t, a + 0.1, a + 0.22, 7), 9 * (1 - k))
          );
        })
        .join("")}
      ${star(508, 82, pop(t, 0.76))}
      ${bubble("One more chapter...", 190, 280, [176, 112])}`,
    );
  },
  // name your price (startMail): he writes it on the tag, and the phone
  // rings. No number on it: that would look like an offer
  "price-name": (t, id) => {
    const write = part(t, 0.12, 0.46);
    const rung = t >= 0.62;
    const shake = t > 0.62 && t < 0.84 ? 5 * Math.sin(t * 75) : 0;
    return two(
      id,
      TAN,
      206,
      178,
      rung
        ? placed(free + faceOf("happy") + cheer, {
            x: 6,
            size: 1.1,
            y: hop(t, 0.62, 0.8, 14),
          })
        : placed(free + faceOf("curious") + pointing, {
            x: 4,
            size: 1.1,
            turn: 1.5 * Math.sin(t * Math.PI * 5),
          }),
      `${plain({ x: 220, w: 66, i: 0 })}
      <path d="M268 122Q286 112 300 134" fill="none" stroke="${INK}" stroke-width="3.5"/>
      <g transform="rotate(-4 350 152)"><path d="M290 152L310 124H420V180H310Z" fill="${YELLOW}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><circle cx="308" cy="152" r="5.5" fill="${CARD}" stroke="${INK}" stroke-width="3"/>
        <clipPath id="w${id}"><rect x="316" y="120" width="${(100 * write).toFixed(1)}" height="64"/></clipPath>
        ${write === 0 ? `<path d="M324 168H408" stroke="${INK}" stroke-width="3" stroke-dasharray="7 6"/>` : ""}
        <text x="366" y="163" text-anchor="middle" font-family="Bangers" font-size="29" fill="${INK}" clip-path="url(#w${id})">My price</text></g>
      ${t < 0.54 ? marker(322 + 92 * write, 162 - 6 * write + (write > 0 && write < 1 ? 6 * Math.sin(t * 90) : 0)) : ""}
      <g transform="rotate(${shake.toFixed(1)} 478 160)"><rect x="444" y="100" width="66" height="114" rx="10" fill="${INK}"/><rect x="450" y="110" width="54" height="92" rx="3" fill="${rung ? YELLOW : SKY}"/>
        ${rung ? `<path d="M463 168q5-5 5-16q0-13 9-13t9 13q0 11 5 16Z" fill="${CARD}" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"/><path d="M472 174q5 5 10 0" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>` : ""}</g>
      ${burst("Ding!", 462, 92, 0.92 * pop(t, 0.63), RED)}
      ${bubble("What would you pay?", 192, 296, [166, 112])}`,
    );
  },
};

const frame = (
  draw: (t: number, id: string) => string,
  t: number,
  id: string,
) =>
  `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${draw(t, id)}<path d="M0 ${H - 2}H${W}" stroke="${INK}" stroke-width="4"/></svg>`;

// ---------- the small still pictures ----------

const still = (w: number, h: number, inner: string, fill: string) => ({
  w,
  h,
  svg: `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${fill}"/>${inner}</svg>`,
});
// a step: a volume with its number, drawn to the picture's edges, so no
// square of paper shows round it when an inbox goes dark
const step = (n: number, fill: string) =>
  still(
    40,
    54,
    `<rect x="1.500" y="1.500" width="37" height="51" fill="${fill}" stroke="${INK}" stroke-width="3"/><path d="M2 9h36M2 45h36" stroke="${INK}" stroke-width="2"/><circle cx="20" cy="27" r="13" fill="${CARD}" stroke="${INK}" stroke-width="2.500"/><text x="20" y="35" text-anchor="middle" font-family="Bangers" font-size="23" fill="${INK}">${n}</text>`,
    fill,
  );
// dots that fade out at the top: the cell behind can be taller than the
// picture, and no edge shows
const faded = (id: string) =>
  `${dots(id)}<linearGradient id="f${id}" x2="0" y2="1"><stop offset=".1" stop-color="#fff" stop-opacity="0"/><stop offset=".8" stop-color="#fff"/></linearGradient><mask id="k${id}"><rect width="84" height="92" fill="url(#f${id})"/></mask><rect width="84" height="92" fill="url(#d${id})" mask="url(#k${id})"/>`;
// the weekly email's panel: Kenji by what kind of week it is
const PW = 104;
const PH = 108;
const panel = (id: string, inner: string) =>
  still(
    PW,
    PH,
    `${dots(id)}<linearGradient id="f${id}" x2="0" y2="1"><stop offset=".1" stop-color="#fff" stop-opacity="0"/><stop offset=".9" stop-color="#fff"/></linearGradient><mask id="k${id}"><rect width="${PW}" height="${PH}" fill="url(#f${id})"/></mask><rect width="${PW}" height="${PH}" fill="url(#d${id})" mask="url(#k${id})"/>${inner}`,
    ORANGE,
  );
const me = (inner: string, x: number, y: number, size: number) =>
  `<g transform="translate(${x} ${y}) scale(${size})">${inner}</g>`;
const STILLS = {
  // a book is out: he holds it up
  "weekly-out": panel(
    "a",
    `${me(free + faceOf("happy") + arm("M42 150Q18 147 12 126", 9, 114), -3, 16, 0.585)}<g transform="translate(70 8) rotate(10 14 22)"><rect width="28" height="44" rx="2" fill="${RED}" stroke="${INK}" stroke-width="3"/><path d="M1 7h26M1 37h26" stroke="${INK}" stroke-width="2"/><rect x="8" y="13" width="12" height="18" fill="${CARD}" stroke="${INK}" stroke-width="2"/></g>${me(arm("M98 150Q136 146 139 70", 139, 64), -3, 16, 0.585)}`,
  ),
  // one has a day: he's on watch
  "weekly-soon": panel(
    "b",
    me(free + faceOf("happy") + binoculars(3), 10, 15, 0.6),
  ),
  // prices: he has the tag
  "weekly-prices": panel(
    "c",
    `${me(free + faceOf("curious"), -4, 16, 0.585)}<g transform="translate(60 58) rotate(-8)"><path d="M0 15L10 1H41V29H10Z" fill="${YELLOW}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><circle cx="11" cy="15" r="3" fill="${CARD}" stroke="${INK}" stroke-width="2"/><path d="M19 11h15M19 19h10" stroke="${INK}" stroke-width="3" stroke-linecap="round"/></g>${me(arm("M98 150Q118 152 122 132", 122, 127), -4, 16, 0.585)}`,
  ),
  "step-1": step(1, RED),
  "step-2": step(2, TEAL),
  "step-3": step(3, YELLOW),
  // the name, in the site's own lettering
  name: still(
    196,
    30,
    `<text x="1" y="26" font-family="Bangers" font-size="30" letter-spacing="1.2" fill="${CARD}">Manga Tracker</text>`,
    INK,
  ),
  // the example's volume, just in
  "note-fifteen": still(
    84,
    92,
    `${faded("v")}<g transform="translate(23 14) scale(.6) rotate(5 32 60)"><rect width="66" height="108" rx="3" fill="${TEAL}" stroke="${INK}" stroke-width="6"/><path d="M2 16h62M2 92h62" stroke="${INK}" stroke-width="4"/><circle cx="33" cy="54" r="24" fill="${CARD}" stroke="${INK}" stroke-width="4.500"/><text x="32" y="67" text-anchor="middle" font-family="Bangers" font-size="35" fill="${INK}">15</text></g><path d="M0 85H84" stroke="${INK}" stroke-width="7"/><path d="M8 24l8 6M6 42h9M76 24l-8 6M78 42h-9" stroke="${INK}" stroke-width="3.500" stroke-linecap="round"/>`,
    YELLOW,
  ),
  // Kenji with his nose in one book
  "note-reading": still(
    84,
    92,
    `${faded("n")}<g transform="translate(1 1) scale(.585)">${body}${faceOf("reading")}</g>`,
    SKY,
  ),
  // the weekly email, arriving
  "note-mail": still(
    84,
    92,
    `${faded("e")}<g transform="rotate(-7 42 50)" stroke="${INK}" stroke-width="3.500" stroke-linejoin="round"><rect x="9" y="30" width="66" height="46" fill="${CARD}"/><path d="M9 76L34 52M75 76L50 52" fill="none"/><path d="M9 30L42 58L75 30Z" fill="${CARD}"/><circle cx="42" cy="55" r="11" fill="${RED}"/></g><path d="M37.500 49.500q3 0 4.500 1.700q1.500-1.700 4.500-1.700v9q-3 0-4.500 1.700q-1.500-1.700-4.500-1.700Z" fill="${CARD}" transform="rotate(-7 42 50)"/><path d="M14 18l5 7M30 10l2 8M48 8l0 8" stroke="${INK}" stroke-width="3.500" stroke-linecap="round"/>`,
    PINK,
  ),
  // the address, confirmed
  "note-confirm": still(
    84,
    92,
    `${faded("m")}<g stroke="${INK}" stroke-width="3.500" stroke-linejoin="round" fill="none"><rect x="10" y="25" width="60" height="43" fill="${CARD}"/><path d="M10 68L33 46M70 68L47 46"/><path d="M10 25L40 51L70 25Z" fill="${CARD}"/><circle cx="62" cy="65" r="14" fill="${RED}"/><path d="M55.500 65.500l4.500 5 8.500-10" stroke="${CARD}" stroke-width="4.500" stroke-linecap="round"/></g>`,
    PINK,
  ),
  // one volume is a start
  "note-one": still(
    84,
    92,
    `${faded("o")}<g transform="translate(20 12) scale(.62) rotate(-6 32 60)"><rect width="66" height="108" rx="3" fill="${RED}" stroke="${INK}" stroke-width="6"/><path d="M2 16h62M2 92h62" stroke="${INK}" stroke-width="4"/><circle cx="33" cy="54" r="23" fill="${CARD}" stroke="${INK}" stroke-width="4.500"/><text x="33" y="68" text-anchor="middle" font-family="Bangers" font-size="39" fill="${INK}">1</text></g><path d="M0 85H84" stroke="${INK}" stroke-width="7"/>`,
    LEAF,
  ),
};

// ---------- draw ----------

const only = process.env.ONLY?.split(",");
const wanted = <T>(pictures: Record<string, T>) =>
  Object.entries(pictures).filter(([name]) => !only || only.includes(name));
const out = process.env.OUT ?? join(CLIENT, "public/email/");
mkdirSync(out, { recursive: true });
const work = mkdtempSync(join(tmpdir(), "email-art-"));
const font = readFileSync(`${CLIENT}public/fonts/bangers-latin.woff2`).toString(
  "base64",
);
const shoot = (name: string, svg: string, w: number, h: number) => {
  const html = join(work, `${name}.html`);
  const png = join(work, `${name}.png`);
  writeFileSync(
    html,
    `<!doctype html><meta charset="utf-8"><style>@font-face{font-family:Bangers;src:url(data:font/woff2;base64,${font})}body{margin:0}svg{display:block}</style>${svg}`,
  );
  execFileSync(
    CHROME,
    [
      "--headless",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=2",
      `--user-data-dir=${join(work, "chrome")}`,
      `--window-size=${Math.max(w, 500)},${h}`,
      "--virtual-time-budget=3000",
      `--screenshot=${png}`,
      pathToFileURL(html).href,
    ],
    { stdio: "ignore" },
  );
  return png;
};
for (const [name, draw] of wanted(STRIPS)) {
  // every frame in one tall page, so Chrome opens once a strip
  const frames = Array.from({ length: FRAMES }, (_, i) =>
    frame(draw, i / (FRAMES - 1), `${i}`),
  ).join("");
  const sheet = shoot(name, frames, W, H * FRAMES);
  execFileSync("ffmpeg", [
    ...["-y", "-loglevel", "error", "-i", sheet],
    "-filter_complex",
    `untile=1x${FRAMES},setpts=N/${FPS}/TB,fps=${FPS},split[a][b];[a]palettegen=max_colors=32:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`,
    // once more after the first time
    ...["-loop", "1", `${out}${name}.gif`],
  ]);
}
// (the stills in one page, cut apart)
let top = 0;
const spots = wanted<ReturnType<typeof still>>(STILLS).map(([name, s]) => {
  const spot = { name, ...s, y: top };
  top += s.h;
  return spot;
});
// (none wanted: nothing to draw)
const stills = !spots.length
  ? ""
  : shoot("stills", spots.map((s) => s.svg).join(""), 500, top);
for (const s of spots)
  execFileSync("ffmpeg", [
    ...["-y", "-loglevel", "error", "-i", stills],
    ...["-vf", `crop=${s.w * 2}:${s.h * 2}:0:${s.y * 2}`, "-frames:v", "1"],
    `${out}${s.name}.png`,
  ]);
