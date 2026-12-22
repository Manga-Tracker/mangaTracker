// The weekly email, the one that confirms an address, and the ones beside
// them (lifeRules.ts), as they're sent: a subject, the HTML, and the same in
// plain words. How they look is util/email/emailLook.ts.
//
// Every link goes to the site, never to a store: stores' affiliate rules
// (Amazon's above all) don't allow their links in email. The price page a
// link opens has the store buttons.
import config from "../config/config.js";
import { site } from "../util/email/site.js";
import {
  CARD,
  DISPLAY,
  FAINT,
  FONT,
  INK,
  PAPER,
  RED,
  SOFT,
  STAMP,
  TABLE,
  aside,
  esc,
  example,
  gap,
  headline,
  hello,
  howItWorks,
  lastLine,
  linkInFull,
  linkLine,
  note,
  page,
  plainLink,
  softWords,
  strip,
  strong,
  tag,
  twoButtons,
  weekPanel,
  wideButton,
  words,
  type Strip,
  type Week,
} from "../util/email/emailLook.js";
import { baseName } from "../prices/lightNovel.js";
import { mailingAddress } from "../owner/siteSettings.js";
import { drawnCover, LINE_HEIGHT, shortTitle } from "./drawnCover.js";
import { emailCover } from "./emailCovers.js";
import { ownerHtml } from "./ownerHtml.js";
import type { WelcomePicks } from "./welcomePicks.js";
import {
  MOST_PER_KIND,
  MOST_PRICES,
  type Digest,
  type ReleaseItem,
} from "./digestRules.js";
import {
  BACK_MOST_LINES,
  upToOf,
  volumesText,
  type BacklogLine,
  type WelcomeShelf,
} from "./lifeRules.js";

export type Mail = {
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
};

// where a visit came from: every link in an email says so (counted on
// arrival: stats/messageVisits.ts), "email" or "email-welcome"
// (before any "#part": after it the site would never see it)
export const from = (url: string, via = "email") => {
  const at = url.indexOf("#");
  const [page, part] = at < 0 ? [url, ""] : [url.slice(0, at), url.slice(at)];
  return `${page}${page.includes("?") ? "&" : "?"}via=${via}${part}`;
};

// the foot every email ends with: the address the law asks for, when given
export const addressLine = () => {
  const address = mailingAddress();
  return address ? `<br>Manga Tracker · ${esc(address)}` : "";
};
const addressText = () => {
  const address = mailingAddress();
  return address ? [`Manga Tracker · ${address}`] : [];
};

// "Nov 24"
const dayText = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
// "$10.99", or "CA$14.99" for a reader in Canada, as the site writes it
const moneyIn = (country: "us" | "ca") => (cents: number) =>
  `${country === "ca" ? "CA$" : "$"}${(cents / 100).toFixed(2)}`;

// a list's last line has no rule under it
const RULE = "border-bottom:2px dashed #d6ccb7;";
const lastRow = (row: string) => row.replaceAll(RULE, "");
const table = (rows: string[]) =>
  `              <table ${TABLE} width="100%">
${[...rows.slice(0, -1), lastRow(rows.at(-1)!)].join("\n")}
              </table>`;
// one kind of news: its name, its lines, and where the rest of them are
const section = (title: string, rows: string[], more = "") =>
  rows.length ? `${tag(title)}\n${table(rows)}${more}` : "";
// the number a book goes by, for the stand-in when it has no cover, as the
// site's stand-in carries it: "Vol. 15" 15, "Vols. 13-15" 13-15, "VIZBIG 3" 3
const numberOf = (book: string) => book.match(/(\d+(?:-\d+)?)\s*$/)?.[1] ?? "";

// a name that says it already, as the reader typed it: "Overlord (Light
// Novel)". For showing only: prices go by lightNovel.ts isNovelName
const saysNovel = (name: string) => /\bnovel\)?\s*$/i.test(name);
// the series where no cover is there to say it's the novel (a subject, the
// plain-text email): "Overlord (novel)"
export const saidName = (item: { series: string; novel?: boolean }) =>
  item.novel && !saysNovel(item.series)
    ? `${item.series} (novel)`
    : item.series;

// The cover in its ink frame, with the site's stamps on it: the black tab
// with its volume (client pages/Prices/VolumeCard.tsx), and "Out!" once it's
// out (one still to come has no stamp: its heading and day say so). A volume
// without a cover gets the series', and with none of those the one the site
// draws from the series' name (drawnCover.ts).
// The stamps are text over a background picture, so a mail app that won't
// show the picture still shows them. Outlook on Windows never shows one
// behind text: it gets the book's own cover as a plain picture instead, or the
// drawn one in place of the series'
type Book = {
  series: string;
  novel?: boolean;
  book: string;
  coverUrl?: string | null;
  seriesCoverUrl?: string | null;
};
const COVER_W = 80;
const COVER_H = 120;
// the first book's cover is half as big again, and everything on it
type Scale = 1 | 1.5;
const at = (scale: Scale) => (px: number) => Math.round(px * scale);
// a label and number longer than this ("Collector's Edition 3") leave the tab
// its number: a phone's plain bold face is wider than Impact
const TAB_MAX = 8;
const tab = (book: string, scale: Scale) => {
  const px = at(scale);
  const number = numberOf(book);
  const label = book.slice(0, book.length - number.length).trim();
  if (!number) return "";
  const small =
    label && label.length + number.length <= TAB_MAX
      ? `<span style="font-size:${px(10)}px; letter-spacing:0.5px;">${esc(label)}</span> `
      : "";
  return `<span style="display:inline-block; padding:${px(4)}px ${px(7)}px ${px(3)}px ${px(6)}px; background-color:${INK}; ${DISPLAY} font-size:${px(number.length > 3 ? 13 : 17)}px; line-height:1; text-transform:uppercase; white-space:nowrap; color:${CARD};">${small}${esc(number)}</span>`;
};
// tilted, where the mail app allows it; straight where it doesn't
const outStamp = (scale: Scale, foot: number) =>
  `<span style="display:inline-block; margin:0 ${at(scale)(5)}px ${at(scale)(foot)}px 0; padding:${at(scale)(3)}px ${at(scale)(6)}px ${at(scale)(2)}px ${at(scale)(6)}px; border:2px solid ${STAMP}; background-color:${CARD}; ${DISPLAY} font-size:${at(scale)(13)}px; line-height:1; letter-spacing:0.5px; text-transform:uppercase; white-space:nowrap; color:${STAMP}; transform:rotate(-4deg);">Out!</span>`;
// the drawn cover's middle: its band, the series' name, and the rule at its
// foot
const lettering = (
  drawn: ReturnType<typeof drawnCover>,
  tight: boolean,
  scale: Scale,
) =>
  `<tr><td align="left" valign="top" height="${at(scale)(11)}" style="height:${at(scale)(11)}px; padding:${at(scale)(7)}px ${at(scale)(6)}px 0 ${at(scale)(6)}px; font-size:0; line-height:0;"><div style="width:${drawn.bandWide ? "100%" : "45%"}; height:4px; background-color:${drawn.red ? STAMP : INK};"></div></td></tr><tr><td align="left" valign="${drawn.low ? "bottom" : "top"}" style="padding:${at(scale)(tight ? 2 : 5)}px ${at(scale)(6)}px; ${DISPLAY} font-size:${at(scale)(drawn.size)}px; line-height:${LINE_HEIGHT}; letter-spacing:0.2px; text-transform:uppercase; word-break:break-word; overflow-wrap:anywhere; color:${INK};"><span style="background-color:${drawn.tint};">${esc(drawn.title)}</span></td></tr>`;
