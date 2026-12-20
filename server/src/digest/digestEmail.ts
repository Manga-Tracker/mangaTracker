// The weekly email and the one that confirms an address, as they're sent:
// a subject, the HTML, and the same in plain words. The look is the reset
// email's (util/email/emailTemplate.ts): paper, an ink border, one red
// button.
//
// Every link goes to the site, never to a store: stores' affiliate rules
// (Amazon's above all) don't allow their links in email. The price page a
// link opens has the store buttons.
import config from "../config/config.js";
import { site } from "../util/email/emailTemplate.js";
import { mailingAddress } from "../owner/siteSettings.js";
import { drawnCover, LINE_HEIGHT } from "./drawnCover.js";
import { emailCover } from "./emailCovers.js";
import { MOST_PER_KIND, type Digest, type ReleaseItem } from "./digestRules.js";
import {
  BACK_MOST_LINES,
  upToOf,
  volumesText,
  type BacklogLine,
} from "./lifeRules.js";

export type Mail = {
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
};

// a reader's own words (a series' name is theirs to type) never as HTML
const esc = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

// where a visit came from: every link in an email says so (counted on
// arrival: stats/messageVisits.ts), "email" or "email-welcome"
export const from = (url: string, via = "email") =>
  `${url}${url.includes("?") ? "&" : "?"}via=${via}`;

