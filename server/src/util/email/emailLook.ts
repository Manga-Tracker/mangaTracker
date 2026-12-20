// How every email of ours is drawn: the page with its name band, then the
// pieces that go on it. One look at three levels, by how calm an email has to
// be: a moving strip of Kenji (the welcomes, the day-3 tips, away a month), a
// still panel (the weekly email, which comes often), and one flat line of
// colour (what an account needs: confirming an address, a new password). The
// pictures are scripts/emailArt.ts's, served by the site from
// client/public/email: an email already sent keeps loading its own, so never
// delete one, and give changed art a new name.
//
// Every word that matters is text, not a picture. What only some inboxes do
// (the headline's tilt, a moving picture) is never needed to read it.
import { site } from "./site.js";

export const INK = "#1d1a16";
export const SOFT = "#4a443b";
export const FAINT = "#6f6758";
export const RED = "#963d31";
// the site's button and stamp red, and its paper and card
export const STAMP = "#b14a3c";
export const PAPER = "#f3eee2";
export const CARD = "#fbf8f0";
export const FONT = "font-family:Arial, Helvetica, sans-serif;";
// the site's brand face is Bangers, which inboxes can't load: Impact is the
// poster face most have, and the nearest in spirit. (Android has none: its
// own narrow face is the nearest)
export const DISPLAY =
  "font-family:Impact, 'Arial Narrow Bold', 'Arial Black', sans-serif-condensed, sans-serif; font-weight:bold;";
export const TABLE =
  'role="presentation" cellpadding="0" cellspacing="0" border="0"';

// a reader's own words (a series' name is theirs to type) never as HTML
export const esc = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const picture = (file: string) => esc(`${site()}/email/${file}`);

// each kind of email has its colour: its strip, panel or line, and its boxes
const COLOURS = {
  "welcome-first": "#f2b630",
  "welcome-marks": "#9cc0c4",
  "welcome-ready": "#e9ada1",
  "reminder-list": "#b3c99b",
  "back-reading": "#b9add0",
  "price-name": "#d9c09a",
  weekly: "#e79a5c",
  "start-weekly": "#e9ada1",
  account: "#9cc0c4",
};
type Look = keyof typeof COLOURS;
// the ones with a strip, and what Kenji says in it
const SAYS = {
  "welcome-first": "What's first?",
  "welcome-marks": "Which ones do you own?",
  "welcome-ready": "Nice shelf! I'm on watch.",
  "reminder-list": "Bring them all!",
  "back-reading": "One more chapter...",
  "price-name": "What would you pay?",
} satisfies Partial<Record<Look, string>>;
export type Strip = keyof typeof SAYS;

// blank room after the preview words, so an inbox doesn't fill the line
// with the top of the email
const PREVIEW_END = "&#847;&zwnj;&nbsp;".repeat(80);

// Outlook on Windows has no max-width: a table of that width around it
const OUTLOOK_WIDTH = [
  `<!--[if mso]><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="540" align="center"><tr><td><![endif]-->`,
  `<!--[if mso]></td></tr></table><![endif]-->`,
];

// The page every email of ours is drawn on: an ink band with the name, the
// email's strip, panel or line (`art`, below), then one panel, ink-bordered
// with the site's offset ink shadow (a thicker right and bottom edge: every
// inbox draws borders, few draw box-shadow). Light only: it says so, and
// Gmail's apps and Apple Mail leave the paper alone in the dark (Outlook and
// Yahoo may still recolour it)
export const page = (
  title: string,
  preview: string,
  card: string,
  footer: string,
  art: string,
) =>
  `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light only">
  <meta name="supported-color-schemes" content="light only">
  <style>:root { color-scheme: light only; }</style>
  <title>${esc(title)}</title>
</head>
<body style="margin:0; padding:0; background-color:${PAPER};">
  <!-- shown beside the subject in the inbox, hidden in the email itself -->
  <div style="display:none; max-height:0; overflow:hidden; opacity:0; mso-hide:all; color:${PAPER};">${esc(preview)}${PREVIEW_END}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PAPER}" style="background-color:${PAPER};">
    <tr>
      <td align="center" style="padding:16px 12px 32px 12px;">
        ${OUTLOOK_WIDTH[0]}
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:540px;">
          <tr>
            <td bgcolor="${INK}" style="background-color:${INK}; padding:9px 16px; border:3px solid ${INK};">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                <td valign="middle" style="padding-right:10px;"><img src="${esc(site())}/icon-192.png" width="28" height="28" alt="" style="display:block; width:28px; height:28px; border:0;"></td>
                <td valign="middle">${letteredName()}</td>
              </tr></table>
            </td>
          </tr>${art}
          <tr>
            <td bgcolor="${CARD}" style="background-color:${CARD}; border-left:3px solid ${INK}; border-right:7px solid ${INK}; border-bottom:7px solid ${INK}; padding:22px 20px 26px 20px;">
${card}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 4px 0 4px; ${FONT} font-size:12px; line-height:1.6; color:${FAINT};">
${footer}
            </td>
          </tr>
        </table>
        ${OUTLOOK_WIDTH[1]}
      </td>
    </tr>
  </table>
</body>
</html>
`;