// "Novel" across the foot of a light novel's cover, as the site has it
// (client components/cover/LightNovelBand.tsx), so it's never taken for the
// manga of the same name
const BAND_H = 16;
const NOVEL_BAND = `<tr><td align="center" valign="middle" height="${BAND_H}" bgcolor="${INK}" style="height:${BAND_H}px; background-color:${INK}; font-family:'Courier New', Courier, monospace; font-size:10px; line-height:1; font-weight:bold; letter-spacing:0.5px; text-transform:uppercase; color:${CARD};">Novel</td></tr>`;
const pictureBox = (
  item: Book,
  isOut: boolean,
  picture: string | null,
  scale: Scale,
) => {
  const px = at(scale);
  const w = px(COVER_W);
  const h = px(COVER_H);
  const drawn = picture
    ? null
    : drawnCover(item.series, { stamped: isOut, novel: item.novel });
  const paper = drawn?.tint ?? PAPER;
  const foot = isOut
    ? `<tr><td align="right" valign="bottom" height="${px(28)}" style="height:${px(28)}px; line-height:1;">${outStamp(scale, item.novel ? 4 : 7)}</td></tr>`
    : drawn && !item.novel
      ? `<tr><td valign="bottom" height="8" style="height:8px; padding:0 6px 6px 6px; font-size:0; line-height:0;"><div style="height:2px; background-color:${INK};"></div></td></tr>`
      : "";
  const inside = [
    `<tr><td align="left" valign="top" height="${px(24)}" style="height:${px(24)}px; line-height:1;">${tab(item.book, scale)}</td></tr>`,
    drawn
      ? lettering(drawn, Boolean(isOut && item.novel), scale)
      : `<tr><td style="font-size:0; line-height:0;">&nbsp;</td></tr>`,
    foot,
    item.novel ? NOVEL_BAND : "",
  ].join("");
  // (the pattern is on the table inside: a mail app that won't have it
  // drops that alone, and the tint and frame stay)
  return `<table ${TABLE}><tr><td${picture ? ` background="${esc(picture)}"` : ""} width="${w}" height="${h}" valign="top" bgcolor="${paper}" style="width:${w}px; height:${h}px; background-color:${paper}; background-size:cover; background-position:center; background-repeat:no-repeat; border:2px solid ${INK};"><table ${TABLE} width="${w}" height="${h}" style="width:${w}px; height:${h}px; table-layout:fixed; ${drawn?.pattern ?? ""}">${inside}</table></td></tr></table>`;
};
// the drawn cover in its plainest form, for Outlook in place of a series'
// cover: short, since it's sent beside the real one (Gmail cuts an email
// short at 102 KB)
const plainCover = (item: Book, scale: Scale) => {
  const drawn = drawnCover(item.series);
  return `<table ${TABLE}><tr><td width="${at(scale)(COVER_W)}" height="${at(scale)(COVER_H)}" align="center" bgcolor="${drawn.tint}" style="border:2px solid ${INK}; ${DISPLAY} font-size:${at(scale)(drawn.size)}px; color:${INK};">${esc(drawn.title)}</td></tr>${item.novel ? NOVEL_BAND : ""}</table>`;
};
const forOutlook = (there: string, elsewhere: string) =>
  `<!--[if mso]>${there}<![endif]--><!--[if !mso]><!-->${elsewhere}<!--<![endif]-->`;
const coverBox = (item: Book, isOut: boolean, scale: Scale = 1) => {
  const own = emailCover(item.coverUrl);
  if (own)
    return forOutlook(
      `<img src="${esc(own)}" width="${at(scale)(COVER_W)}" height="${at(scale)(COVER_H)}" alt="${esc(`${saidName(item)} ${item.book}`)}" style="border:2px solid ${INK};">${item.novel ? `<table ${TABLE} width="${at(scale)(COVER_W) + 4}">${NOVEL_BAND}</table>` : ""}`,
      pictureBox(item, isOut, own, scale),
    );
  const series = emailCover(item.seriesCoverUrl);
  return series
    ? forOutlook(
        plainCover(item, scale),
        pictureBox(item, isOut, series, scale),
      )
    : pictureBox(item, isOut, null, scale);
};

// A small cover for a book still to come: its picture with the number on it,
// or the drawn cover's paper with the number alone (its lettering would be
// too small to read)
const SMALL_W = 52;
const SMALL_H = 78;
const smallCover = (item: Book) => {
  const picture = emailCover(item.coverUrl) ?? emailCover(item.seriesCoverUrl);
  const number = numberOf(item.book);
  const drawn = picture ? null : drawnCover(item.series);
  const box = (inside: string, src: string | null) =>
    `<table ${TABLE}><tr><td${src ? ` background="${esc(src)}"` : ""} width="${SMALL_W}" height="${SMALL_H}" align="${src ? "left" : "center"}" valign="${src ? "top" : "middle"}" bgcolor="${drawn?.tint ?? PAPER}" style="width:${SMALL_W}px; height:${SMALL_H}px; background-color:${drawn?.tint ?? PAPER}; background-size:cover; background-position:center; background-repeat:no-repeat; border:2px solid ${INK}; line-height:1;">${inside}</td></tr></table>`;
  const onIt = number
    ? `<span style="display:inline-block; padding:3px 5px 2px 5px; background-color:${INK}; ${DISPLAY} font-size:13px; line-height:1; white-space:nowrap; color:${CARD};">${esc(number)}</span>`
    : "&nbsp;";
  const alone = `<span style="${DISPLAY} font-size:${number.length > 2 ? 20 : 28}px; line-height:1; color:${INK};">${esc(number) || "&nbsp;"}</span>`;
  if (!picture) return box(alone, null);
  const own = emailCover(item.coverUrl);
  return forOutlook(
    own
      ? `<img src="${esc(own)}" width="${SMALL_W}" height="${SMALL_H}" alt="" style="border:2px solid ${INK};">`
      : box(alone, null),
    box(onIt, picture),
  );
};

// the series and the book, in words: the name, "Light Novel" when the name
// doesn't say so, the volume in poster type, then a line or two under it
// (a long word, "Collector's", is set smaller: a narrow phone has no room)
const typeFor = (book: string, size: number) =>
  Math.max(...book.split(" ").map((w) => w.length)) > 8
    ? Math.min(size, 16)
    : size;
// "13-15" stays on one line
const NOWRAP = '<span style="white-space:nowrap;">$&</span>';
const bookWords = (
  item: Book,
  // `size`: the volume's type
  { size, under, toPrices }: { size: number; under: string; toPrices: boolean },
) =>
  `<span style="display:block; font-size:15px; line-height:1.3; font-weight:bold; word-break:break-word; overflow-wrap:anywhere;">${esc(item.series)}</span>${
    item.novel && !saysNovel(item.series)
      ? `
                      <span style="display:block; margin-top:2px; font-size:14px; line-height:1.3; color:${SOFT};">Light Novel</span>`
      : ""
  }
                      <span style="display:block; margin-top:5px; ${DISPLAY} font-size:${typeFor(item.book, size)}px; line-height:1.12; letter-spacing:0.3px; word-break:break-word; overflow-wrap:anywhere; text-transform:uppercase; color:${INK};">${esc(
                        item.book,
                      ).replace(/\d+-\d+$/, NOWRAP)}</span>${
                        under
                          ? `
                      <span style="display:block; margin-top:5px; font-size:14px; line-height:1.4; color:${SOFT};">${esc(
                        under,
                      )
                        .replace(/([a-z]\.?) (\d)/g, "$1&nbsp;$2")
                        .replace("\n", "<br>")}</span>`
                          : ""
                      }${
                        toPrices
                          ? `
                      <span style="display:inline-block; padding:8px 0 6px 0; font-size:15px; line-height:1.3; font-weight:bold; color:${RED}; text-decoration:underline;">See prices</span>`
                          : ""
                      }`;

// A book that's out: its cover and stamps (coverBox), then its words. The
// whole line goes to its page. The first in an email is `first`: bigger
const releaseRow = (
  item: Book,
  url: string,
  under: string,
  { first = false, toPrices = false } = {},
) =>
  `                <tr>
                  <td width="${first ? 124 : 84}" valign="top" style="padding:${first ? "0 14px 4px 0" : "14px 14px 14px 0"}; ${first ? "" : RULE}">
                    <a href="${esc(url)}" target="_blank"${item.novel ? "" : ` aria-hidden="true" tabindex="-1"`} style="text-decoration:none;">${coverBox(item, true, first ? 1.5 : 1)}</a>
                  </td>
                  <td valign="middle" style="padding:${first ? "0 0 4px 0" : "14px 0"}; ${first ? "" : RULE} ${FONT} color:${INK};">
                    <a href="${esc(url)}" target="_blank" style="display:block; color:${INK}; text-decoration:none;">
                      ${bookWords(item, { size: first ? 28 : 22, under, toPrices })}
                    </a>
                  </td>
                </tr>`;

