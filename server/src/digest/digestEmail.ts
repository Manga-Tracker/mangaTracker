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
import { MOST_PER_KIND, type Digest, type ReleaseItem } from "./digestRules.js";
import { volumesText, type BacklogLine } from "./lifeRules.js";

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

// The page every email of ours is drawn on: an ink band with the name, then
// one panel, ink-bordered with the site's offset ink shadow (a thicker right
// and bottom edge: every inbox draws borders, few draw box-shadow). Light
// only: it says so, so a dark inbox leaves the paper alone
const page = (title: string, preview: string, card: string, footer: string) =>
  `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>${esc(title)}</title>
</head>
<body style="margin:0; padding:0; background-color:${PAPER};">
  <!-- shown beside the subject in the inbox, hidden in the email itself -->
  <div style="display:none; max-height:0; overflow:hidden; opacity:0; color:${PAPER};">${esc(preview)}</div>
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
  `              <h1 style="margin:0; ${DISPLAY} font-size:34px; line-height:1.05; font-weight:normal; letter-spacing:0.5px; text-transform:uppercase; color:${INK};">${esc(text)}</h1>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:10px 0 16px 0;"><tr><td bgcolor="${STAMP}" style="background-color:${STAMP}; width:56px; height:6px; font-size:0; line-height:0;">&nbsp;</td></tr></table>`;
const paragraph = (html: string) =>
  `              <p style="margin:0 0 18px 0; ${FONT} font-size:16px; line-height:1.55; color:${SOFT};">${html}</p>`;
// the one thing to do: the site's red button, ink edge, offset shadow, in
// the site's button type (its body face, not the poster one)
const button = (label: string, url: string) =>
  `              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 4px 0;">
                <tr>
                  <td align="center" bgcolor="${STAMP}" style="background-color:${STAMP}; border:2px solid ${INK}; border-right-width:5px; border-bottom-width:5px;">
                    <a href="${esc(url)}" target="_blank" style="display:inline-block; padding:13px 24px; ${FONT} font-size:16px; font-weight:bold; color:${CARD}; text-decoration:none;">${esc(label)}</a>
                  </td>
                </tr>
              </table>`;

// one kind of news: a black tag for its name, as the site's stamps, then
// its lines
const section = (title: string, rows: string[]) =>
  rows.length
    ? `              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 4px 0;"><tr><td bgcolor="${INK}" style="background-color:${INK}; padding:5px 10px 4px 10px; ${DISPLAY} font-size:15px; line-height:1; letter-spacing:1.5px; text-transform:uppercase; color:${CARD};">${esc(title)}</td></tr></table>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${rows.join("\n")}
              </table>`
    : "";
// the number a book goes by, for the stand-in when it has no cover, as the
// site's stand-in carries it: "Vol. 15" 15, "Vols. 13-15" 13-15, "VIZBIG 3" 3
const numberOf = (book: string) => book.match(/(\d+(?:-\d+)?)\s*$/)?.[1] ?? "";