// With pictures off, what Kenji says is there in words
export const strip = (name: Strip) => {
  const colour = COLOURS[name];
  return `
          <tr>
            <td bgcolor="${colour}" style="background-color:${colour}; border-left:3px solid ${INK}; border-right:7px solid ${INK}; padding:0; font-size:0; line-height:0;"><img src="${picture(`${name}.gif`)}" width="530" alt="Kenji: ${esc(SAYS[name])}" style="display:block; width:100%; height:auto; border:0; ${DISPLAY} font-size:20px; line-height:1.7; text-align:center; color:${INK};"></td>
          </tr>`;
};

// The weekly email's head: the headline on its own colour, beside a small
// still of Kenji who shows what kind of week it is. It comes often, so nothing
// moves and it's no taller than its two lines: the covers come first
export type Week = "weekly-out" | "weekly-soon" | "weekly-prices";
export const weekPanel = (week: Week, plain: string, key: string) => `
          <tr>
            <td bgcolor="${COLOURS.weekly}" style="background-color:${COLOURS.weekly}; border-left:3px solid ${INK}; border-right:7px solid ${INK}; border-bottom:3px solid ${INK}; padding:0;">
              <table ${TABLE} width="100%">
                <tr>
                  <td valign="middle" style="padding:8px 6px 8px 17px;">${headline(plain, key, { size: 25, below: 0 })}</td>
                  <td width="104" valign="bottom" style="width:104px; border-left:3px solid ${INK}; font-size:0; line-height:0;"><img src="${picture(`${week}.png`)}" width="104" height="108" alt="" style="display:block; width:104px; height:108px; border:0;"></td>
                </tr>
              </table>
            </td>
          </tr>`;

// an account email's: one quiet line of colour
export const line = (of: Look) => `
          <tr>
            <td bgcolor="${COLOURS[of]}" height="12" style="height:12px; background-color:${COLOURS[of]}; border-left:3px solid ${INK}; border-right:7px solid ${INK}; border-bottom:3px solid ${INK}; font-size:0; line-height:0;">&nbsp;</td>
          </tr>`;

// the site's name in its own lettering, for the band
const letteredName = () =>
  `<img src="${picture("name.png")}" width="196" height="30" alt="Manga Tracker" style="display:block; width:196px; height:30px; border:0; ${DISPLAY} font-size:22px; line-height:30px; letter-spacing:1px; text-transform:uppercase; color:${CARD};">`;

// the headline: leaning, its last words out of a black block (as the home
// page's), tilted where the inbox can (`straight`: not for an account's email)
export const headline = (
  plain: string,
  key: string,
  { size = 30, below = 18, straight = false } = {},
) =>
  `              <h1 style="margin:0 0 ${below}px 0; word-break:break-word; overflow-wrap:anywhere; ${DISPLAY} font-size:${size}px; line-height:1.28; font-style:italic; letter-spacing:0.5px; text-transform:uppercase; color:${INK};">${esc(plain)}&nbsp; <span style="display:inline-block; padding:3px 13px 4px 9px; background-color:${INK}; line-height:1.12; color:${CARD};${straight ? "" : " transform:rotate(-1.5deg);"}">${esc(key)}</span></h1>`;