// a day as a page of a wall calendar, for a book still to come
const dayPage = (day: string) => {
  const [month, date] = dayText(day).split(" ");
  return `<table ${TABLE} width="50" style="width:50px; border:2px solid ${INK};"><tr><td align="center" bgcolor="${INK}" style="background-color:${INK}; padding:4px 0 3px 0; ${DISPLAY} font-size:13px; line-height:1; letter-spacing:1px; text-transform:uppercase; color:${CARD};">${month}</td></tr><tr><td align="center" bgcolor="#ffffff" style="background-color:#ffffff; padding:6px 0 5px 0; ${DISPLAY} font-size:24px; line-height:1; color:${INK};">${date}</td></tr></table>`;
};
// A book still to come: smaller, its day at the end of the line. Alone in
// the email it has the big cover, as a book that's out
const soonRow = (
  item: ReleaseItem,
  url: string,
  { first = false, toPrices = false } = {},
) =>
  `                <tr>
                  <td width="${first ? 124 : 56}" valign="${first ? "top" : "middle"}" style="padding:${first ? "0 14px 4px 0" : "12px 12px 12px 0"}; ${first ? "" : RULE}">
                    <a href="${esc(url)}" target="_blank" aria-hidden="true" tabindex="-1" style="text-decoration:none;">${first ? coverBox(item, false, 1.5) : smallCover(item)}</a>
                  </td>
                  <td valign="middle" style="padding:${first ? "0 0 4px 0" : "12px 0"}; ${first ? "" : RULE} ${FONT} color:${INK};">
                    <a href="${esc(url)}" target="_blank" style="display:block; color:${INK}; text-decoration:none;">
                      ${bookWords(item, { size: first ? 28 : 18, under: "", toPrices })}
                    </a>${first ? `<div style="padding-top:10px;">${dayPage(item.day)}</div>` : ""}
                  </td>${
                    first
                      ? ""
                      : `
                  <td width="54" align="right" valign="middle" style="padding:12px 0 12px 10px; ${RULE}">${dayPage(item.day)}</td>`
                  }
                </tr>`;
// a price, on a tag. `small`: the one at the end of a book's row, beside
// its cover and words
const priceTag = (price: string, used: boolean, small = false) => {
  const w = small ? 78 : 92;
  const size = small
    ? price.length > 6
      ? 17
      : 19
    : price.length > 7
      ? 17
      : 21;
  return `<table ${TABLE} width="${w}" style="width:${w}px;"><tr><td align="center" bgcolor="${TAG}" style="background-color:${TAG}; border:2px solid ${INK}; border-right-width:4px; border-bottom-width:4px; padding:${small ? "9px 2px 7px 2px" : "10px 2px 8px 2px"}; ${DISPLAY} font-size:${size}px; line-height:1; white-space:nowrap; color:${INK};">${price}${used ? `<span style="display:block; padding-top:4px; ${FONT} font-size:${small ? 12 : 13}px; font-weight:bold;">used</span>` : ""}</td></tr></table>`;
};
const TAG = "#f2b630";
const PLAIN_VOLUME =
  /^(.+?), Vol(?:ume|\.)? ?(\d+)(?: \((light novel|novel|manga|comic)\))?$/i;
// A price, as the email's other books are: the cover, the series with the
// volume big under it, where it is, and the price on its tag at the end.
// The tag is a link of its own (the price is read out with it); the cover
// isn't (it says the same as the words)
type PricedBook = {
  title: string;
  coverUrl?: string | null;
  seriesCoverUrl?: string | null;
};
const coveredPriceRow = (
  item: PricedBook,
  url: string,
  price: string,
  used: boolean,
  lines: string[],
) => {
  // only a plain "Series, Vol. 4" (or "Volume 4", a light novel's "(light
  // novel)") is split into series and volume: a run ("Vols. 1-3"), a
  // subtitle ("Vol. 12: Special Edition") or no volume at all keeps its
  // whole title, so a special edition's price is never shown as the
  // regular volume's
  const plain = item.title.match(PLAIN_VOLUME);
  const [, series, number, format] = plain ?? [];
  const book: Book = {
    series: series ?? item.title,
    // "Volume 4" as the other lines say it, "Vol. 4"
    book: number ? `Vol. ${number}` : "",
    novel: /novel/i.test(format ?? ""),
    coverUrl: item.coverUrl ?? null,
    seriesCoverUrl: item.seriesCoverUrl ?? null,
  };
  const under = lines.join("\n");
  const words = plain
    ? bookWords(book, { size: 18, under, toPrices: false })
    : `<span style="display:block; font-size:15px; line-height:1.3; font-weight:bold; word-break:break-word; overflow-wrap:anywhere;">${esc(item.title)}</span><span style="display:block; margin-top:5px; font-size:14px; line-height:1.4; color:${SOFT};">${lines.map(esc).join("<br>")}</span>`;
  // the small cover, as the coming books have: with the tag beside it, the
  // words still have room on a narrow phone. Written close, as a full email
  // of these must stay under the size Gmail cuts one short at (102 KB)
  const link = `<a href="${esc(url)}" target="_blank"`;
  return `<tr><td width="${SMALL_W}" valign="top" style="padding:14px 12px 14px 0; ${RULE}">${link} aria-hidden="true" tabindex="-1" style="text-decoration:none;">${smallCover(book)}</a></td>
<td valign="middle" style="padding:14px 0; ${RULE} ${FONT} color:${INK};">${link} style="display:block; color:${INK}; text-decoration:none;">${words.replace(/\n\s+/g, "")}</a></td>
<td width="82" align="right" valign="middle" style="padding:14px 0 14px 10px; ${RULE}">${link} style="text-decoration:none;">${priceTag(price, used, true)}</a></td></tr>`;
};
// a book at the price they named, leading its email: the big cover, and the
// price on its tag
const pricedRow = (item: Book, url: string, tag: string, under: string) =>
  `                <tr>
                  <td width="124" valign="top" style="padding:0 14px 4px 0;">
                    <a href="${esc(url)}" target="_blank" aria-hidden="true" tabindex="-1" style="text-decoration:none;">${coverBox(item, false, 1.5)}</a>
                  </td>
                  <td valign="middle" style="padding:0 0 4px 0; ${FONT} color:${INK};">
                    <a href="${esc(url)}" target="_blank" style="display:block; color:${INK}; text-decoration:none;">
                      ${bookWords(item, { size: 28, under, toPrices: false })}
                    </a>
                    <div style="padding-top:10px;">${tag}</div>
                  </td>
                </tr>`;
// "and 4 more for your shelf", to where they are (a kind with no page that
// lists them has no link)
const moreLine = (count: number, url: string | null, what: string) => {
  const says = `and ${count} more ${what}`;
  return url ? `\n${plainLink(says, url)}` : `\n${lastLine(says)}`;
};

const bookOf = (item: ReleaseItem) => `${saidName(item)} ${item.book}`;

// A phone's inbox shows about the first 40 letters of a subject: a long name
// is cut at a word, so the volume and its news still show. "(novel)" is kept
const SUBJECT_NAME = 26;
const shortName = (item: { series: string; novel?: boolean }) => {
  const said = saidName(item);
  if ([...said].length <= SUBJECT_NAME) return said;
  const plain = baseName(item.series).replace(/\s*\((?:light )?novel\)$/i, "");
  const short = shortTitle(plain, SUBJECT_NAME).replace(/[\s:,-]+…$/, "…");
  return said === item.series && !saysNovel(said) ? short : `${short} (novel)`;
};
const shortBook = (item: ReleaseItem) => `${shortName(item)} ${item.book}`;
// A price's book, "Blue Box, Vol. 12", in its parts: catalogs also write
// "Frieren Volume 10", "Slime, Vol. 4 (light novel)", "Vagabond, VIZBIG 12"
// and "Monster 3". Null when it says no volume
const partsOf = (title: string): Book | null => {
  const [, series, book, format] =
    title.match(
      /^(.+?),? (Vol(?:ume|\.)? ?\d[\d.-]*)(?: \((light novel|novel|manga|comic)\))?(?::.*)?$/i,
    ) ??
    title.match(/^(.+), ([^,]*\d)$/) ??
    title.match(/^(.+) (\d+)$/) ??
    [];
  return series
    ? { series, book: book!, novel: /novel/i.test(format ?? "") }
    : null;
};
// the same, as the subject says it
const shortBookTitle = (title: string) => {
  const parts = partsOf(title);
  return parts
    ? `${shortName(parts)} ${parts.book}`
    : shortTitle(title, SUBJECT_NAME + 12);
};

// "Vols. 15-16 are out", "Vol. 15 is out"
const isRun = (item: ReleaseItem) => item.book.startsWith("Vols.");
const isAre = (item: ReleaseItem) => (isRun(item) ? "are" : "is");
const andMore = (items: unknown[]) =>
  items.length > 1 ? `, and ${items.length - 1} more` : "";
// a run's day is its last volume's: "Vol. 16 came out Dec 15"
const outSays = (item: ReleaseItem) =>
  isRun(item)
    ? `Vol. ${numberOf(item.book).split("-").at(-1)} came out ${dayText(item.day)}`
    : `Out ${dayText(item.day)}`;

// the subject names the first thing in it, and how many more of its kind
// there are: "Vagabond VIZBIG 13 is out, and 2 more"
// an email with the owner's note and nothing else (weeklyEdits.ts)
const noteAlone = (d: Digest) =>
  Boolean(d.note) &&
  d.out.length + d.soon.length + d.drops.length + (d.targets?.length ?? 0) ===
    0;
const NOTE_SUBJECT = "A note for you from Manga Tracker";
// the owner's words as they typed them: a blank line between paragraphs
const noteHtml = (note: string) => esc(note).replace(/\r?\n/g, "<br>");