// the foot every email ends with: the address the law asks for, when given
export const addressLine = () => {
  const address = mailingAddress();
  return address ? `<br>Manga Tracker · ${esc(address)}` : "";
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

const FONT = "font-family:Arial, Helvetica, sans-serif;";
// the site's brand face is Bangers, which inboxes can't load: Impact is the
// poster face every inbox has, and the nearest in spirit
const DISPLAY =
  "font-family:Impact, 'Arial Narrow Bold', 'Arial Black', sans-serif;";
const INK = "#1d1a16";
const SOFT = "#4a443b";
const FAINT = "#6f6758";
const RED = "#963d31";
// the site's button and stamp red, and its paper and card
const STAMP = "#b14a3c";
const PAPER = "#f3eee2";
const CARD = "#fbf8f0";

// blank room after the preview words, so an inbox doesn't fill the line
// with the top of the email
const PREVIEW_END = "&#847;&zwnj;&nbsp;".repeat(80);

// The page every email of ours is drawn on: an ink band with the name, then
// one panel, ink-bordered with the site's offset ink shadow (a thicker right
// and bottom edge: every inbox draws borders, few draw box-shadow). Light
// only: it says so, and Gmail's apps and Apple Mail leave the paper alone in
// the dark (Outlook and Yahoo may still recolour it)
const page = (title: string, preview: string, card: string, footer: string) =>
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
      <td align="center" style="padding:24px 12px 32px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:540px;">
          <tr>
            <td bgcolor="${INK}" style="background-color:${INK}; padding:12px 18px; border:3px solid ${INK};">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                <td valign="middle" style="padding-right:10px;"><img src="${esc(site())}/icon-192.png" width="28" height="28" alt="" style="display:block; width:28px; height:28px; border:0;"></td>
                <td valign="middle"><span style="${DISPLAY} font-size:22px; line-height:1; letter-spacing:1px; text-transform:uppercase; color:${CARD};">Manga Tracker</span></td>
              </tr></table>
            </td>
          </tr>
          <tr>
            <td bgcolor="${CARD}" style="background-color:${CARD}; border-left:3px solid ${INK}; border-right:7px solid ${INK}; border-bottom:7px solid ${INK}; padding:26px 22px 28px 22px;">
${card}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 4px 0 4px; ${FONT} font-size:12px; line-height:1.6; color:${FAINT};">
${footer}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

// the panel's headline: the site's poster type, big, with a short red bar
// under it, as the site's titles carry
const heading = (text: string) =>
  `              <h1 style="margin:0; word-break:break-word; overflow-wrap:anywhere; ${DISPLAY} font-size:34px; line-height:1.05; font-weight:normal; letter-spacing:0.5px; text-transform:uppercase; color:${INK};">${esc(text)}</h1>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:10px 0 16px 0;"><tr><td bgcolor="${STAMP}" style="background-color:${STAMP}; width:56px; height:6px; font-size:0; line-height:0;">&nbsp;</td></tr></table>`;
const paragraph = (html: string) =>
  `              <p style="margin:0 0 18px 0; word-break:break-word; overflow-wrap:anywhere; ${FONT} font-size:16px; line-height:1.55; color:${SOFT};">${html}</p>`;
// the one thing to do: the site's red button, ink edge, offset shadow, in
// the site's button type (its body face, not the poster one)
const button = (label: string, url: string) =>
  `              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 4px 0;">
                <tr>
                  <td align="center" bgcolor="${STAMP}" style="mso-padding-alt:13px 24px; background-color:${STAMP}; border:2px solid ${INK}; border-right-width:5px; border-bottom-width:5px;">
                    <a href="${esc(url)}" target="_blank" style="display:inline-block; padding:13px 24px; ${FONT} font-size:16px; font-weight:bold; color:${CARD}; text-decoration:none;">${esc(label)}</a>
                  </td>
                </tr>
              </table>`;

// a list's last line has no rule under it
const RULE = "border-bottom:2px dashed #d6ccb7;";
const lastRow = (row: string) => row.replaceAll(RULE, "");
// one kind of news: a black tag for its name, as the site's stamps, then
// its lines
const section = (title: string, rows: string[]) =>
  rows.length
    ? `              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 4px 0;"><tr><td bgcolor="${INK}" style="background-color:${INK}; padding:5px 10px 4px 10px; ${DISPLAY} font-size:15px; line-height:1; letter-spacing:1.5px; text-transform:uppercase; color:${CARD};"><h2 style="margin:0; ${DISPLAY} font-size:15px; line-height:1; font-weight:normal; letter-spacing:1.5px; text-transform:uppercase; color:${CARD};">${esc(title)}</h2></td></tr></table>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${[...rows.slice(0, -1), lastRow(rows.at(-1)!)].join("\n")}
              </table>`
    : "";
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
// a label and number longer than this ("Collector's Edition 3") leave the tab
// its number: a phone's plain bold face is wider than Impact
const TAB_MAX = 8;
const tab = (book: string) => {
  const number = numberOf(book);
  const label = book.slice(0, book.length - number.length).trim();
  if (!number) return "";
  const small =
    label && label.length + number.length <= TAB_MAX
      ? `<span style="font-size:10px; letter-spacing:0.5px;">${esc(label)}</span> `
      : "";
  return `<span style="display:inline-block; padding:4px 7px 3px 6px; background-color:${INK}; ${DISPLAY} font-size:${number.length > 3 ? 13 : 17}px; line-height:1; text-transform:uppercase; white-space:nowrap; color:${CARD};">${small}${esc(number)}</span>`;
};
// tilted, where the mail app allows it; straight where it doesn't
const OUT_STAMP = `<span style="display:inline-block; margin:0 5px 7px 0; padding:3px 6px 2px 6px; border:2px solid ${STAMP}; background-color:${CARD}; ${DISPLAY} font-size:13px; line-height:1; letter-spacing:0.5px; text-transform:uppercase; white-space:nowrap; color:${STAMP}; transform:rotate(-4deg);">Out!</span>`;
// the drawn cover's middle: its band, the series' name, and the rule at its
// foot
const lettering = (drawn: ReturnType<typeof drawnCover>, tight: boolean) =>
  `<tr><td align="left" valign="top" height="11" style="height:11px; padding:7px 6px 0 6px; font-size:0; line-height:0;"><div style="width:${drawn.bandWide ? "100%" : "45%"}; height:4px; background-color:${drawn.red ? STAMP : INK};"></div></td></tr><tr><td align="left" valign="${drawn.low ? "bottom" : "top"}" style="padding:${tight ? 2 : 5}px 6px; ${DISPLAY} font-size:${drawn.size}px; line-height:${LINE_HEIGHT}; letter-spacing:0.2px; text-transform:uppercase; word-break:break-word; overflow-wrap:anywhere; color:${INK};"><span style="background-color:${drawn.tint};">${esc(drawn.title)}</span></td></tr>`;
// "Novel" across the foot of a light novel's cover, as the site has it
// (client components/cover/LightNovelBand.tsx), so it's never taken for the
// manga of the same name
const BAND_H = 16;
const NOVEL_BAND = `<tr><td align="center" valign="middle" height="${BAND_H}" bgcolor="${INK}" style="height:${BAND_H}px; background-color:${INK}; font-family:'Courier New', Courier, monospace; font-size:10px; line-height:1; font-weight:bold; letter-spacing:0.5px; text-transform:uppercase; color:${CARD};">Novel</td></tr>`;
const pictureBox = (item: Book, isOut: boolean, picture: string | null) => {
  const drawn = picture
    ? null
    : drawnCover(item.series, { stamped: isOut, novel: item.novel });
  const paper = drawn?.tint ?? PAPER;
  const foot = isOut
    ? `<tr><td align="right" valign="bottom" height="28" style="height:28px; line-height:1;">${item.novel ? OUT_STAMP.replace("0 5px 7px 0", "0 5px 4px 0") : OUT_STAMP}</td></tr>`
    : drawn && !item.novel
      ? `<tr><td valign="bottom" height="8" style="height:8px; padding:0 6px 6px 6px; font-size:0; line-height:0;"><div style="height:2px; background-color:${INK};"></div></td></tr>`
      : "";
  const inside = [
    `<tr><td align="left" valign="top" height="24" style="height:24px; line-height:1;">${tab(item.book)}</td></tr>`,
    drawn
      ? lettering(drawn, Boolean(isOut && item.novel))
      : `<tr><td style="font-size:0; line-height:0;">&nbsp;</td></tr>`,
    foot,
    item.novel ? NOVEL_BAND : "",
  ].join("");
  // (the pattern is on the table inside: a mail app that won't have it
  // drops that alone, and the tint and frame stay)
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td${picture ? ` background="${esc(picture)}"` : ""} width="${COVER_W}" height="${COVER_H}" valign="top" bgcolor="${paper}" style="width:${COVER_W}px; height:${COVER_H}px; background-color:${paper}; background-size:cover; background-position:center; background-repeat:no-repeat; border:2px solid ${INK};"><table role="presentation" width="${COVER_W}" height="${COVER_H}" cellpadding="0" cellspacing="0" border="0" style="width:${COVER_W}px; height:${COVER_H}px; table-layout:fixed; ${drawn?.pattern ?? ""}">${inside}</table></td></tr></table>`;
};
// the drawn cover in its plainest form, for Outlook in place of a series'
// cover: short, since it's sent beside the real one (Gmail cuts an email
// short at 102 KB)
const plainCover = (item: Book) => {
  const drawn = drawnCover(item.series);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="${COVER_W}" height="${COVER_H}" align="center" bgcolor="${drawn.tint}" style="border:2px solid ${INK}; ${DISPLAY} font-size:${drawn.size}px; color:${INK};">${esc(drawn.title)}</td></tr>${item.novel ? NOVEL_BAND : ""}</table>`;
};
const forOutlook = (there: string, elsewhere: string) =>
  `<!--[if mso]>${there}<![endif]--><!--[if !mso]><!-->${elsewhere}<!--<![endif]-->`;
const coverBox = (item: Book, isOut: boolean) => {
  const own = emailCover(item.coverUrl);
  if (own)
    return forOutlook(
      `<img src="${esc(own)}" width="${COVER_W}" height="${COVER_H}" alt="${esc(`${saidName(item)} ${item.book}`)}" style="border:2px solid ${INK};">${item.novel ? `<table role="presentation" width="${COVER_W + 4}" cellpadding="0" cellspacing="0" border="0">${NOVEL_BAND}</table>` : ""}`,
      pictureBox(item, isOut, own),
    );
  const series = emailCover(item.seriesCoverUrl);
  return series
    ? forOutlook(plainCover(item), pictureBox(item, isOut, series))
    : pictureBox(item, isOut, null);
};

// A volume's line: its cover and stamps (coverBox), the series in bold, the
// volume in poster type with a red stamp, and its day. The whole line goes to its page
const releaseRow = (
  item: Book,
  isOut: boolean,
  url: string,
  // its day, or where they are in the series: "You're up to Vol. 12"
  when: string,
  // the line opens the volume's page with its prices: said, so it's seen
  toPrices = false,
) =>
  `                <tr>
                  <td width="98" valign="top" style="padding:14px 14px 14px 0; border-bottom:2px dashed #d6ccb7;">
                    <a href="${esc(url)}" target="_blank"${item.novel ? "" : ` aria-hidden="true" tabindex="-1"`} style="text-decoration:none;">${coverBox(item, isOut)}</a>
                  </td>
                  <td valign="middle" style="padding:14px 0; border-bottom:2px dashed #d6ccb7; ${FONT} color:${INK};">
                    <a href="${esc(url)}" target="_blank" style="color:${INK}; text-decoration:none;">
                      <span style="display:block; font-size:15px; line-height:1.3; font-weight:bold; word-break:break-word; overflow-wrap:anywhere;">${esc(item.series)}</span>${
                        // (not for a name that says it already)
                        item.novel && !saysNovel(item.series)
                          ? `
                      <span style="display:block; margin-top:2px; font-size:13px; line-height:1.3; color:${SOFT};">Light Novel</span>`
                          : ""
                      }
                      <span style="display:inline-block; margin-top:6px; padding:3px 8px 2px 8px; background-color:${STAMP}; border:2px solid ${INK}; ${DISPLAY} font-size:17px; line-height:1; letter-spacing:0.5px; text-transform:uppercase; color:${CARD};">${esc(item.book)}</span>
                      <span style="display:block; margin-top:7px; font-size:13px; line-height:1.3; color:${SOFT}; text-transform:uppercase; letter-spacing:0.5px;">${when}</span>${
                        toPrices
                          ? `
                      <span style="display:block; margin-top:6px; font-size:14px; line-height:1.3; font-weight:bold; color:${RED}; text-decoration:underline;">See prices &rarr;</span>`
                          : ""
                      }
                    </a>
                  </td>
                </tr>`;
// a line of news whose detail is too long to sit beside it (a price, its
// store and the usual price): the detail goes underneath, so a phone never
// has to scroll sideways
const rowWithDetail = (name: string, url: string, detail: string) =>
  `                <tr>
                  <td colspan="2" style="padding:12px 0; border-bottom:2px dashed #d6ccb7; ${FONT} font-size:16px; line-height:1.4; color:${INK};">
                    <a href="${esc(url)}" target="_blank" style="color:${INK}; font-weight:bold; text-decoration:underline; text-decoration-color:${STAMP};">${name}</a>
                    <div style="padding-top:3px; font-size:14px; color:${SOFT};">${detail}</div>
                  </td>
                </tr>`;
// "and 4 more for your shelf", to where they are (a kind with no page that
// lists them has no link)
const moreRow = (count: number, url: string | null, what: string) =>
  `                <tr>
                  <td colspan="2" style="padding:12px 0 0 0; ${FONT} font-size:14px; font-weight:bold; color:${RED};">
                    ${url ? `<a href="${esc(url)}" target="_blank" style="color:${RED};">and ${count} more ${what} &rarr;</a>` : `and ${count} more ${what}`}
                  </td>
                </tr>`;

const bookOf = (item: ReleaseItem) => `${saidName(item)} ${item.book}`;

// "Vols. 15-16 are out", "Vol. 15 is out"
const isRun = (item: ReleaseItem) => item.book.startsWith("Vols.");
const isAre = (item: ReleaseItem) => (isRun(item) ? "are" : "is");
const andMore = (items: unknown[]) =>
  items.length > 1 ? `, and ${items.length - 1} more` : "";

// the subject names the first thing in it, and how many more of its kind
// there are: "Vagabond VIZBIG 13 is out, and 2 more"
export function digestSubject(digest: Digest, country: "us" | "ca" = "us") {
  const money = moneyIn(country);
  const [out] = digest.out;
  if (out) return `${bookOf(out)} ${isAre(out)} out${andMore(digest.out)}`;
  const [soon] = digest.soon;
  if (soon)
    return `${bookOf(soon)} comes out ${dayText(soon.day)}${andMore(digest.soon)}`;
  const [drop] = digest.drops;
  if (drop)
    return `Price drop: ${drop.title}, ${money(drop.cents)} (usually ${money(drop.usualCents)})${andMore(digest.drops)}`;
  const targets = digest.targets!;
  const target = targets[0]!;
  return `${target.title} is ${money(target.cents)}, at your price${andMore(targets)}`;
}

// the weekly email for one reader. `code` is the code in their links;
// `country` is where their prices are from
// the first words: the book by name when there's one, else what's listed
function weekSays(digest: Digest) {
  const { out, soon } = digest;
  const prices = digest.drops.length + (digest.targets?.length ?? 0);
  if (!out.length && !soon.length)
    return prices === 1
      ? "we found a good price on a volume you might want."
      : "we found good prices on volumes you might want.";
  const says =
    out.length + soon.length === 1
      ? out[0]
        ? `${bookOf(out[0])} ${isAre(out[0])} out and next for your shelf.`
        : `${bookOf(soon[0]!)} is next for your shelf. It comes out ${dayText(soon[0]!.day)}.`
      : `here's ${[out.length && "what's out", soon.length && "what's coming up"].filter(Boolean).join(" and ")} for the series you collect.`;
  return prices ? `${says} There are some prices worth a look, too.` : says;
}

// under the weekly email's button, when it says nothing that sells: how to
// keep it to what they still need
const SHELF_TIP =
  "Got one already? Mark it owned on your shelf and we won't bring it up again.";
const shelfTip = () =>
  `              <p style="margin:18px 0 0 0; ${FONT} font-size:14px; line-height:1.5; color:${SOFT};">${SHELF_TIP}</p>`;

const WEEKLY_WHY =
  "You get this because the weekly email is on for your Manga Tracker account. It only comes when there's news.";

export function digestMail(
  reader: { username: string; code: string; country?: "us" | "ca" },
  digest: Digest,
): Mail {
  const country = reader.country ?? "us";
  const money = moneyIn(country);
  const home = site();
  // Without a postal address in Settings the email is the reader's shelf
  // news alone, nothing that sells: a book's line goes to its series' page.
  // With one (mailingAddress), it goes to the book's prices and says "See
  // prices", the email carries prices, and the app is pointed to
  const withPrices = Boolean(mailingAddress());
  const seriesUrl = (item: ReleaseItem) =>
    from(
      withPrices && item.isbn13
        ? `${home}/prices/${encodeURIComponent(item.isbn13)}`
        : `${home}/details/${item.mangaId}`,
    );
  const pricesOf = (isbn13: string) =>
    from(`${home}/prices/${encodeURIComponent(isbn13)}`);
  const unsubscribeUrl = `${home}/email/unsubscribe/${reader.code}`;
  const shown = <T>(items: T[]) => items.slice(0, MOST_PER_KIND);
  const extra = (items: unknown[]) => Math.max(0, items.length - MOST_PER_KIND);

  // where the rest of each kind are
  const moreOut = from(`${home}/shelf?tab=new`);
  const moreSoon = from(`${home}/calendar`);

  const outRows = shown(digest.out).map((item) =>
    releaseRow(
      item,
      true,
      seriesUrl(item),
      `${isRun(item) ? "Newest out" : "Out"} ${dayText(item.day)}`,
      withPrices && Boolean(item.isbn13),
    ),
  );
  if (extra(digest.out))
    outRows.push(moreRow(extra(digest.out), moreOut, "for your shelf"));
  const soonRows = shown(digest.soon).map((item) =>
    releaseRow(
      item,
      false,
      seriesUrl(item),
      `Coming ${dayText(item.day)}`,
      withPrices && Boolean(item.isbn13),
    ),
  );
  if (extra(digest.soon))
    soonRows.push(moreRow(extra(digest.soon), moreSoon, "coming"));
  const dropRows = shown(digest.drops).map((item) =>
    rowWithDetail(
      esc(item.title),
      pricesOf(item.isbn13),
      `<strong style="color:${RED};">${money(item.cents)}</strong> at ${esc(item.store)}, usually ${money(item.usualCents)}`,
    ),
  );
  const targets = digest.targets ?? [];
  const targetRows = shown(targets).map((item) =>
    rowWithDetail(
      esc(item.title),
      pricesOf(item.isbn13),
      `<strong style="color:${RED};">${money(item.cents)}</strong>${item.used ? " used" : ""} at ${esc(item.store)}, your price ${money(item.targetCents)}`,
    ),
  );
  // (no link: a drop can be a shelf's next volume, on no list of theirs)
  const moreDrops = extra(digest.drops) === 1 ? "price drop" : "price drops";
  if (extra(digest.drops))
    dropRows.push(moreRow(extra(digest.drops), null, moreDrops));
  if (extra(targets))
    targetRows.push(
      moreRow(extra(targets), from(`${home}/to-buy`), "at your price"),
    );

  const subject = digestSubject(digest, country);
  const firstOut = withPrices ? digest.out.find((i) => i.isbn13) : undefined;
  const firstPrice = targets[0] ?? digest.drops[0];
  const topBuy = firstOut
    ? { name: bookOf(firstOut), isbn13: firstOut.isbn13! }
    : firstPrice
      ? { name: firstPrice.title, isbn13: firstPrice.isbn13 }
      : null;
  const card = [
    // nothing out yet: not "new"
    heading(
      digest.out.length || digest.drops.length || targets.length
        ? "New for your shelf"
        : "Next for your shelf",
    ),
    `              <p style="margin:0; word-break:break-word; overflow-wrap:anywhere; ${FONT} font-size:16px; line-height:1.55; color:${SOFT};">Hi ${esc(reader.username)}, ${esc(weekSays(digest))}</p>`,
    section("Out now", outRows),
    section("Coming up", soonRows),
    section("At your price", targetRows),
    section("Cheaper than usual", dropRows),
    `              <div style="height:24px; line-height:24px; font-size:0;">&nbsp;</div>`,
    // the first thing to buy, when there's one with prices: the button
    // goes to them; else the shelf
    topBuy
      ? button(
          `See prices for ${topBuy.name}`,
          from(`${home}/prices/${encodeURIComponent(topBuy.isbn13)}`),
        )
      : button("Open my shelf", from(`${home}/shelf`)),
    // with prices, where price drops are; without, a tip for their shelf
    withPrices ? appNote() : digest.out.length ? shelfTip() : "",
  ]
    .filter(Boolean)
    .join("\n");
  const pricesNote =
    digest.drops.length + targets.length
      ? " · Prices were checked in the last few days and can change."
      : "";
  const footer = `              ${WEEKLY_WHY}<br>
              <a href="${esc(unsubscribeUrl)}" target="_blank" style="color:${FAINT}; text-decoration:underline;">Unsubscribe</a>${pricesNote}${addressLine()}`;

  const lines = [
    `Hi ${reader.username}, ${weekSays(digest)}`,
    ...textSection(
      "OUT NOW",
      digest.out.map(
        (i) =>
          `${bookOf(i)}, ${isRun(i) ? "newest out" : "out"} ${dayText(i.day)}\n  ${seriesUrl(i)}`,
      ),
      `for your shelf: ${moreOut}`,
    ),
    ...textSection(
      "COMING UP",
      digest.soon.map(
        (i) => `${bookOf(i)}, ${dayText(i.day)}\n  ${seriesUrl(i)}`,
      ),
      `coming: ${moreSoon}`,
    ),
    ...textSection(
      "AT YOUR PRICE",
      targets.map(
        (i) =>
          `${i.title}: ${money(i.cents)}${i.used ? " used" : ""} at ${i.store}, your price ${money(i.targetCents)}\n  ${pricesOf(i.isbn13)}`,
      ),
      `at your price: ${from(`${home}/to-buy`)}`,
    ),
    ...textSection(
      "CHEAPER THAN USUAL",
      digest.drops.map(
        (i) =>
          `${i.title}: ${money(i.cents)} at ${i.store}, usually ${money(i.usualCents)}\n  ${pricesOf(i.isbn13)}`,
      ),
      moreDrops,
    ),
    "",
    ...(withPrices
      ? digest.drops.length + targets.length
        ? ["Prices were checked in the last few days and can change."]
        : []
      : digest.out.length
        ? [SHELF_TIP]
        : []),
    `Your shelf: ${from(`${home}/shelf`)}`,
    "",
    WEEKLY_WHY,
    `Unsubscribe: ${unsubscribeUrl}`,
    ...(mailingAddress() ? [`Manga Tracker · ${mailingAddress()}`] : []),
  ];

  return {
    subject,
    html: page(subject, previewOf(digest, money), card, footer),
    text: lines.join("\n"),
    headers: unsubscribeHeaders(reader.code),
  };
}

const textSection = (title: string, rows: string[], more: string) =>
  rows.length
    ? [
        "",
        title,
        ...rows.slice(0, MOST_PER_KIND),
        ...(rows.length > MOST_PER_KIND
          ? [`and ${rows.length - MOST_PER_KIND} more ${more}`]
          : []),
      ]
    : [];

// the words an inbox shows beside the subject: the second thing in it
function previewOf(digest: Digest, money: (cents: number) => string) {
  const names = [
    ...digest.out.map((i) => `${bookOf(i)} ${isAre(i)} out`),
    ...digest.soon.map((i) => `${bookOf(i)} on ${dayText(i.day)}`),
    ...digest.drops.map((i) => `${i.title} at ${money(i.cents)}`),
    ...(digest.targets ?? []).map(
      (i) => `${i.title} at ${money(i.cents)}, your price`,
    ),
  ];
  return (
    names.slice(1, 4).join(" · ") ||
    (digest.out.length || digest.soon.length
      ? "Next up for a series you collect."
      : "A good price on a volume you might want.")
  );
}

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

// a confirm email's link written out (for a button that won't press), and a
// quiet note under a dashed line
const linkAndNote = (url: string, note: string) =>
  `              <p style="margin:18px 0 6px 0; ${FONT} font-size:13px; line-height:1.5; color:${FAINT};">Button not working? Copy this into your browser:</p>
              <p style="margin:0 0 20px 0; font-family:'Courier New', Courier, monospace; font-size:13px; line-height:1.5; word-break:break-all;"><a href="${esc(url)}" target="_blank" style="color:${RED}; text-decoration:underline;">${url}</a></p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="border-top:1px dashed #d6ccb7; padding-top:16px; ${FONT} font-size:14px; line-height:1.55; color:${SOFT};">
                    ${note}
                  </td>
                </tr>
              </table>`;

// The confirm link of an address. With the weekly email on: "Start your
// weekly email", sent when an address is added (the weekly email is on from
// then), when it's switched on, and again when the address changes. Nothing
// weekly goes out until its button is pressed: that press is their yes.
// With it off: "Confirm your email", for an address changed or sent again,
// as an address only counts (signing in with it, reset links) once confirmed
export function confirmMail(reader: {
  username: string;
  code: string;
  weekly?: boolean;
}): Mail {
  if (reader.weekly === false) return addressMail(reader);
  const url = `${site()}/email/confirm/${reader.code}`;
  const subject = "Start your weekly email from Manga Tracker";
  const what = `when the next volume of a series you collect is out or has a release date coming up, we'll put it in your weekly email.${mailingAddress() ? " Good prices on volumes you might want go in it too." : ""} No news, no weekly email. We may also send a welcome, a tip, or a note when volumes pile up while you're away.`;
  const note = (act: string) =>
    `Don't want the weekly email? Switch it off in Settings first, then ${act} to confirm just your email. Didn't add this email? Ignore this and nothing more will come.`;
  const card = [
    heading("Know when the next volume is out"),
    paragraph(`Hi ${esc(reader.username)}, ${what}`),
    paragraph(
      "Press the button to start it. It also confirms your email, so you can sign in with it and reset your password.",
    ),
    button("Start my weekly email", url),
    linkAndNote(url, note("press the button")),
  ].join("\n");
  const footer = `              Sent by Manga Tracker, mangatracker.xyz.`;
  return {
    subject,
    html: page(
      subject,
      "One press starts your weekly email and confirms your address.",
      card,
      footer,
    ),
    text: [
      `Hi ${reader.username}, ${what}`,
      "",
      "Open this link to start it. It also confirms your email, so you can sign in with it and reset your password:",
      url,
      "",
      note("open the link"),
    ].join("\n"),
  };
}

// "Confirm your email": the confirm link of an address with the weekly email
// off. Pressed, they can sign in with it and get reset links at it
function addressMail(reader: { username: string; code: string }): Mail {
  const url = `${site()}/email/confirm/${reader.code}`;
  const subject = "Confirm your email for Manga Tracker";
  const note = "Didn't add this email? Ignore this and nothing more will come.";
  const card = [
    heading("Is this your email?"),
    paragraph(
      `Hi ${esc(reader.username)}, press the button to confirm this email is yours. Then you can sign in with it, and get a link here if you forget your password.`,
    ),
    button("Confirm my email", url),
    linkAndNote(url, note),
  ].join("\n");
  const footer = `              Sent by Manga Tracker, mangatracker.xyz.`;
  return {
    subject,
    html: page(subject, "One press confirms it.", card, footer),
    text: [
      `Hi ${reader.username}, confirm this email is yours. Then you can sign in with it, and get a link here if you forget your password.`,
      "Open this link to confirm it:",
      url,
      "",
      note,
    ].join("\n"),
  };
}

// ---- the emails beside the weekly one (lifeRules.ts) ----

// the foot each of them ends with: why it came, how to stop it
const LIFE_WHY =
  "You get this because the weekly email is on for your Manga Tracker account. Unsubscribing stops the weekly email and ones like this.";
const lifeFooter = (unsubscribeUrl: string) =>
  `              ${LIFE_WHY}<br>
              <a href="${esc(unsubscribeUrl)}" target="_blank" style="color:${FAINT}; text-decoration:underline;">Unsubscribe</a>${addressLine()}`;
const lifeFooterText = (unsubscribeUrl: string) => [
  "",
  LIFE_WHY,
  `Unsubscribe: ${unsubscribeUrl}`,
  ...(mailingAddress() ? [`Manga Tracker · ${mailingAddress()}`] : []),
];

type LifeReaderMail = { username: string; code: string };

// the app in each store (client lib/installWay.ts)
const APP_STORE =
  "https://apps.apple.com/us/app/manga-tracker-for-collectors/id6838203887";
const GOOGLE_PLAY =
  "https://play.google.com/store/apps/details?id=xyz.mangatracker.app";

// a list of short steps: what to do (a link to do it, or plain when the
// links are underneath), and a line on why
// a numbered step: the number big and red, as the site's chapter stamps
const numberedRow = (n: number, step: Step) =>
  `                <tr>
                  <td width="52" valign="top" style="padding:14px 14px 14px 0; border-bottom:2px dashed #d6ccb7;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="40" height="40" align="center" valign="middle" bgcolor="${STAMP}" style="width:40px; height:40px; background-color:${STAMP}; border:2px solid ${INK}; border-right-width:4px; border-bottom-width:4px; ${DISPLAY} font-size:22px; line-height:1; color:${CARD};">${n}</td></tr></table>
                  </td>
                  <td valign="top" style="padding:14px 0; border-bottom:2px dashed #d6ccb7; ${FONT} font-size:16px; line-height:1.4; color:${INK};">
                    ${
                      step.url
                        ? `<a href="${esc(step.url)}" target="_blank" style="color:${INK}; font-weight:bold; text-decoration:underline; text-decoration-color:${STAMP};">${esc(step.title)}</a>`
                        : `<strong>${esc(step.title)}</strong>`
                    }
                    <div style="padding-top:4px; font-size:14px; line-height:1.45; color:${SOFT};">${esc(step.detail)}</div>${
                      step.links
                        ? `
                    <div style="padding-top:10px; font-size:0;">${step.links}</div>`
                        : ""
                    }
                  </td>
                </tr>`;
const numberedSection = (title: string, steps: Step[]) =>
  section(
    title,
    steps.map((step, i) => numberedRow(i + 1, step)),
  );

type Step = {
  title: string;
  detail: string;
  url?: string;
  // more links under it, and the same in the plain-text email
  links?: string;
  also?: string;
};
// the weekly email's one line for the app, when it carries no prices: where
// price drops are
const appNote = () =>
  `              <p style="margin:18px 0 0 0; ${FONT} font-size:14px; line-height:1.5; color:${SOFT};">Waiting for a better price? In the app, put it on your To buy list and name your price. With alerts on, we'll tell you when a store we check gets there. <span style="white-space:nowrap;"><a href="${APP_STORE}" target="_blank" style="color:${RED};">iPhone</a> · <a href="${GOOGLE_PLAY}" target="_blank" style="color:${RED};">Android</a></span></p>`;

// a store button for the app: the main button's shape, quieter (paper with
// an ink border), so the email's own red button stays the first thing to
// do. Inline, so on a narrow phone the second wraps under the first
// (`main`: in the red button's colours, for an email whose one thing to do
// is getting the app)
const appButton = (label: string, url: string, main: boolean) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="display:inline-table; margin:0 8px 8px 0; vertical-align:top;">
                      <tr>
                        <td bgcolor="${main ? STAMP : CARD}" style="mso-padding-alt:10px 16px; background-color:${main ? STAMP : CARD}; border:2px solid ${INK}; border-right-width:4px; border-bottom-width:4px;">
                          <a href="${esc(url)}" target="_blank" style="display:inline-block; padding:10px 16px; ${FONT} font-size:15px; font-weight:bold; color:${main ? CARD : INK}; text-decoration:none; white-space:nowrap;">${label}</a>
                        </td>
                      </tr>
                    </table>`;
const appButtons = (main = false) =>
  `${appButton("iPhone app", APP_STORE, main)}${appButton("Android app", GOOGLE_PLAY, main)}`;

// Welcome: what the site does for them, and the three things that make it
// work (their series, a price to watch, the app)
export function welcomeMail(reader: LifeReaderMail, series = 0): Mail {
  const home = site();
  const via = "email-welcome";
  const unsubscribeUrl = `${home}/email/unsubscribe/${reader.code}`;
  // the app pointed to only with a postal address in Settings: without
  // one the welcome is the account alone, nothing that sells
  const withApp = Boolean(mailingAddress());
  const addUrl = from(`${home}/add`, via);
  const importUrl = from(`${home}/import`, via);
  const steps: Step[] = [
    {
      title: series ? "Add the rest of your series" : "Add your series",
      detail:
        "Search by name, or bring your list over from MyAnimeList, AniList or Goodreads in one go.",
      url: addUrl,
      links: `<a href="${esc(importUrl)}" target="_blank" style="${FONT} font-size:14px; font-weight:bold; color:${RED};">Import my list</a>`,
      also: `Import my list: ${importUrl}`,
    },
    {
      title: "Mark the volumes you own",
      detail:
        "Tap them on your shelf. Then we know which one comes next for you.",
      url: from(`${home}/shelf`, via),
    },
    {
      title: "We'll keep watch",
      detail:
        "When your next volume is out or has a release date coming up, it's in your weekly email. No news, no email.",
    },
    ...(withApp
      ? [
          {
            title: "Get price drops on your phone",
            detail:
              "In the app, put a volume on your To buy list and name your price. With alerts on, we'll tell you when a store we check gets there.",
            links: appButtons(),
          },
        ]
      : []),
  ];
  const subject = `Welcome to Manga Tracker, ${reader.username}`;
  const intro = withApp
    ? "Tell us which volumes you own, and we'll email you when the next one is out. You can also compare prices across the stores we check."
    : "Tell us which volumes you own, and we'll email you when the next one is out.";
  const card = [
    heading(`Welcome, ${reader.username}!`),
    paragraph(esc(intro)),
    numberedSection("How it works", steps),
    `              <div style="height:24px; line-height:24px; font-size:0;">&nbsp;</div>`,
    series
      ? button("Open my shelf", from(`${home}/shelf`, via))
      : button("Add my first series", addUrl),
  ]
    .filter(Boolean)
    .join("\n");
  return {
    subject,
    html: page(
      subject,
      series
        ? "Mark the volumes you own, and we'll watch for the next one."
        : "Add a series, mark what you own, and we'll watch for the next volume.",
      card,
      lifeFooter(unsubscribeUrl),
    ),
    text: [
      `Welcome, ${reader.username}!`,
      intro,
      "",
      "HOW IT WORKS",
      ...steps.map((s, n) =>
        s.url
          ? `${n + 1}. ${s.title}: ${s.detail}\n   ${s.url}${s.also ? `\n   ${s.also}` : ""}`
          : `${n + 1}. ${s.title}: ${s.detail}`,
      ),
      ...(withApp
        ? [`   iPhone: ${APP_STORE}`, `   Android: ${GOOGLE_PLAY}`]
        : []),
      ...lifeFooterText(unsubscribeUrl),
    ].join("\n"),
    headers: unsubscribeHeaders(reader.code),
  };
}

// Three days on: the one step still missing. An empty shelf: add a series;
// a shelf but no prices watched: watch one
export function startMail(
  reader: LifeReaderMail,
  missing: "shelf" | "prices",
  // their next volume to buy, when there's one out: the button goes to it
  next: { name: string; isbn13: string } | null = null,
): Mail {
  const home = site();
  const via = "email-start";
  const unsubscribeUrl = `${home}/email/unsubscribe/${reader.code}`;
  // the price nudge points to the app: it sells, so never without a postal
  // address in Settings, whoever asks for it (lifeEmails.ts doesn't)
  const shelf = missing === "shelf" || !mailingAddress();
  const subject = shelf
    ? "Which series are you collecting right now?"
    : next
      ? `Name your price on ${next.name}`
      : "Name your price, we'll watch it";
  const says = shelf
    ? "Start with one you're buying now. Add it and mark the volumes you own. When the next one is out, it'll be in your weekly email."
    : `${next ? `${next.name} is next for your shelf. Waiting for a better price? In the app, put it` : "Waiting for a better price on a volume? In the app, put it"} on your To buy list and name your price. With alerts on, we'll tell you when a store we check gets there.`;
  const url = from(`${home}/add`, via);
  const card = [
    heading(shelf ? "Add your first series" : "Get price drops on your phone"),
    paragraph(`Hi ${esc(reader.username)}. ${esc(says)}`),
    shelf
      ? button("Add my first series", url)
      : `              <div style="font-size:0;">${appButtons(true)}</div>`,
  ]
    .filter(Boolean)
    .join("\n");
  return {
    subject,
    html: page(
      subject,
      shelf
        ? "Add it, mark what you own, and we'll watch for the next volume."
        : says,
      card,
      lifeFooter(unsubscribeUrl),
    ),
    text: [
      `Hi ${reader.username}. ${says}`,
      ...(shelf
        ? [`Add my first series: ${url}`]
        : [`iPhone: ${APP_STORE}`, `Android: ${GOOGLE_PLAY}`]),
      ...lifeFooterText(unsubscribeUrl),
    ].join("\n"),
    headers: unsubscribeHeaders(reader.code),
  };
}