const paragraph = (html: string, colour: string, below: number) =>
  `              <p style="margin:0 0 ${below}px 0; word-break:break-word; overflow-wrap:anywhere; ${FONT} font-size:16px; line-height:1.55; color:${colour};">${html}</p>`;
// who we are, in ink; then what to do, softer. The second is HTML
export const words = (hello: string, html: string) =>
  [paragraph(esc(hello), INK, 10), softWords(html)].join("\n");
// either of them alone
export const hello = (text: string) => paragraph(esc(text), INK, 18);
export const softWords = (html: string) => paragraph(html, SOFT, 18);
export const strong = (text: string) =>
  `<strong style="color:${INK};">${esc(text)}</strong>`;

// the one thing to do: the site's red button, ink edge, offset shadow.
// `side`: less of it, for a long label on a narrow phone
export const wideButton = (label: string, url: string, side = 20) =>
  `              <table ${TABLE} width="100%" style="max-width:340px;">
                <tr>
                  <td align="center" bgcolor="${STAMP}" style="mso-padding-alt:14px ${side}px; background-color:${STAMP}; border:2px solid ${INK}; border-right-width:6px; border-bottom-width:6px;">
                    <a href="${esc(url)}" target="_blank" style="display:block; padding:14px ${side}px; ${FONT} font-size:18px; line-height:22px; font-weight:bold; color:${CARD}; text-decoration:none;">${esc(label)}</a>
                  </td>
                </tr>
              </table>`;

// two side by side, for the app in each store: one choice
export const twoButtons = (pair: [string, string][]) =>
  `              <table ${TABLE} width="100%" style="max-width:340px;">
                <tr>${pair
                  .map(
                    ([label, url], i) => `
                  <td width="50%" valign="top" style="padding:${i ? "0 0 0 5px" : "0 5px 0 0"};"><table ${TABLE} width="100%"><tr><td align="center" bgcolor="${STAMP}" style="mso-padding-alt:14px 2px; background-color:${STAMP}; border:2px solid ${INK}; border-right-width:5px; border-bottom-width:6px;"><a href="${esc(url)}" target="_blank" style="display:block; padding:14px 0; ${FONT} font-size:16px; line-height:22px; font-weight:bold; color:${CARD}; text-decoration:none;">${esc(label)}</a></td></tr></table></td>`,
                  )
                  .join("")}
                </tr>
              </table>`;

// a whole line to press, its key words underlined
export const linkLine = (
  before: string,
  link: string,
  after: string,
  url: string,
) =>
  `<a href="${esc(url)}" target="_blank" style="display:block; padding:12px 0; ${FONT} font-size:15px; line-height:1.45; color:${SOFT}; text-decoration:none;">${esc(before)}<span style="color:${RED}; font-weight:bold; text-decoration:underline;">${esc(link)}</span>${esc(after)}</a>`;
export const plainLink = (label: string, url: string) =>
  `              <a href="${esc(url)}" target="_blank" style="display:inline-block; padding:13px 16px 11px 0; ${FONT} font-size:15px; line-height:20px; font-weight:bold; color:${RED}; text-decoration:underline;">${esc(label)}</a>`;
export const lastLine = (text: string) => lastWords(esc(text));
// the same, of HTML
export const lastWords = (html: string) =>
  `              <p style="margin:18px 0 0 0; ${FONT} font-size:15px; line-height:1.5; color:${SOFT};">${html}</p>`;
// words to press inside a line
export const inLink = (label: string, url: string) =>
  `<a href="${esc(url)}" style="padding:13px 0; color:${RED}; font-weight:bold; text-decoration:underline;">${esc(label)}</a>`;
// the button's link in full, for when it won't press, and so a careful reader
// can see where it goes. The last thing in the panel
export const linkInFull = (url: string) =>
  `              <p style="margin:22px 0 0 0; ${FONT} font-size:14px; line-height:1.5; color:${FAINT};">Button not working? Copy this into your browser:</p>
              <a href="${esc(url)}" target="_blank" style="display:block; padding:8px 0; font-family:'Courier New', Courier, monospace; font-size:13px; line-height:1.6; word-break:break-all; color:${RED}; text-decoration:underline;">${esc(url)}</a>`;