export function digestSubject(digest: Digest, country: "us" | "ca" = "us") {
  const money = moneyIn(country);
  if (noteAlone(digest)) return NOTE_SUBJECT;
  const [out] = digest.out;
  if (out) return `${shortBook(out)} ${isAre(out)} out${andMore(digest.out)}`;
  const [soon] = digest.soon;
  if (soon)
    return `${shortBook(soon)} comes out ${dayText(soon.day)}${andMore(digest.soon)}`;
  // the price they named first, as in the email
  const targets = digest.targets ?? [];
  const [target] = targets;
  if (target)
    return `${shortBookTitle(target.title)} is ${money(target.cents)}, at your price${andMore(targets)}`;
  const drop = digest.drops[0]!;
  return `Price drop: ${shortBookTitle(drop.title)}, ${money(drop.cents)}${andMore(digest.drops)}`;
}

// the first words. A book alone is named by its own line just below
function weekSays(digest: Digest) {
  if (noteAlone(digest)) return "here's a note for you.";
  const { out, soon, drops, targets = [] } = digest;
  if (out.length + soon.length === 1)
    return out[0]
      ? `your next ${isRun(out[0]) ? "volumes are" : "volume is"} out.`
      : "your next volume has a release date.";
  if (out.length || soon.length)
    return `here's ${[out.length && "what's out", soon.length && "what's coming up"].filter(Boolean).join(" and ")} for the series you collect.`;
  if (targets.length + drops.length > 1)
    return "here are good prices on volumes you might want.";
  return targets.length
    ? "a volume you want is at your price."
    : "a volume you might want is cheaper than usual.";
}

// what the weekly email's head says, and who's in its picture
function weekHead(digest: Digest): [Week, string, string] {
  if (noteAlone(digest)) return ["weekly-soon", "A note", "for you"];
  if (digest.out.length) return ["weekly-out", "New for", "your shelf"];
  if (digest.soon.length) return ["weekly-soon", "Next for", "your shelf"];
  return digest.drops.length + (digest.targets?.length ?? 0) === 1
    ? ["weekly-prices", "A good price", "for you"]
    : ["weekly-prices", "Good prices", "for you"];
}

// the email's last line, when it says nothing that sells
const SHELF_TIP =
  "Got one already? Mark it on your shelf, so we know which one is next.";
// and when it has prices (none at a price they've named: they know)
// said once to each reader, in their first weekly email with prices in it
const PRICES_NOTE =
  "Good to know: your weekly email can show good prices on volumes you might want, too. Not for you? You can unsubscribe below.";
const APP_TIP =
  "Waiting for a better price? Name your price in the app. With alerts on, we'll tell you when a store we check gets there.";
// the stores' links only for someone who doesn't have the app already
// (digest/hasApp.ts): one who does is told where, not asked to download it
const APP_TIP_HAS =
  "Waiting for a better price? Name your price in the Manga Tracker app on your phone. With alerts on, we'll tell you when a store we check gets there.";
const appTip = (hasApp: boolean) =>
  hasApp
    ? lastLine(APP_TIP_HAS)
    : [
        lastLine(APP_TIP),
        plainLink("iPhone app", APP_STORE),
        plainLink("Android app", GOOGLE_PLAY),
      ].join("\n");

// the foot of an email they can stop: why it came, and how to
const footerOf = (why: string, unsubscribeUrl: string) =>
  `              ${why}<br>
              <a href="${esc(unsubscribeUrl)}" target="_blank" style="display:inline-block; padding:13px 16px 13px 0; color:${FAINT}; text-decoration:underline;">Unsubscribe</a>${addressLine()}`;
const WEEKLY_WHY =
  "You get this because the weekly email is on for your Manga Tracker account. It only comes when there's news.";

// The weekly email for one reader: the first news big, the one button, then
// the rest. `code` is the code in their links; `country` is where their
// prices are from
export function digestMail(
  reader: {
    username: string;
    code: string;
    country?: "us" | "ca";
    // has the phone app already (digest/hasApp.ts)
    hasApp?: boolean;
    // shelf-only mode: their shelf's news alone, as with no postal address
    shelfOnly?: boolean;
  },
  digest: Digest,
): Mail {
  const country = reader.country ?? "us";
  const money = moneyIn(country);
  const home = site();
  // Without a postal address in Settings the email is the reader's shelf
  // news alone, nothing that sells: a book's line goes to its series' page.
  // With one (mailingAddress), it goes to the book's prices and says "See
  // prices", the email carries prices, and the app is pointed to
  const withPrices = Boolean(mailingAddress()) && !reader.shelfOnly;
  const pricesOf = (isbn13: string) =>
    from(`${home}/prices/${encodeURIComponent(isbn13)}`);
  const hasPrices = (item: ReleaseItem) => withPrices && Boolean(item.isbn13);
  const urlOf = (item: ReleaseItem) =>
    hasPrices(item)
      ? pricesOf(item.isbn13!)
      : from(`${home}/details/${item.mangaId}`);
  const unsubscribeUrl = `${home}/email/unsubscribe/${reader.code}`;
  const shown = <T>(items: T[], most = MOST_PER_KIND) => items.slice(0, most);
  const extra = (items: unknown[], most = MOST_PER_KIND) =>
    Math.max(0, items.length - most);

  // where the rest of each kind are
  const newUrl = from(`${home}/shelf?tab=new`);
  const calendarUrl = from(`${home}/calendar`);
  const toBuyUrl = from(`${home}/to-buy`);

  const { out, soon, drops } = digest;
  const targets = digest.targets ?? [];
  const prices = targets.length + drops.length;
  const alone = out.length + soon.length === 1;

  // "See prices" isn't said beside a button that says it
  const outRows = shown(out).map((item, i) =>
    releaseRow(item, urlOf(item), outSays(item), {
      first: i === 0,
      toPrices: hasPrices(item) && !alone,
    }),
  );
  const soonFirst = !out.length;
  const soonRows = shown(soon).map((item, i) =>
    soonRow(item, urlOf(item), {
      first: soonFirst && i === 0,
      toPrices: hasPrices(item) && !alone,
    }),
  );
  // the price they named is all the news: its book leads, with its cover
  const [named] = out.length + soon.length ? [] : targets;
  const book = named && partsOf(named.title);
  const leadPrice =
    named && book
      ? pricedRow(
          {
            ...book,
            coverUrl: named.coverUrl,
            seriesCoverUrl: named.seriesCoverUrl,
          },
          pricesOf(named.isbn13),
          priceTag(money(named.cents), Boolean(named.used)),
          `${named.store}\nYour price: ${money(named.targetCents)}`,
        )
      : "";
  const targetRows = shown(targets, MOST_PRICES)
    .slice(leadPrice ? 1 : 0)
    .map((item) =>
      coveredPriceRow(
        item,
        pricesOf(item.isbn13),
        money(item.cents),
        Boolean(item.used),
        // (kept on one line: a narrow phone breaks it before the price)
        [item.store, `Your price:\u00a0${money(item.targetCents)}`],
      ),
    );
  const dropRows = shown(drops, MOST_PRICES).map((item) =>
    coveredPriceRow(item, pricesOf(item.isbn13), money(item.cents), false, [
      item.store,
      `Usually\u00a0${money(item.usualCents)}`,
    ]),
  );
  // (no link: a drop can be a shelf's next volume, on no list of theirs)
  const moreDrops =
    extra(drops, MOST_PRICES) === 1 ? "price drop" : "price drops";
  const more = (
    items: unknown[],
    url: string | null,
    what: string,
    most = MOST_PER_KIND,
  ) => (extra(items, most) ? moreLine(extra(items, most), url, what) : "");
  const moreOut = more(out, newUrl, "for your shelf");
  const moreSoon = more(soon, calendarUrl, "coming");

  // the one button, under the first news
  const only = alone ? (out[0] ?? soon[0]!) : null;
  const [label, url] =
    only && hasPrices(only)
      ? ["See prices", pricesOf(only.isbn13!)]
      : out.length
        ? ["See what's new", newUrl]
        : soon.length
          ? ["See release dates", calendarUrl]
          : prices === 1
            ? ["See prices", pricesOf((targets[0] ?? drops[0]!).isbn13)]
            : targets.length
              ? ["Open my To buy list", toBuyUrl]
              : ["Open my shelf", from(`${home}/shelf`)];
  const press = wideButton(label!, url!);
  const lead = out.length ? outRows : soonRows;
  const atYours = section(
    leadPrice ? "Also at your price" : "At your price",
    targetRows,
    more(targets, toBuyUrl, "at your price", MOST_PRICES),
  );
  const cheaper = section(
    "Cheaper than usual",
    dropRows,
    more(drops, null, moreDrops, MOST_PRICES),
  );
  const card = [
    hello(greet(reader.username, weekSays(digest))),
    // the owner's own words for them, before the rest (weeklyEdits.ts)
    digest.note ? `${aside(noteHtml(digest.note))}${gap(16)}` : "",
    ...(lead.length
      ? [
          table(lead.slice(0, 1)),
          gap(18),
          press,
          section(
            out.length ? "Also out" : "Also coming up",
            lead.slice(1),
            out.length ? moreOut : moreSoon,
          ),
          out.length ? section("Coming up", soonRows, moreSoon) : "",
          atYours,
          cheaper,
        ]
      : targets.length
        ? leadPrice
          ? [table([leadPrice]), gap(18), press, atYours, cheaper]
          : [atYours, gap(14), press, cheaper]
        : [cheaper, gap(14), press]),
    withPrices
      ? digest.tellPrices
        ? lastLine(PRICES_NOTE)
        : targets.length
          ? ""
          : appTip(Boolean(reader.hasApp))
      : out.length
        ? lastLine(SHELF_TIP)
        : "",
  ]
    .filter(Boolean)
    .join("\n");
  const pricesNote = prices
    ? "Prices were checked in the last few days and can change."
    : "";
  const footer = footerOf(
    `${pricesNote ? `${pricesNote}<br>` : ""}${WEEKLY_WHY}`,
    unsubscribeUrl,
  );

  const lines = [
    greet(reader.username, weekSays(digest)),
    ...(digest.note ? ["", digest.note] : []),
    ...textSection(
      "OUT NOW",
      out.map((i) => `${bookOf(i)}. ${outSays(i)}\n  ${urlOf(i)}`),
      `for your shelf: ${newUrl}`,
    ),
    ...textSection(
      "COMING UP",
      soon.map((i) => `${bookOf(i)}, ${dayText(i.day)}\n  ${urlOf(i)}`),
      `coming: ${calendarUrl}`,
    ),
    ...textSection(
      "AT YOUR PRICE",
      targets.map(
        (i) =>
          `${i.title}: ${money(i.cents)}${i.used ? " used" : ""} at ${i.store}. Your price: ${money(i.targetCents)}\n  ${pricesOf(i.isbn13)}`,
      ),
      `at your price: ${toBuyUrl}`,
      MOST_PRICES,
    ),
    ...textSection(
      "CHEAPER THAN USUAL",
      drops.map(
        (i) =>
          `${i.title}: ${money(i.cents)} at ${i.store}. Usually ${money(i.usualCents)}\n  ${pricesOf(i.isbn13)}`,
      ),
      moreDrops,
      MOST_PRICES,
    ),
    "",
    `${label}: ${url}`,
    ...(withPrices
      ? digest.tellPrices
        ? [PRICES_NOTE]
        : targets.length
          ? []
          : reader.hasApp
            ? [APP_TIP_HAS]
            : [
                APP_TIP,
                `iPhone app: ${APP_STORE}`,
                `Android app: ${GOOGLE_PLAY}`,
              ]
      : out.length
        ? [SHELF_TIP]
        : []),
    "",
    ...(pricesNote ? [pricesNote] : []),
    WEEKLY_WHY,
    `Unsubscribe: ${unsubscribeUrl}`,
    ...addressText(),
  ];

  const subject = digestSubject(digest, country);
  return {
    subject,
    html: page(
      subject,
      previewOf(digest, money),
      card,
      footer,
      weekPanel(...weekHead(digest)),
    ),
    text: lines.join("\n"),
    headers: unsubscribeHeaders(reader.code),
  };
}