// A volume's line: its cover in an ink frame (its number on paper when it
// has none), the series in bold, the volume in poster type with a red stamp, and
// its day. The whole line goes to its page
const releaseRow = (
  item: { series: string; book: string; coverUrl?: string | null },
  url: string,
  when: string,
  // the line opens the volume's page with its prices: said, so it's seen
  toPrices = false,
  // where they are in the series: "You own 14", "You're on Vol. 12"
  mine = "",
) =>
  `                <tr>
                  <td width="64" valign="top" style="padding:14px 14px 14px 0; border-bottom:2px dashed #d6ccb7;">
                    <a href="${esc(url)}" target="_blank" style="text-decoration:none;">${
                      item.coverUrl?.startsWith("https://")
                        ? `<img src="${esc(item.coverUrl)}" width="56" height="84" alt="" style="display:block; width:56px; height:84px; border:2px solid ${INK}; background-color:${PAPER}; object-fit:cover;">`
                        : `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="56" height="84" align="center" valign="middle" bgcolor="${PAPER}" style="width:56px; height:84px; background-color:${PAPER}; border:2px solid ${INK}; ${DISPLAY} font-size:${numberOf(item.book).length > 3 ? 17 : 26}px; line-height:1; color:${STAMP};">${esc(numberOf(item.book))}</td></tr></table>`
                    }</a>
                  </td>
                  <td valign="middle" style="padding:14px 0; border-bottom:2px dashed #d6ccb7; ${FONT} color:${INK};">
                    <a href="${esc(url)}" target="_blank" style="color:${INK}; text-decoration:none;">
                      <span style="display:block; font-size:15px; line-height:1.3; font-weight:bold;">${esc(item.series)}</span>
                      <span style="display:inline-block; margin-top:6px; padding:3px 8px 2px 8px; background-color:${STAMP}; border:2px solid ${INK}; ${DISPLAY} font-size:17px; line-height:1; letter-spacing:0.5px; text-transform:uppercase; color:${CARD};">${esc(item.book)}</span>
                      <span style="display:block; margin-top:7px; font-size:13px; line-height:1.3; color:${SOFT}; text-transform:uppercase; letter-spacing:0.5px;">${when}</span>${
                        mine
                          ? `
                      <span style="display:block; margin-top:3px; font-size:13px; line-height:1.3; color:${FAINT};">${esc(mine)}</span>`
                          : ""
                      }${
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
// "and 4 more on your shelf"
const moreRow = (count: number, url: string, where: string) =>
  `                <tr>
                  <td colspan="2" style="padding:12px 0 0 0; ${FONT} font-size:14px; font-weight:bold; color:${RED};">
                    <a href="${esc(url)}" target="_blank" style="color:${RED};">and ${count} more ${where} &rarr;</a>
                  </td>
                </tr>`;

const bookOf = (item: ReleaseItem) => `${item.series} ${item.book}`;

// the subject names the first thing in it: "Vagabond VIZBIG 13 is out, and
// 2 more for your shelf"
export function digestSubject(digest: Digest, country: "us" | "ca" = "us") {
  const money = moneyIn(country);
  const count =
    digest.out.length +
    digest.soon.length +
    digest.drops.length +
    (digest.targets?.length ?? 0);
  const rest = count > 1 ? `, and ${count - 1} more for your shelf` : "";
  const [out] = digest.out;
  if (out) return `${bookOf(out)} is out${rest}`;
  const [soon] = digest.soon;
  if (soon) return `${bookOf(soon)} comes out ${dayText(soon.day)}${rest}`;
  const [drop] = digest.drops;
  if (drop)
    return `Price drop: ${drop.title}, ${money(drop.cents)} (usually ${money(drop.usualCents)})${rest}`;
  const target = digest.targets![0]!;
  return `${target.title} is ${money(target.cents)}, at your price${rest}`;
}

// the weekly email for one reader. `code` is the code in their links;
// `country` is where their prices are from
// "2 out and 1 coming up for the series you collect."
function weekSays(digest: Digest) {
  const parts = [
    digest.out.length ? `${digest.out.length} out` : "",
    digest.soon.length ? `${digest.soon.length} coming up` : "",
  ].filter(Boolean);
  return parts.length
    ? `${parts.join(" and ")} for the series you collect.`
    : "here's what changed this week.";
}

// under the weekly email's button, when it says nothing that sells: how to
// keep it to what they still need
const shelfTip = () =>
  `              <p style="margin:18px 0 0 0; ${FONT} font-size:14px; line-height:1.5; color:${SOFT};">Got one already? Mark it owned on your shelf and we won't bring it up again.</p>`;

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

  const outRows = shown(digest.out).map((item) =>
    releaseRow(
      item,
      seriesUrl(item),
      `Out ${dayText(item.day)}`,
      withPrices && Boolean(item.isbn13),
      item.owned ? `You own ${item.owned}` : "",
    ),
  );
  if (extra(digest.out))
    outRows.push(
      moreRow(extra(digest.out), from(`${home}/new-releases`), "on your shelf"),
    );
  const soonRows = shown(digest.soon).map((item) =>
    releaseRow(
      item,
      seriesUrl(item),
      `Coming ${dayText(item.day)}`,
      withPrices && Boolean(item.isbn13),
      item.owned ? `You own ${item.owned}` : "",
    ),
  );
  if (extra(digest.soon))
    soonRows.push(
      moreRow(extra(digest.soon), from(`${home}/calendar`), "coming"),
    );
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
  if (extra(digest.drops))
    dropRows.push(
      moreRow(
        extra(digest.drops),
        from(`${home}/to-buy`),
        "on your To buy list",
      ),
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
    heading("New for your shelf"),
    `              <p style="margin:0; ${FONT} font-size:16px; line-height:1.55; color:${SOFT};">Hi ${esc(reader.username)}, ${esc(weekSays(digest))}</p>`,
    section("Out now", outRows),
    section("Coming soon", soonRows),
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
  const footer = `              You get this because the weekly email is on for your Manga Tracker account. It only comes when there's news.<br>
              <a href="${esc(unsubscribeUrl)}" target="_blank" style="color:${FAINT}; text-decoration:underline;">Unsubscribe</a>${pricesNote}${addressLine()}`;

  const lines = [
    `Hi ${reader.username}, here's what changed this week.`,
    ...textSection(
      "OUT NOW",
      digest.out.map(
        (i) => `${bookOf(i)}, out ${dayText(i.day)}\n  ${seriesUrl(i)}`,
      ),
    ),
    ...textSection(
      "COMING SOON",
      digest.soon.map(
        (i) => `${bookOf(i)}, ${dayText(i.day)}\n  ${seriesUrl(i)}`,
      ),
    ),
    ...textSection(
      "AT YOUR PRICE",
      targets.map(
        (i) =>
          `${i.title}: ${money(i.cents)} at ${i.store}, your price ${money(i.targetCents)}\n  ${pricesOf(i.isbn13)}`,
      ),
    ),
    ...textSection(
      "CHEAPER THAN USUAL",
      digest.drops.map(
        (i) =>
          `${i.title}: ${money(i.cents)} at ${i.store}, usually ${money(i.usualCents)}\n  ${pricesOf(i.isbn13)}`,
      ),
    ),
    "",
    `Your shelf: ${from(`${home}/shelf`)}`,
    "",
    "You get this because the weekly email is on for your Manga Tracker account.",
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

const textSection = (title: string, rows: string[]) =>
  rows.length ? ["", title, ...rows.slice(0, MOST_PER_KIND)] : [];

// the words an inbox shows beside the subject: the second thing in it
function previewOf(digest: Digest, money: (cents: number) => string) {
  const names = [
    ...digest.out.map((i) => `${bookOf(i)} is out`),
    ...digest.soon.map((i) => `${bookOf(i)} on ${dayText(i.day)}`),
    ...digest.drops.map((i) => `${i.title} at ${money(i.cents)}`),
    ...(digest.targets ?? []).map(
      (i) => `${i.title} at ${money(i.cents)}, your price`,
    ),
  ];
  return names.slice(1, 4).join(" · ") || "From your Manga Tracker shelf.";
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
  const card = [
    heading("Your weekly email is ready"),
    paragraph(
      `Hi ${esc(reader.username)}, once a week we can email you what's new for your shelf: volumes out and release days coming up. Only when there's news. Press the button to start it.`,
    ),
    button("Start my weekly email", url),
    linkAndNote(
      url,
      "Not interested? Ignore this email and nothing more will come. You can switch it off any time in Settings.",
    ),
  ].join("\n");
  const footer = `              Sent by Manga Tracker, mangatracker.xyz.`;
  return {
    subject,
    html: page(
      subject,
      "One press starts it. Ignore it and nothing more comes.",
      card,
      footer,
    ),
    text: [
      `Hi ${reader.username}, once a week we can email you what's new for your shelf: volumes out and release days coming up. Only when there's news.`,
      "Open this link to start it:",
      url,
      "",
      "Not interested? Ignore this email and nothing more will come. You can switch it off any time in Settings.",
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
const lifeFooter = (unsubscribeUrl: string) =>
  `              You get this because the weekly email is on for your Manga Tracker account. Switching it off stops these too.<br>
              <a href="${esc(unsubscribeUrl)}" target="_blank" style="color:${FAINT}; text-decoration:underline;">Unsubscribe</a>${addressLine()}`;
const lifeFooterText = (unsubscribeUrl: string) => [
  "",
  "You get this because the weekly email is on for your Manga Tracker account.",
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

// Series many readers start with, each a tap from being added (the site's
// add page, searched for it): somewhere to begin for an empty shelf
const STARTERS = [
  "Frieren",
  "One Piece",
  "Chainsaw Man",
  "Dandadan",
  "Blue Box",
  "Jujutsu Kaisen",
];
const starterChip = (name: string, url: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="display:inline-table; margin:0 8px 8px 0; vertical-align:top;">
                      <tr>
                        <td bgcolor="${CARD}" style="background-color:${CARD}; border:2px solid ${INK};">
                          <a href="${esc(url)}" target="_blank" style="display:inline-block; padding:7px 12px; ${FONT} font-size:14px; font-weight:bold; color:${INK}; text-decoration:none; white-space:nowrap;">+ ${esc(name)}</a>
                        </td>
                      </tr>
                    </table>`;
const startersBlock = (home: string, via: string) =>
  [
    `              <p style="margin:22px 0 10px 0; ${FONT} font-size:14px; font-weight:bold; color:${INK};">Not sure where to start? Readers often begin with:</p>`,
    `              <div style="font-size:0;">${STARTERS.map((name) =>
      starterChip(
        name,
        from(`${home}/add?title=${encodeURIComponent(name)}`, via),
      ),
    ).join("")}</div>`,
  ].join("\n");
const startersText = (home: string, via: string) => [
  "Not sure where to start? Readers often begin with:",
  ...STARTERS.map(
    (name) =>
      `  ${name}: ${from(`${home}/add?title=${encodeURIComponent(name)}`, via)}`,
  ),
];

type Step = { title: string; detail: string; url?: string; links?: string };
// the weekly email's one line for the app, when it carries no prices: where
// price drops are
const appNote = () =>
  `              <p style="margin:18px 0 0 0; ${FONT} font-size:14px; line-height:1.5; color:${SOFT};">Want it cheaper? Set a price alert in the app and we'll tell you when it drops. <a href="${APP_STORE}" target="_blank" style="color:${RED};">iPhone</a> · <a href="${GOOGLE_PLAY}" target="_blank" style="color:${RED};">Android</a></p>`;

// a store button for the app: the main button's shape, quieter (paper with
// an ink border), so the email's own red button stays the first thing to
// do. Inline, so on a narrow phone the second wraps under the first
const appButton = (label: string, url: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="display:inline-table; margin:0 8px 8px 0; vertical-align:top;">
                      <tr>
                        <td bgcolor="${CARD}" style="background-color:${CARD}; border:2px solid ${INK}; border-right-width:4px; border-bottom-width:4px;">
                          <a href="${esc(url)}" target="_blank" style="display:inline-block; padding:10px 16px; ${FONT} font-size:15px; font-weight:bold; color:${INK}; text-decoration:none; white-space:nowrap;">${label}</a>
                        </td>
                      </tr>
                    </table>`;
const appButtons = () =>
  `${appButton("iPhone app", APP_STORE)}${appButton("Android app", GOOGLE_PLAY)}`;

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
  const steps: Step[] = [
    {
      title: series ? "Add the rest of your series" : "Add your series",
      detail:
        "Search by name, or bring your list over from MyAnimeList, AniList or Goodreads in one go.",
      url: addUrl,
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
        "When your next volume is out or up for preorder, it's in your weekly email. Only when there's news.",
    },
    ...(withApp
      ? [
          {
            title: "Get price drops on your phone",
            detail:
              "In the app, name your price on a volume and we'll alert you when a store gets there.",
            links: appButtons(),
          },
        ]
      : []),
  ];
  const subject = `Welcome to Manga Tracker, ${reader.username}`;
  const intro = withApp
    ? "We watch the series you collect, so you know when the next volume is out and where it's cheapest."
    : "We watch the series you collect, so you never miss the next volume.";
  const card = [
    heading(`Welcome, ${reader.username}!`),
    paragraph(esc(intro)),
    numberedSection("How it works", steps),
    `              <div style="height:24px; line-height:24px; font-size:0;">&nbsp;</div>`,
    series
      ? button("Open my shelf", from(`${home}/shelf`, via))
      : button("Add my first series", addUrl),
    series ? "" : startersBlock(home, via),
  ]
    .filter(Boolean)
    .join("\n");
  return {
    subject,
    html: page(
      subject,
      "Three steps, and we'll watch for your next volumes.",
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
          ? `${n + 1}. ${s.title}: ${s.detail}\n   ${s.url}`
          : `${n + 1}. ${s.title}: ${s.detail}`,
      ),
      ...(withApp
        ? [`   iPhone: ${APP_STORE}`, `   Android: ${GOOGLE_PLAY}`]
        : []),
      ...(series ? [] : ["", ...startersText(home, via)]),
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
  const shelf = missing === "shelf";
  const subject = shelf
    ? "Add one series and we'll watch it for you"
    : next
      ? `Name your price on ${next.name}`
      : "Name your price, we'll watch it";
  const says = shelf
    ? "Your shelf is still empty, so there's nothing for us to watch yet. Add one series you collect, and we'll tell you when its next volume is out."
    : next
      ? `Your shelf is set. One more step: get the app, put ${next.name} on your To buy list and name your price. We'll alert you when a store gets there.`
      : "Your shelf is set. One more step: get the app, put a volume you want on your To buy list and name your price. We'll alert you when a store gets there.";
  const url = from(`${home}/add`, via);
  const card = [
    heading(shelf ? "Add your first series" : "Get price drops on your phone"),
    paragraph(`Hi ${esc(reader.username)}. ${esc(says)}`),
    shelf
      ? button("Find a series", url)
      : `              <div style="font-size:0;">${appButtons()}</div>`,
    shelf ? startersBlock(home, via) : "",
  ]
    .filter(Boolean)
    .join("\n");
  return {
    subject,
    html: page(subject, says, card, lifeFooter(unsubscribeUrl)),
    text: [
      `Hi ${reader.username}. ${says}`,
      ...(shelf
        ? [url, "", ...startersText(home, via)]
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
  const count = lines.reduce((n, l) => n + l.to - l.from + 1, 0);
  const [first] = lines;
  const subject =
    lines.length === 1
      ? `${first!.series}: ${volumesText(first!)} out, waiting for your shelf`
      : `${count} volumes out for your shelf that you don't have yet`;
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
      { series: l.series, book: volumesText(l), coverUrl: l.coverUrl },
      urlOf(l),
      "Out now",
      withPrices && Boolean(l.isbn13),
      l.from > 1 ? `You have up to Vol. ${l.from - 1}` : "",
    ),
  );
  const card = [
    heading("Waiting for your shelf"),
    paragraph(
      `Hi ${esc(reader.username)}, it's been a while! These are out for the series you collect, and they're not on your shelf yet.`,
    ),
    section("Out now", rows),
    `              <div style="height:24px; line-height:24px; font-size:0;">&nbsp;</div>`,
    button("Catch up on your shelf", from(`${home}/new-releases`, via)),
  ].join("\n");
  return {
    subject,
    html: page(
      subject,
      lines
        .slice(0, 3)
        .map((l) => `${l.series} ${volumesText(l)}`)
        .join(" · "),
      card,
      lifeFooter(unsubscribeUrl),
    ),
    text: [
      `Hi ${reader.username}, it's been a while! These are out for the series you collect, and they're not on your shelf yet.`,
      "",
      "OUT NOW",
      ...lines.map((l) => `${l.series}: ${volumesText(l)}\n  ${urlOf(l)}`),
      "",
      `See them all: ${from(`${home}/new-releases`, via)}`,
      ...lifeFooterText(unsubscribeUrl),
    ].join("\n"),
    headers: unsubscribeHeaders(reader.code),
  };
}