export const gap = (px: number) =>
  `              <table ${TABLE} width="100%"><tr><td height="${px}" style="height:${px}px; font-size:0; line-height:0;">&nbsp;</td></tr></table>`;
// a small box's words
const boxed = (html: string) =>
  `                  <td valign="middle" bgcolor="${PAPER}" style="background-color:${PAPER}; border:3px solid ${INK}; border-left:0; border-right-width:6px; padding:8px 12px 8px 14px; ${FONT} font-size:15px; line-height:1.45; color:${INK};">${html}</td>`;
// one thing worth knowing, beside a small drawing. `html` is HTML
export const note = (drawing: string, of: Look, html: string) =>
  `${gap(26)}
              <table ${TABLE} width="100%">
                <tr>
                  <td width="84" valign="bottom" bgcolor="${COLOURS[of]}" style="width:84px; background-color:${COLOURS[of]}; border:3px solid ${INK}; font-size:0; line-height:0;"><img src="${picture(`${drawing}.png`)}" width="84" height="92" alt="" style="display:block; width:84px; height:92px; border:0;"></td>
${boxed(html)}
                </tr>
              </table>`;
// the same with no drawing, for an account's email: a plain box
export const aside = (html: string) =>
  `${gap(22)}
              <table ${TABLE} width="100%">
                <tr>
                  <td bgcolor="${PAPER}" style="background-color:${PAPER}; border:3px solid ${INK}; border-right-width:6px; border-bottom-width:6px; padding:12px 14px; ${FONT} font-size:15px; line-height:1.45; color:${INK};">${html}</td>
                </tr>
              </table>`;
export const example = (text: string) =>
  `<span style="display:block; font-size:14px; line-height:1.4; color:${SOFT};">For example:</span><span style="display:block; padding-top:3px; ${DISPLAY} font-size:20px; line-height:1.2; letter-spacing:0.3px; color:${INK};">${esc(text)}</span>`;

// the name of what's under it, out of a black tag as the site's stamps are
export const tag = (title: string) =>
  `              <table ${TABLE}><tr><td style="padding-top:20px;"><h2 style="margin:0; padding:7px 13px 6px 10px; background-color:${INK}; ${DISPLAY} font-size:16px; line-height:1; font-style:italic; letter-spacing:1.2px; text-transform:uppercase; color:${CARD};">${esc(title)}</h2></td></tr></table>`;
// facts worth reading one by one, each under its own name
export const facts = (rows: [string, string][]) =>
  `              <table ${TABLE} width="100%" style="border-top:3px solid ${INK};">${rows
    .map(
      ([name, said], i) => `
                <tr>
                  <td style="padding:11px 0 12px 0; border-bottom:${i === rows.length - 1 ? `3px solid ${INK}` : "2px dashed #d6ccb7"}; ${FONT} font-size:15px; line-height:1.45; color:${SOFT};">${strong(name)}<br>${esc(said)}</td>
                </tr>`,
    )
    .join("")}
              </table>`;

// the steps, each numbered by a volume standing on its own shelf (three are
// drawn)
export const howItWorks = (steps: [string, string, string]) =>
  `${tag("How it works")}
              <table ${TABLE} width="100%">${steps
                .map(
                  (step, i) => `
                <tr>
                  <td width="54" valign="bottom" style="padding:12px 14px 0 8px; border-bottom:5px solid ${INK}; font-size:0; line-height:0;"><img src="${picture(`step-${i + 1}.png`)}" width="40" height="54" alt="${i + 1}" style="display:block; width:40px; height:54px; border:0; background-color:${STAMP}; ${DISPLAY} font-size:24px; line-height:54px; text-align:center; color:${CARD};"></td>
                  <td valign="middle" style="padding:12px 4px 2px 0; border-bottom:5px solid ${INK}; ${FONT} font-size:16px; line-height:1.4; color:${INK};">${esc(step)}</td>
                </tr>`,
                )
                .join("")}
              </table>`;