// the words an inbox shows beside the subject: the next things in it, or a
// little more about the only one
function previewOf(digest: Digest, money: (cents: number) => string) {
  if (noteAlone(digest))
    return shortTitle(digest.note!.replace(/\s+/g, " "), 90);
  const { out, soon, drops, targets = [] } = digest;
  const names = [
    ...out.map((i) => `${shortBook(i)} ${isAre(i)} out`),
    ...soon.map((i) => `${shortBook(i)} on ${dayText(i.day)}`),
    ...targets.map(
      (i) => `${shortBookTitle(i.title)} at ${money(i.cents)}, your price`,
    ),
    ...drops.map((i) => `${shortBookTitle(i.title)} at ${money(i.cents)}`),
  ];
  if (names.length > 1) return names.slice(1, 4).join(" · ");
  if (out[0])
    return isRun(out[0])
      ? `${outSays(out[0])}.`
      : `It came out ${dayText(out[0].day)}.`;
  if (soon[0]) return "It's the next one for your shelf.";
  return targets[0]
    ? `${targets[0].used ? "Used at" : "At"} ${targets[0].store}. Your price: ${money(targets[0].targetCents)}.`
    : `At ${drops[0]!.store}. Usually ${money(drops[0]!.usualCents)}.`;
}

const textSection = (
  title: string,
  rows: string[],
  more: string,
  most = MOST_PER_KIND,
) =>
  rows.length
    ? [
        "",
        title,
        ...rows.slice(0, most),
        ...(rows.length > most
          ? [`and ${rows.length - most} more ${more}`]
          : []),
      ]
    : [];

// Gmail's and Yahoo's one-click unsubscribe: a POST to our own server.
// Only when the server knows its public address (API_URL)
function unsubscribeHeaders(code: string): Record<string, string> | undefined {
  const api = config.API_URL?.replace(/\/+$/, "");
  if (!api) return undefined;
  return {
    "List-Unsubscribe": `<${api}/api/email/unsubscribe/${code}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

const SENT_BY = "Sent by Manga Tracker, mangatracker.xyz.";
const NOT_YOU = "Not you?";

// The confirm link of an address: sent when one is added or changed, when the
// weekly email is switched on before it's confirmed, and when asked for
// again. It only counts (signing in with it, reset links, the weekly email)
// once confirmed. That's all this email is about: nothing in it sells the
// weekly one. When that's waiting for it (`weekly`), the page its button
// opens asks about it (client EmailLink.tsx); Settings says what else comes.
// It greets by the whole name, even one we made up: it says which account
// this is
export function confirmMail(reader: {
  username: string;
  code: string;
  weekly?: boolean;
}): Mail {
  const url = `${site()}/email/confirm/${reader.code}${reader.weekly === false ? "" : "?weekly"}`;
  const subject = "Confirm your email for Manga Tracker";
  const added = `Hi ${reader.username}, this email address was added to your Manga Tracker account.`;
  const then =
    "Then you can sign in with it, and reset your password if you forget it.";
  const notYou =
    "Someone may have typed your address by mistake. Ignore this email and it won't be confirmed.";
  return {
    subject,
    html: page(
      subject,
      "Press the button to confirm this address is yours.",
      [
        words(added, `Press the button to confirm it's yours. ${then}`),
        wideButton("Confirm my email", url),
        aside(`${strong(NOT_YOU)} ${notYou}`),
        linkInFull(url),
      ].join("\n"),
      `              ${SENT_BY}`,
      weekPanel("weekly-soon", "Confirm", "your email"),
    ),
    text: [
      added,
      "",
      `Open this link to confirm it's yours. ${then}`,
      url,
      "",
      `${NOT_YOU} ${notYou}`,
      "",
      SENT_BY,
    ].join("\n"),
  };
}

// ---- the emails beside the weekly one (lifeRules.ts) ----

// the foot each of them ends with: why it came, how to stop it
const LIFE_WHY =
  "You get this because the weekly email is on for your Manga Tracker account. Unsubscribing stops the weekly email and ones like this.";
const lifeFooter = (unsubscribeUrl: string) =>
  footerOf(LIFE_WHY, unsubscribeUrl);
const lifeFooterText = (unsubscribeUrl: string) => [
  "",
  LIFE_WHY,
  `Unsubscribe: ${unsubscribeUrl}`,
  ...addressText(),
];

type LifeReaderMail = {
  username: string;
  code: string;
  // has the phone app already (digest/hasApp.ts)
  hasApp?: boolean;
  // shelf-only mode: nothing about prices, as with no postal address
  shelfOnly?: boolean;
};

// the app in each store (client lib/installWay.ts)
const APP_STORE =
  "https://apps.apple.com/us/app/manga-tracker-for-collectors/id6838203887";
const GOOGLE_PLAY =
  "https://play.google.com/store/apps/details?id=xyz.mangatracker.app";

// the name to greet them by: none when it's one we made up (reader482913)
// or too long for a subject line
export const greetName = (username: string) =>
  /^reader\d{6}$/.test(username) || username.length > 15 ? null : username;

// "Hi stephanie, welcome to Manga Tracker", or without a name to say
const greet = (username: string, rest: string) => {
  const name = greetName(username);
  return name
    ? `Hi ${name}, ${rest}`
    : `${rest[0]!.toUpperCase()}${rest.slice(1)}`;
};