// Away a month: the volumes out for their shelf since
export function backMail(reader: LifeReaderMail, lines: BacklogLine[]): Mail {
  const home = site();
  const via = "email-back";
  const unsubscribeUrl = `${home}/email/unsubscribe/${reader.code}`;
  const first = lines[0]!;
  const areOut = `${volumesText(first)} ${first.from === first.to ? "is" : "are"} out`;
  // (the list stops at so many series: at the most, no number is claimed)
  const others =
    lines.length === 1
      ? ""
      : lines.length < BACK_MOST_LINES
        ? `, and ${lines.length - 1} more series`
        : ", and more";
  const subject = `${saidName(first)} ${areOut}${others}`;
  const says = `you're up to Vol. ${upToOf(first)} of ${saidName(first)}, and ${areOut}.${lines.length > 1 ? " There's more out for your shelf below." : ""}`;
  const shelfUrl = from(`${home}/shelf`, via);
  // each to its series; to the prices of the first one they lack only with
  // a postal address (as the weekly email: nothing that sells without one)
  const withPrices = Boolean(mailingAddress());
  const urlOf = (l: BacklogLine) =>
    from(
      withPrices && l.isbn13
        ? `${home}/prices/${encodeURIComponent(l.isbn13)}`
        : `${home}/details/${l.mangaId}`,
      via,
    );
  const rows = lines.map((l) =>
    releaseRow(
      { ...l, book: volumesText(l) },
      true,
      urlOf(l),
      `You're up to Vol. ${upToOf(l)}`,
      withPrices && Boolean(l.isbn13),
    ),
  );
  const card = [
    heading("Where you left off"),
    paragraph(`Hi ${esc(reader.username)}, ${esc(says)}`),
    section("Out now", rows),
    `              <div style="height:24px; line-height:24px; font-size:0;">&nbsp;</div>`,
    button("Open my shelf", shelfUrl),
    shelfTip(),
  ].join("\n");
  return {
    subject,
    html: page(
      subject,
      lines.length === 1
        ? `You're up to Vol. ${upToOf(first)}. Here's what's next.`
        : `Also out: ${lines
            .slice(1, 4)
            .map((l) => `${saidName(l)} ${volumesText(l)}`)
            .join(" · ")}`,
      card,
      lifeFooter(unsubscribeUrl),
    ),
    text: [
      `Hi ${reader.username}, ${says}`,
      "",
      "OUT NOW",
      ...lines.map(
        (l) =>
          `${saidName(l)}: ${volumesText(l)} (you're up to Vol. ${upToOf(l)})\n  ${urlOf(l)}`,
      ),
      "",
      SHELF_TIP,
      `Open my shelf: ${shelfUrl}`,
      ...lifeFooterText(unsubscribeUrl),
    ].join("\n"),
    headers: unsubscribeHeaders(reader.code),
  };
}
