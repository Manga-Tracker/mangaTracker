// The year in manga as one picture to post, 1080 by 1920 (a phone's story):
// the cover of a manga anthology magazine's year issue, in the site's own
// design (no real magazine's name or look). A red masthead, their top three
// series' covers as the cover art over a screentone gradient and speed
// lines, the title the year gave them as the shouted headline, their numbers
// in starburst blurbs, and a barcode with the site's address (never what
// they spent: a cover is posted for anyone to see).
//
// One drawing for both: the website draws it on a browser canvas
// (pages/Year/yearPicture.ts), the app on Skia (MangaTrackerNative
// lib/yearPicture.ts) through a stand-in with the same few calls (Pen), so
// the two pictures are always the same
import { counted, type YearInManga } from "./year";

// the canvas calls the drawing makes: a browser's 2D context has them all
export type PenImage = { width: number; height: number };
// (`I`: what it draws pictures from: a browser image, a Skia image)
export interface Pen<I extends PenImage = PenImage> {
  fillStyle: string | CanvasGradientLike;
  strokeStyle: string | CanvasGradientLike;
  lineWidth: number;
  lineJoin: "round" | "bevel" | "miter";
  globalAlpha: number;
  font: string;
  textAlign: "left" | "center" | "right" | "start" | "end";
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(angle: number): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, start: number, end: number): void;
  fill(): void;
  stroke(): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number, maxWidth?: number): void;
  strokeText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
  drawImage(
    image: I,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
}
// (a browser's gradients and patterns; the drawing uses plain colours)
type CanvasGradientLike = object;

export const COVER_WIDTH = 1080;
export const COVER_HEIGHT = 1920;
const INK = "#1d1a16";
const ACCENT = "#b14a3c";
const CARD = "#fbf8f0";

// text that's made smaller until it fits the width
function fitText(
  ctx: Pen,
  text: string,
  face: string,
  size: number,
  room: number,
) {
  let px = size;
  do {
    ctx.font = `${px}px ${face}`;
    px -= 4;
  } while (ctx.measureText(text).width > room && px > 40);
}

const WIDTH = COVER_WIDTH;
const HEIGHT = COVER_HEIGHT;
const PAPER = "#f3eee2";
const YELLOW = "#f8d46b";
const MASTHEAD = 300;

const rad = (deg: number) => (deg * Math.PI) / 180;

// the same every time for one year (a seeded random): a reader posting
// twice gets the same cover
function seeded(seed: number) {
  let n = Math.max(1, seed);
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}

// Screentone shading: dots that grow from nothing at the top of the art to
// dense at its foot, like a printed gradient
function drawTone(ctx: Pen, top: number, bottom: number) {
  ctx.fillStyle = INK;
  const step = 18;
  for (let y = top; y < bottom; y += step) {
    const shade = (y - top) / (bottom - top);
    const r = shade * shade * 6.5;
    if (r < 0.4) continue;
    const shift = (Math.floor((y - top) / step) % 2) * (step / 2);
    for (let x = shift; x < WIDTH + step; x += step) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// speed lines from a point behind the covers, thin and uneven, inked
function drawSpeedLines(
  ctx: Pen,
  cx: number,
  cy: number,
  random: () => number,
) {
  ctx.save();
  ctx.fillStyle = INK;
  for (let a = 0; a < 360; a += 2.4 + random() * 3) {
    const wide = 0.25 + random() * 0.6;
    const near = 330 + random() * 120;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad(a)) * near, cy + Math.sin(rad(a)) * near);
    ctx.lineTo(
      cx + Math.cos(rad(a - wide)) * 1500,
      cy + Math.sin(rad(a - wide)) * 1500,
    );
    ctx.lineTo(
      cx + Math.cos(rad(a + wide)) * 1500,
      cy + Math.sin(rad(a + wide)) * 1500,
    );
    ctx.closePath();
    ctx.globalAlpha = 0.18 + random() * 0.25;
    ctx.fill();
  }
  ctx.restore();
}

// a cover on the page: tilted, edged in ink, with a hard shadow
function drawCover<I extends PenImage>(
  ctx: Pen<I>,
  image: I,
  x: number,
  y: number,
  w: number,
  tilt: number,
) {
  const h = w * 1.5;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rad(tilt));
  ctx.fillStyle = INK;
  ctx.fillRect(-w / 2 + 16, -h / 2 + 16, w, h);
  const scale = Math.max(w / image.width, h / image.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(
    image,
    (image.width - sw) / 2,
    (image.height - sh) / 2,
    sw,
    sh,
    -w / 2,
    -h / 2,
    w,
    h,
  );
  ctx.lineWidth = 9;
  ctx.strokeStyle = INK;
  ctx.strokeRect(-w / 2, -h / 2, w, h);
  ctx.restore();
}

// a starburst blurb: a jagged star in yellow, inked, with a line or two
function drawBurst(
  ctx: Pen,
  x: number,
  y: number,
  r: number,
  tilt: number,
  lines: string[],
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rad(tilt));
  const points = 16;
  const star = () => {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const at = (i / (points * 2)) * Math.PI * 2;
      const reach = i % 2 ? r * 0.78 : r;
      ctx.lineTo(Math.cos(at) * reach, Math.sin(at) * reach);
    }
    ctx.closePath();
  };
  ctx.translate(10, 10);
  star();
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.translate(-10, -10);
  star();
  ctx.fillStyle = YELLOW;
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.textAlign = "center";
  const [big, small] = lines;
  fitText(ctx, big!, "Bangers", 96, r * 1.35);
  ctx.fillText(big!, 0, small ? 10 : 32);
  if (small) {
    fitText(ctx, small, "Bangers", 50, r * 1.3);
    ctx.fillText(small, 0, 62);
  }
  ctx.restore();
}