// The welcome: the one thing to do next, by what's on their shelf
// (lifeRules.ts welcomeShelf). A shelf with volumes marked gets the one about
// their own books (welcomeMine); its price nudge only goes with a postal
// address in Settings, as everything that sells
export function welcomeMail(
  reader: LifeReaderMail,
  shelf: WelcomeShelf = { kind: "empty" },
  // their own series and To buy (welcomePicks.ts): a shelf that's ready
  // gets a welcome about them
  picks?: WelcomePicks,
): Mail {
  if (shelf.kind === "ready" && picks && picks.names.length)
    return welcomeMine(reader, picks);
  const home = site();
  const to = (path: string) => from(`${home}${path}`, "email-welcome");
  const unsubscribeUrl = `${home}/email/unsubscribe/${reader.code}`;
  const importUrl = to("/import");
  const addUrl = to("/add");
  const steps: [string, string, string] = [
    "Add a series by name.",
    "Tap the volumes you own.",
    "When the next one is out, we'll tell you in your weekly email.",
  ];
  const sample = "Blue Box Vol. 15 is out";
  // `hello` and `then`: the two paragraphs. `after`: what's under the button
  const said: {
    art: Strip;
    subject: string;
    preview: string;
    heading: [string, string];
    hello: string;
    then: string;
    button: string;
    url: string;
    after: string[];
    afterText: string[];
  } = {
    empty: {
      art: "welcome-first" as const,
      subject: "Welcome! What are you reading?",
      preview: "One series is enough to begin.",
      heading: ["Let's start", "your shelf"] as [string, string],
      hello: "welcome to Manga Tracker, the place to keep track of your manga.",
      then: "Start with one series you're reading now.",
      button: "Add my first series",
      url: addUrl,
      after: [
        linkLine(
          "Or ",
          "import your list",
          " from MyAnimeList, AniList or Goodreads.",
          importUrl,
        ),
        howItWorks(steps),
        note("note-fifteen", "welcome-first", example(sample)),
      ],
      afterText: [
        `Or import your list from MyAnimeList, AniList or Goodreads: ${importUrl}`,
        "",
        "HOW IT WORKS",
        ...steps.map((s, i) => `${i + 1}. ${s}`),
        "",
        `For example: "${sample}"`,
      ],
    },
    "no-volumes": {
      art: "welcome-marks" as const,
      subject: "Welcome! Which volume is next?",
      preview: "Tap the ones you own, and we'll watch for the next.",
      heading: ["Let's find your", "next volume"] as [string, string],
      hello: `welcome to Manga Tracker! ${shelf.onlyId ? "Your first series is" : "Your series are"} on your shelf.`,
      then: `${shelf.onlyId ? "Now" : "Open one and"} tap the volumes you own. When the next one is out, we'll tell you in your weekly email.`,
      button: "Mark my volumes",
      url: to(shelf.onlyId ? `/details/${shelf.onlyId}` : "/shelf"),
      after: shelf.onlyId
        ? []
        : [
            note(
              "note-reading",
              "welcome-marks",
              `${strong("Start with the one you're reading now.")} The others can wait.`,
            ),
          ],
      afterText: shelf.onlyId
        ? []
        : ["Start with the one you're reading now. The others can wait."],
    },
    ready: {
      art: "welcome-ready" as const,
      subject: "Welcome! Here's what happens next",
      preview: "What we'll send you, and when.",
      heading: ["Now go read", "something good"] as [string, string],
      hello: "welcome to Manga Tracker!",
      then: "When your next volume is out, or has a release date coming up, we'll tell you in your weekly email.",
      button: "See what's new",
      // the shelf's New tab: not the shelf they've just filled
      url: to("/shelf?tab=new"),
      after: [
        note(
          "note-mail",
          "welcome-ready",
          `The weekly email comes on ${strong("Saturday or Sunday")}, only when there's news.`,
        ),
        lastLine(
          "Got a new volume? Mark it on your shelf, so we know which one is next.",
        ),
        plainLink("Add another series", addUrl),
      ],
      afterText: [
        "The weekly email comes on Saturday or Sunday, only when there's news.",
        "Got a new volume? Mark it on your shelf, so we know which one is next.",
        `Add another series: ${addUrl}`,
      ],
    },
  }[shelf.kind];
  const hello = greet(reader.username, said.hello);
  return {
    subject: said.subject,
    html: page(
      said.subject,
      said.preview,
      [
        headline(...said.heading),
        words(hello, esc(said.then)),
        wideButton(said.button, said.url),
        ...said.after,
      ].join("\n"),
      lifeFooter(unsubscribeUrl),
      strip(said.art),
    ),
    text: [
      said.heading.join(" "),
      "",
      `${hello} ${said.then}`,
      "",
      `${said.button}: ${said.url}`,
      ...said.afterText,
      ...lifeFooterText(unsubscribeUrl),
    ].join("\n"),
    headers: unsubscribeHeaders(reader.code),
  };
}

// The welcome for a shelf with volumes marked (welcomePicks.ts): it
// welcomes them by name over their own shelf, their latest covers standing
// on an ink shelf with the rest as a "+3" spine, and says what's good about
// it with what's true: their series by name, and a reader-loved one at 8/10
// or more. Then what the weekly email does for them, and one button. For a
// reader with the app, and only with a postal address in Settings (naming a
// price sells), it's the price on the first book of their To buy list,
// opened at once; for everyone else, what's new for their shelf (the day-3
// email asks for a price, and points to the app)

// A series by the name a reader knows it by: spaces tidied, no subtitle
// ("Monster Guild", not "...: the Dark Lord's Comeback!"), a light novel's
// "Light Novel" left off. `full`: the whole name, for two that would
// otherwise read the same
const seriesSaid = (name: string, full = false) => {
  const tidy = name
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[\s:;,.-]+/, "");
  if (full) {
    const plain = baseName(tidy);
    return shortTitle(plain === tidy ? tidy : `${plain} (light novel)`, 40);
  }
  const head = baseName(tidy).split(":")[0]!.trim();
  return shortTitle(head.length >= 3 ? head : tidy, 28);
};
// each of these as said, a fuller name for two that would read the same
// (a manga and its light novel, a series and its spin-off)
const namesSaid = (names: string[]) => {
  const short = names.map((n) => seriesSaid(n));
  return names.map((n, i) =>
    short.indexOf(short[i]!) === short.lastIndexOf(short[i]!)
      ? short[i]!
      : seriesSaid(n, true),
  );
};
// "Kingdom Vol. 3": the series cut to fit, never its volume
const BOOK_SAID = 40;
const bookSaid = (title: string) => {
  const parts = title.match(/^(.+?),?\s+Vol(?:ume|\.)?\s*(\d+)\b/i);
  if (!parts) return shortTitle(title, BOOK_SAID).replace(/[\s:,;-]+…$/, "…");
  const vol = ` Vol. ${parts[2]}`;
  return `${seriesSaid(parts[1]!).replace(/…$/, "")}${vol}`.length <= BOOK_SAID
    ? `${seriesSaid(parts[1]!)}${vol}`
    : `${shortTitle(seriesSaid(parts[1]!).replace(/…$/, ""), BOOK_SAID - vol.length).replace(/[\s:,;-]+…$/, "…")}${vol}`;
};
// "and 3 more", "and one more", "and 1,204 more"
const moreSaid = (more: number) =>
  more === 1 ? "one more" : `${more.toLocaleString("en-US")} more`;

