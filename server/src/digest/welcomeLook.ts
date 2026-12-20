// How the welcome emails and the day-3 reminder are drawn (digestEmail.ts
// welcomeMail, startMail): a manga strip of Kenji, a headline lettered as the
// site's titles are, one wide button, and one small drawn box. The weekly
// email keeps its own quieter look. The pictures are scripts/emailArt.ts's,
// served by the site from client/public/email: an email already sent keeps
// loading its own, so never delete one, and give changed art a new name.
//
// Every word that matters is text, not a picture. What only some inboxes do
// (the headline's tilt, a moving picture) is never needed to read it.
import { site } from "../util/email/emailTemplate.js";

const INK = "#1d1a16";
const SOFT = "#4a443b";
const RED = "#963d31";
const STAMP = "#b14a3c";
const PAPER = "#f3eee2";
const CARD = "#fbf8f0";
const FONT = "font-family:Arial, Helvetica, sans-serif;";
// (Android has no Impact: its own narrow face is the nearest)
const DISPLAY =
  "font-family:Impact, 'Arial Narrow Bold', 'Arial Black', sans-serif-condensed, sans-serif; font-weight:bold;";
const TABLE = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';

const esc = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const picture = (file: string) => esc(`${site()}/email/${file}`);

// each email's strip: what Kenji says in it, and its colour (which its small
// box shares)
const STRIPS = {
  "welcome-first": { says: "What's first?", colour: "#f2b630" },
  "welcome-marks": { says: "Which ones do you own?", colour: "#9cc0c4" },
  "welcome-ready": { says: "Nice shelf! I'm on watch.", colour: "#e9ada1" },
  "reminder-list": { says: "Bring them all!", colour: "#b3c99b" },
};
export type Strip = keyof typeof STRIPS;

// With pictures off, what Kenji says is there in words
export const strip = (name: Strip) => {
  const { says, colour } = STRIPS[name];
  return `
          <tr>
            <td bgcolor="${colour}" style="background-color:${colour}; border-left:3px solid ${INK}; border-right:7px solid ${INK}; padding:0; font-size:0; line-height:0;"><img src="${picture(`${name}.gif`)}" width="530" alt="Kenji: ${esc(says)}" style="display:block; width:100%; height:auto; border:0; ${DISPLAY} font-size:20px; line-height:1.7; text-align:center; color:${INK};"></td>
          </tr>`;
};

// the site's name in its own lettering, for the band
export const letteredName = () =>
  `<img src="${picture("name.png")}" width="196" height="30" alt="Manga Tracker" style="display:block; width:196px; height:30px; border:0; ${DISPLAY} font-size:22px; line-height:30px; letter-spacing:1px; text-transform:uppercase; color:${CARD};">`;

// the headline: leaning, its last words out of a black block (as the home
// page's), tilted where the inbox can
export const headline = (plain: string, key: string) =>
  `              <h1 style="margin:0 0 18px 0; word-break:break-word; overflow-wrap:anywhere; ${DISPLAY} font-size:30px; line-height:1.28; font-style:italic; letter-spacing:0.5px; text-transform:uppercase; color:${INK};">${esc(plain)}&nbsp; <span style="display:inline-block; padding:3px 13px 4px 9px; background-color:${INK}; line-height:1.12; color:${CARD}; transform:rotate(-1.5deg);">${esc(key)}</span></h1>`;

// who we are, in ink; then what to do, softer. The second is HTML
export const words = (hello: string, html: string) =>
  [
    [esc(hello), INK, 10],
    [html, SOFT, 18],
  ]
    .map(
      ([said, colour, below]) =>
        `              <p style="margin:0 0 ${below}px 0; word-break:break-word; overflow-wrap:anywhere; ${FONT} font-size:16px; line-height:1.55; color:${colour};">${said}</p>`,
    )
    .join("\n");
export const strong = (text: string) =>
  `<strong style="color:${INK};">${esc(text)}</strong>`;

export const wideButton = (label: string, url: string) =>
  `              <table ${TABLE} width="100%" style="max-width:340px;">
                <tr>
                  <td align="center" bgcolor="${STAMP}" style="mso-padding-alt:14px 20px; background-color:${STAMP}; border:2px solid ${INK}; border-right-width:6px; border-bottom-width:6px;">
                    <a href="${esc(url)}" target="_blank" style="display:block; padding:14px 20px; ${FONT} font-size:18px; line-height:22px; font-weight:bold; color:${CARD}; text-decoration:none;">${esc(label)}</a>
                  </td>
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
export const lastLine = (text: string) =>
  `              <p style="margin:18px 0 0 0; ${FONT} font-size:15px; line-height:1.5; color:${SOFT};">${esc(text)}</p>`;

// one thing worth knowing, beside a small drawing. `html` is HTML
export const note = (drawing: string, of: Strip, html: string) =>
  `              <table ${TABLE} width="100%"><tr><td height="26" style="height:26px; font-size:0; line-height:0;">&nbsp;</td></tr></table>
              <table ${TABLE} width="100%">
                <tr>
                  <td width="84" valign="bottom" bgcolor="${STRIPS[of].colour}" style="width:84px; background-color:${STRIPS[of].colour}; border:3px solid ${INK}; font-size:0; line-height:0;"><img src="${picture(`${drawing}.png`)}" width="84" height="92" alt="" style="display:block; width:84px; height:92px; border:0;"></td>
                  <td valign="middle" bgcolor="${PAPER}" style="background-color:${PAPER}; border:3px solid ${INK}; border-left:0; border-right-width:6px; padding:8px 12px 8px 14px; ${FONT} font-size:15px; line-height:1.45; color:${INK};">${html}</td>
                </tr>
              </table>`;
export const example = (text: string) =>
  `<span style="display:block; font-size:14px; line-height:1.4; color:${SOFT};">For example:</span><span style="display:block; padding-top:3px; ${DISPLAY} font-size:20px; line-height:1.2; letter-spacing:0.3px; color:${INK};">${esc(text)}</span>`;

// the steps, each numbered by a volume standing on its own shelf (three are
// drawn)
export const howItWorks = (steps: [string, string, string]) =>
  `              <table ${TABLE}><tr><td style="padding-top:20px;"><h2 style="margin:0; padding:7px 13px 6px 10px; background-color:${INK}; ${DISPLAY} font-size:16px; line-height:1; font-style:italic; letter-spacing:1.2px; text-transform:uppercase; color:${CARD};">How it works</h2></td></tr></table>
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