// headline lettering: paper-coloured, thick ink outline, a hard shadow
function shout(
  ctx: Pen,
  text: string,
  x: number,
  y: number,
  size: number,
  room: number,
) {
  fitText(ctx, text, "Bangers", size, room);
  ctx.lineJoin = "round";
  ctx.lineWidth = 22;
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.fillText(text, x + 12, y + 12);
  ctx.strokeText(text, x, y);
  ctx.fillStyle = CARD;
  ctx.fillText(text, x, y);
}

// a barcode, its bars from the year, with the site under it
function drawBarcode(ctx: Pen, x: number, y: number, random: () => number) {
  ctx.fillStyle = CARD;
  ctx.fillRect(x - 18, y - 18, 300, 170);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.strokeRect(x - 18, y - 18, 300, 170);
  ctx.fillStyle = INK;
  let at = x;
  while (at < x + 264) {
    const w = 2 + Math.floor(random() * 4) * 2;
    ctx.fillRect(at, y, w, 96);
    at += w + 3 + Math.floor(random() * 3) * 2;
  }
  ctx.font = '500 26px "IBM Plex Mono"';
  ctx.textAlign = "left";
  ctx.fillText("mangatracker.xyz", x, y + 132);
}

// the seed a year's cover is drawn from: the same every time for one year
export const coverSeed = (y: YearInManga) => y.year * 7 + y.chaptersRead + 1;

// The cover, drawn on `ctx` (1080 by 1920), with the covers of their top
// three series already loaded (any that wouldn't load left out)
export function drawYearCover<I extends PenImage>(
  ctx: Pen<I>,
  y: YearInManga,
  covers: I[],
) {
  const random = seeded(coverSeed(y));
  // the page, then the art: speed lines behind the covers, shading at the foot
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  drawSpeedLines(ctx, WIDTH / 2, 860, random);
  drawTone(ctx, 1050, HEIGHT);

  // the masthead: red, the site's name shouted across it
  ctx.fillStyle = ACCENT;
  ctx.fillRect(0, 0, WIDTH, MASTHEAD);
  ctx.fillStyle = INK;
  ctx.fillRect(0, MASTHEAD - 14, WIDTH, 14);
  ctx.textAlign = "left";
  shout(ctx, "MANGA TRACKER", 46, 205, 190, WIDTH - 100);
  ctx.font = '500 30px "IBM Plex Mono"';
  ctx.fillStyle = CARD;
  ctx.fillText(`THE YEAR ISSUE · VOL. ${y.year}`, 52, 262);

  // the cover art: their top three, fanned
  const spots = [
    { x: 300, y: 760, w: 360, tilt: -8 },
    { x: 780, y: 730, w: 360, tilt: 7 },
    { x: 540, y: 830, w: 400, tilt: -1 },
  ];
  covers.forEach((cover, i) => {
    const spot = spots[covers.length === 1 ? 2 : i]!;
    drawCover(ctx, cover, spot.x, spot.y, spot.w, spot.tilt);
  });

  // the headline: the title the year gave them, shouted
  ctx.save();
  ctx.translate(60, 1330);
  ctx.rotate(rad(-4));
  ctx.textAlign = "left";
  const name = y.title.name.toUpperCase();
  const plain = name.replace(/^THE /, "");
  // the lead-in on a strip of paper tape, so it reads over anything
  ctx.font = "72px Bangers";
  const lead = "THIS YEAR I WAS THE";
  const leadWide = ctx.measureText(lead).width;
  ctx.fillStyle = INK;
  ctx.fillRect(4, -222, leadWide + 36, 92);
  ctx.fillStyle = YELLOW;
  ctx.fillRect(-4, -230, leadWide + 36, 92);
  ctx.fillStyle = INK;
  ctx.fillText(lead, 14, -160);
  shout(ctx, `${plain}!`, 0, 0, 200, WIDTH - 140);
  ctx.restore();

  // the blurbs: their two biggest numbers
  const blurbs: string[][] = [];
  // reading only when it's worth shouting, as the cards show it
  if (y.chaptersRead >= 50) blurbs.push([counted(y.chaptersRead), "CHAPTERS!"]);
  else if (!y.chaptersRead && y.volumesRead >= 5)
    blurbs.push([counted(y.volumesRead), "VOLUMES READ!"]);
  if (y.volumesAdded)
    blurbs.push([`+${counted(y.volumesAdded)}`, "NEW VOLUMES!"]);
  if (y.seriesFinished && blurbs.length < 2)
    blurbs.push([counted(y.seriesFinished), "FINISHED!"]);
  const burstSpots = [
    { x: 190, y: 470, r: 165, tilt: -12 },
    { x: 860, y: 1560, r: 150, tilt: 9 },
  ];
  blurbs.slice(0, 2).forEach((lines, i) => {
    const b = burstSpots[i]!;
    drawBurst(ctx, b.x, b.y, b.r, b.tilt, lines);
  });

  // the title's line, as the cover's strapline on an ink band
  ctx.save();
  ctx.translate(70, 1450);
  ctx.rotate(rad(-4));
  ctx.font = '500 28px "IBM Plex Mono"';
  const lineWide = Math.min(ctx.measureText(y.title.line).width, 640);
  ctx.fillStyle = INK;
  ctx.fillRect(-16, -44, lineWide + 32, 62);
  ctx.fillStyle = CARD;
  ctx.textAlign = "left";
  ctx.fillText(y.title.line, 0, -4, 640);
  ctx.restore();

  drawBarcode(ctx, 70, 1700, random);
}