// Their shelf in a row: each series' cover (or its drawn one) standing on a
// thick ink shelf, left on the text's line, the rest as a dashed spine as
// the strip's next book is drawn. Fits a 320px phone (about 240px of room):
// bigger with fewer books. With pictures off, each frame shows its series'
// name on its own colour
const shelfRow = (
  covers: WelcomePicks["covers"],
  said: string[],
  more: number,
  url: string,
) => {
  const [w, h, apart] =
    more > 0 ? [56, 84, 6] : covers.length <= 2 ? [96, 144, 8] : [70, 105, 8];
  const link = `<a href="${esc(url)}" target="_blank" style="text-decoration:none;">`;
  const cells = covers.map((c, i) => {
    const name = said[i] ?? seriesSaid(c.name);
    // its colour from the series, as on the site; its lettering the name
    // as said here
    const drawn = { ...drawnCover(name), tint: drawnCover(c.name).tint };
    const frame = `width:${w}px; height:${h}px; max-width:${w}px; border:2px solid ${INK}; background-color:${drawn.tint};`;
    const picture = emailCover(c.url);
    const inside = picture
      ? `<img src="${esc(picture)}" width="${w}" height="${h}" alt="${esc(name)}" style="display:block; ${frame} ${DISPLAY} font-size:11px; line-height:1.1; text-align:center; color:${INK};">`
      : `<table ${TABLE} width="${w}" style="width:${w}px; table-layout:fixed;"><tr><td width="${w}" height="${h}" align="center" valign="middle" bgcolor="${drawn.tint}" style="${frame} overflow:hidden; word-break:break-word; overflow-wrap:anywhere; ${DISPLAY} font-size:${Math.max(8, Math.round((drawn.size * w) / COVER_W))}px; line-height:1.05; color:${INK}; padding:0 3px;">${esc(drawn.title)}</td></tr></table>`;
    return `<td valign="bottom" style="padding-right:${apart}px;">${link}${inside}</a></td>`;
  });
  const spine = more
    ? `<td valign="bottom">${link}<table ${TABLE} width="28" style="width:28px; table-layout:fixed;"><tr><td width="28" height="${h - 12}" align="center" valign="middle" bgcolor="${CARD}" style="width:28px; height:${h - 12}px; border:2px dashed ${INK}; ${DISPLAY} font-size:12px; line-height:1; color:${INK};">+${more > 99 ? "99" : more}</td></tr></table></a></td>`
    : "";
  return `<table ${TABLE}><tr>${cells.join("")}${spine}</tr></table><table ${TABLE} width="100%" style="width:100%;"><tr><td height="5" bgcolor="${INK}" style="height:5px; background-color:${INK}; font-size:0; line-height:0;">&nbsp;</td></tr></table>${gap(18)}`;
};

function welcomeMine(reader: LifeReaderMail, picks: WelcomePicks): Mail {
  const home = site();
  const to = (path: string) => from(`${home}${path}`, "email-welcome");
  const unsubscribeUrl = `${home}/email/unsubscribe/${reader.code}`;
  const addUrl = to("/add");
  const newUrl = to("/shelf?tab=new");
  const name = greetName(reader.username);
  const said = namesSaid(picks.names);
  const one = picks.series === 1;
  // "Monster Guild, Kingdom, Akane-banashi and 3 more"
  const more = picks.series - picks.names.length;
  const list =
    more > 0
      ? `${said.join(", ")} and ${moreSaid(more)}`
      : said.length > 1
        ? `${said.slice(0, -1).join(", ")} and ${said.at(-1)}`
        : said[0]!;
  // what's good about their shelf, from what's true: their picks by name,
  // and a reader-loved one
  const praise = one
    ? `Good pick. ${said[0]} is a great place to start.`
    : `${list} on one shelf. You know your manga.`;
  const lovedName = picks.loved
    ? (said[picks.names.indexOf(picks.loved.name)] ??
      seriesSaid(picks.loved.name))
    : null;
  const loved = picks.loved
    ? one
      ? `Readers give it ${(picks.loved.score / 10).toFixed(1).replace(/\.0$/, "")} out of 10.`
      : `And ${lovedName}? Readers give it ${(picks.loved.score / 10).toFixed(1).replace(/\.0$/, "")} out of 10. Good company to be in.`
    : null;
  const kenji = one ? "Good pick" : "Sick picks";
  const subject = name ? `Welcome! ${kenji}, ${name}` : `Welcome! ${kenji}`;
  const preview = one ? `${said[0]}, on your shelf.` : `${list}, on one shelf.`;
  // the headline welcomes them by name ("Welcome aboard" with a made-up
  // one)
  const [hi, who] = name ? ["Welcome,", name] : ["Welcome", "aboard"];
  // the one thing to do
  const priced = Boolean(mailingAddress()) && !reader.shelfOnly;
  const toBuy = picks.toBuy;
  const money = moneyIn(picks.country);
  const [lead, label, url] =
    toBuy && priced && reader.hasApp && toBuy.alertCents === null
      ? [
          `${bookSaid(toBuy.title)} is on your To buy list. Name your price in the app. With alerts on, we'll tell you when a store we check gets there.`,
          "Name your price",
          to(`/to-buy?alert=${encodeURIComponent(toBuy.isbn13)}`),
        ]
      : toBuy && priced && toBuy.alertCents !== null
        ? [
            `We're watching ${bookSaid(toBuy.title)} for ${money(toBuy.alertCents)} or less. Meanwhile, here's what's new for your shelf.`,
            "See what's new",
            newUrl,
          ]
        : [
            "Everything out and coming for your shelf is in one place:",
            "See what's new",
            newUrl,
          ];
  const weekly =
    "When your next volume is out, we'll tell you in your weekly email, on Saturday or Sunday.";
  const html = page(
    subject,
    preview,
    [
      headline(hi, who),
      picks.covers.length
        ? shelfRow(picks.covers, said, Math.max(0, more), to("/shelf"))
        : "",
      softWords(esc([praise, loved].filter(Boolean).join(" "))),
      softWords(esc(lead)),
      wideButton(label, url),
      note(
        "note-mail",
        "welcome-picks",
        `${esc("When your next volume is out, we'll tell you in your weekly email, on")} ${strong("Saturday or Sunday")}.`,
      ),
      lastLine(
        "Got a new volume? Mark it on your shelf, so we know which one is next.",
      ),
      plainLink("Add another series", addUrl),
      lastLine("Kenji's on watch."),
    ].join("\n"),
    lifeFooter(unsubscribeUrl),
    strip("welcome-picks"),
  );
  return {
    subject,
    html,
    text: [
      `${hi} ${who}`,
      "",
      [praise, loved].filter(Boolean).join(" "),
      "",
      lead,
      `${label}: ${url}`,
      "",
      weekly,
      "Got a new volume? Mark it on your shelf, so we know which one is next.",
      `Add another series: ${addUrl}`,
      "",
      "Kenji's on watch.",
      ...lifeFooterText(unsubscribeUrl),
    ].join("\n"),
    headers: unsubscribeHeaders(reader.code),
  };
}

// Three days on, the shelf still empty: bring a list over (the welcome asked
// for one series), or add one
function listMail(reader: LifeReaderMail): Mail {
  const home = site();
  const unsubscribeUrl = `${home}/email/unsubscribe/${reader.code}`;
  const addUrl = from(`${home}/add`, "email-start");
  const importUrl = from(`${home}/import`, "email-start");
  const subject = "Already keep a manga list?";
  const hello = greet(
    reader.username,
    "it's Manga Tracker. We help you keep track of the manga you own.",
  );
  return {
    subject,
    html: page(
      subject,
      "Import it, or start with one series.",
      [
        headline("No need to start", "from zero"),
        words(
          hello,
          `Is your list on ${strong("MyAnimeList")}, ${strong("AniList")} or ${strong("Goodreads")}? You can import it here.`,
        ),
        wideButton("Import my list", importUrl),
        note(
          "note-one",
          "reminder-list",
          linkLine(
            "No list? ",
            "Add one series",
            " and tap the volumes you own.",
            addUrl,
          ),
        ),
      ].join("\n"),
      lifeFooter(unsubscribeUrl),
      strip("reminder-list"),
    ),
    text: [
      "No need to start from zero",
      "",
      `${hello} Is your list on MyAnimeList, AniList or Goodreads? You can import it here.`,
      "",
      `Import my list: ${importUrl}`,
      `No list? Add one series and tap the volumes you own: ${addUrl}`,
      ...lifeFooterText(unsubscribeUrl),
    ].join("\n"),
    headers: unsubscribeHeaders(reader.code),
  };
}

// Three days on: the one step still missing. An empty shelf: the above; a
// shelf but no prices watched: watch one
export function startMail(
  reader: LifeReaderMail,
  missing: "shelf" | "prices",
  // their next volume to buy, when there's one out: the button goes to it
  next: { name: string; isbn13: string } | null = null,
): Mail {
  // the price nudge points to the app: it sells, so never without a postal
  // address in Settings, whoever asks for it (lifeEmails.ts doesn't)
  if (missing === "shelf" || !mailingAddress() || reader.shelfOnly)
    return listMail(reader);
  const unsubscribeUrl = `${site()}/email/unsubscribe/${reader.code}`;
  const name = next?.name;
  // (a long name is cut for the subject, its volume kept)
  const [, series, volume] = name?.match(/^(.+) (Vol\. \d+)$/) ?? [];
  const subject = name
    ? `Name your price on ${series ? `${shortName({ series })} ${volume}` : name}`
    : "Name your price, we'll watch it";
  // (not through greet: a series' name keeps the letters they typed)
  const who = greetName(reader.username);
  const isNext = name
    ? `${who ? `Hi ${who}, ` : ""}${name} is next for your shelf.`
    : "";
  const inApp = reader.hasApp
    ? "waiting for a better price? You can name yours in the Manga Tracker app on your phone."
    : "waiting for a better price? You can name yours in the app.";
  // for someone with the app: the volume's prices (where its To buy button
  // is), or their To buy list
  const [button, buttonUrl] = next
    ? [
        "See its prices",
        from(
          `${site()}/prices/${encodeURIComponent(next.isbn13)}`,
          "email-start",
        ),
      ]
    : ["Open my To buy list", from(`${site()}/to-buy`, "email-start")];
  const hi = name
    ? `${inApp[0]!.toUpperCase()}${inApp.slice(1)}`
    : greet(reader.username, inApp);
  const steps: [string, string, string] = [
    `Put ${name ? "it" : "a volume"} on your To buy list.`,
    "Name your price.",
    "With alerts on, we'll tell you when a store we check gets there.",
  ];
  return {
    subject,
    html: page(
      subject,
      "We'll tell you when a store we check gets there.",
      [
        headline("Name", "your price"),
        name ? words(isNext, esc(hi)) : hello(hi),
        // the app's stores, unless they have it: then where to start
        reader.hasApp
          ? wideButton(button, buttonUrl)
          : twoButtons([
              ["iPhone app", APP_STORE],
              ["Android app", GOOGLE_PLAY],
            ]),
        howItWorks(steps),
      ].join("\n"),
      lifeFooter(unsubscribeUrl),
      strip("price-name"),
    ),
    text: [
      ...(name ? [isNext] : []),
      hi,
      "",
      ...steps.map((s, i) => `${i + 1}. ${s}`),
      "",
      ...(reader.hasApp
        ? [`${button}: ${buttonUrl}`]
        : [`iPhone app: ${APP_STORE}`, `Android app: ${GOOGLE_PLAY}`]),
      ...lifeFooterText(unsubscribeUrl),
    ].join("\n"),
    headers: unsubscribeHeaders(reader.code),
  };
}

// Away a month: the volumes out for their shelf past where they are. The
// next one to read leads, never how many are waiting: the shortest wait
// first, and each line by its next volume
export function backMail(reader: LifeReaderMail, backlog: BacklogLine[]): Mail {
  const home = site();
  const via = "email-back";
  const unsubscribeUrl = `${home}/email/unsubscribe/${reader.code}`;
  const lines = [...backlog].sort((a, b) => a.to - a.from - (b.to - b.from));
  const first = lines[0]!;
  const areOut = (l: BacklogLine) =>
    `${volumesText(l)} ${l.from === l.to ? "is" : "are"} out`;
  // (the list stops at so many series: at the most, no number is claimed)
  const others =
    lines.length === 1
      ? ""
      : lines.length < BACK_MOST_LINES
        ? `, and ${lines.length - 1} more series`
        : ", and more";
  const subject = `${shortName(first)} ${areOut(first)}${others}`;
  const many = lines.length > 1 || first.from !== first.to;
  const says = `there's more to read in ${lines.length > 1 ? "the series" : "a series"} you collect.`;
  const shelfUrl = from(`${home}/shelf`, via);
  // (shelf-only mode: to its series, as with no postal address)
  // each to its series; to the prices of the first one they lack only with
  // a postal address (as the weekly email: nothing that sells without one)
  const withPrices = Boolean(mailingAddress()) && !reader.shelfOnly;
  const urlOf = (l: BacklogLine) =>
    from(
      withPrices && l.isbn13
        ? `${home}/prices/${encodeURIComponent(l.isbn13)}`
        : `${home}/details/${l.mangaId}`,
      via,
    );
  const where = (l: BacklogLine) =>
    `You're up to Vol. ${upToOf(l)}.${l.from === l.to ? "" : `\n${areOut(l)}.`}`;
  const rows = lines.map((l, i) =>
    releaseRow({ ...l, book: `Vol. ${l.from}` }, urlOf(l), where(l), {
      first: i === 0,
      toPrices: withPrices && Boolean(l.isbn13),
    }),
  );
  const hi = greet(reader.username, says);
  return {
    subject,
    html: page(
      subject,
      lines.length === 1
        ? `${many ? "They're" : "It's"} next for your shelf.`
        : `Also out: ${lines
            .slice(1, 4)
            .map((l) => `${shortName(l)} ${volumesText(l)}`)
            .join(" · ")}`,
      [
        headline(
          many ? "Your next volumes" : "Your next volume",
          many ? "are out" : "is out",
        ),
        hello(hi),
        table(rows.slice(0, 1)),
        gap(18),
        wideButton("Open my shelf", shelfUrl),
        section("Also out", rows.slice(1)),
        lastLine(SHELF_TIP),
      ].join("\n"),
      lifeFooter(unsubscribeUrl),
      strip("back-reading"),
    ),
    text: [
      hi,
      "",
      "OUT NOW",
      ...lines.map(
        (l) =>
          `${saidName(l)} Vol. ${l.from}. ${where(l).replace("\n", " ")}\n  ${urlOf(l)}`,
      ),
      "",
      `Open my shelf: ${shelfUrl}`,
      SHELF_TIP,
      ...lifeFooterText(unsubscribeUrl),
    ].join("\n"),
    headers: unsubscribeHeaders(reader.code),
  };
}

// ---- the owner's own emails (owner/emailRouter.ts) ----

// replies reach the site's own inbox, never the owner's own address
export const REPLY_TO = "support@mangatracker.xyz";

// An email the owner wrote, as they wrote it: plain words, in their voice,
// with the site's name above and the usual foot below (why it came, how to
// stop it, the postal address). `body` is already filled in for this reader
// (ownerMailFills.ts). `button`: one link on this site, if they gave one
export function ownerMail(
  reader: LifeReaderMail,
  mail: {
    subject: string;
    body: string;
    button?: { label: string; path: string };
    // `body` is the owner's own HTML, styled as they made it
    html?: boolean;
  },
): Mail {
  const home = site();
  const unsubscribeUrl = `${home}/email/unsubscribe/${reader.code}`;
  if (mail.html) return ownerHtmlMail(reader, mail, unsubscribeUrl);
  const url = mail.button
    ? from(`${home}${mail.button.path}`, "email-owner")
    : null;
  const paragraphs = mail.body
    .trim()
    .split(/\r?\n\s*\r?\n/)
    .map((p) => paragraphOf(p));
  return {
    subject: mail.subject,
    html: page(
      mail.subject,
      shortTitle(mail.body.replace(/\s+/g, " "), 90),
      [
        ...paragraphs,
        ...(url && mail.button
          ? [gap(8), wideButton(mail.button.label, url)]
          : []),
      ].join("\n"),
      lifeFooter(unsubscribeUrl),
      "",
    ),
    text: [
      mail.body.trim(),
      ...(url && mail.button ? ["", `${mail.button.label}: ${url}`] : []),
      ...lifeFooterText(unsubscribeUrl),
    ].join("\n"),
    headers: { ...unsubscribeHeaders(reader.code), "Reply-To": REPLY_TO },
  };
}
// one paragraph of theirs, its line breaks kept
const paragraphOf = (text: string) =>
  `              <p style="margin:0 0 14px 0; ${FONT} font-size:16px; line-height:1.55; color:${INK};">${esc(text.trim()).replace(/\r?\n/g, "<br>")}</p>`;

// An email the owner designed in HTML (ownerHtml.ts reads and cleans it). A
// whole page of theirs (<html> or <body>) goes as they made it, its foot
// last in <body>; a piece of HTML goes in the site's own card, as a plain
// one does. Its links to this site say they came from the owner's email
function ownerHtmlMail(
  reader: LifeReaderMail,
  mail: { subject: string; body: string },
  unsubscribeUrl: string,
): Mail {
  const home = new URL(site());
  const ourHost = home.host.replace(/^www\./, "");
  const via = (url: string) => {
    try {
      const link = new URL(url.trim());
      if (link.host.replace(/^www\./, "").toLowerCase() !== ourHost) return url;
      // (one copied from another email of ours has its source replaced)
      link.searchParams.set("via", "email-owner");
      return link.toString();
    } catch {
      return url;
    }
  };
  const foot = `<div style="max-width:540px; margin:24px auto 0 auto; padding:0 12px 24px 12px; ${FONT} font-size:12px; line-height:1.6; color:${FAINT};">${lifeFooter(unsubscribeUrl)}</div>`;
  const theirs = ownerHtml(mail.body, { foot, ourHost, via });
  const html = theirs.whole
    ? theirs.html
    : page(
        mail.subject,
        shortTitle(theirs.words.replace(/\s+/g, " "), 90),
        theirs.html,
        lifeFooter(unsubscribeUrl),
        "",
      );
  return {
    subject: mail.subject,
    html,
    text: [theirs.words, ...lifeFooterText(unsubscribeUrl)].join("\n"),
    headers: { ...unsubscribeHeaders(reader.code), "Reply-To": REPLY_TO },
  };
}
