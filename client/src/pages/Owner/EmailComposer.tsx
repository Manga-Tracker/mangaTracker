// An email of the owner's own: to everyone the weekly email goes to, the
// readers seen lately, the readers of one series, or one reader. Plain
// words in the owner's voice, each reader's own name and next volume filled
// in. Before it goes: how it looks to a reader, a test to the owner's own
// address, and how many it reaches; sending names that number. It keeps
// every rule the site's own emails do (server src/owner/emailRouter.ts):
// only readers who get the weekly email, 20 hours from our other emails,
// in their own day. On a reader's page it's theirs alone (`reader`)
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import {
  countEmail,
  previewEmail,
  sendOwnerEmail,
  testEmail,
  type EmailAudience,
  type EmailTo,
  type EmailWords,
} from "../../lib/owner";
import { formStyles as form } from "../../styles/form";
import { ownerStyles as styles } from "./ownerStyles";
import Reasoned from "./Reasoned";

const AUDIENCES: [EmailAudience, string, string?][] = [
  [
    "everyone",
    "Everyone who gets the weekly email",
    "It's their email for the week: the automatic one skips them that weekend.",
  ],
  [
    "active",
    "Readers seen in the last 2 weeks",
    "It's their email for the week too. Safer than everyone: people who stopped coming are likelier to mark it spam.",
  ],
  ["series", "Readers of one series"],
  ["reader", "One reader"],
];

// what each fill-in becomes, for each reader
const FILL_INS: [string, string][] = [
  ["{name}", "Their name"],
  ["{next volume}", "Their next volume"],
  ["{next price}", "Its cheapest price"],
];

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

// What's written so far, kept in this tab until it's sent: signing in again
// (sending asks for a recent sign-in) or closing the form never loses it
type Draft = {
  html: boolean;
  // what's written in each way: switching between them loses neither
  htmlBody: string;
  audience: EmailAudience | null;
  series: string;
  username: string;
  subject: string;
  body: string;
  withButton: boolean;
  buttonLabel: string;
  buttonPath: string;
};
// A start for an email of their own design, in the site's look: paper,
// ink and the red, a lettered title, one button. Everything in it can be
// changed. The unsubscribe line and address are added below it when sent
const STARTER = `<!doctype html>
<html>
<body style="margin:0; padding:24px 12px; background:#f3eee2;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px; margin:0 auto; background:#fbf8f0; border:3px solid #1d1a16; border-right-width:7px; border-bottom-width:7px;">
    <tr>
      <td style="background:#1d1a16; padding:12px 18px; font-family:Impact, 'Arial Black', sans-serif; font-size:22px; letter-spacing:1px; color:#fbf8f0; text-transform:uppercase;">
        Manga Tracker
      </td>
    </tr>
    <tr>
      <td style="padding:22px 20px 26px 20px; font-family:Arial, Helvetica, sans-serif; font-size:16px; line-height:1.55; color:#1d1a16;">
        <h1 style="margin:0 0 14px 0; font-family:Impact, 'Arial Black', sans-serif; font-size:30px; line-height:1.1; text-transform:uppercase;">Your title here</h1>
        <p style="margin:0 0 14px 0;">Hi {name},</p>
        <p style="margin:0 0 20px 0;">Write what you want to tell them.</p>
        <a href="https://mangatracker.xyz/deals" style="display:inline-block; background:#963d31; color:#ffffff; padding:12px 22px; font-weight:bold; text-decoration:none; border:3px solid #1d1a16;">See the deals</a>
      </td>
    </tr>
  </table>
</body>
</html>`;
// Gmail shows "[Message clipped]" past this, and hides the rest
const GMAIL_CLIPS = 102 * 1024;

const draftKey = (reader?: string) => `owner-email:${reader ?? "readers"}`;
function readDraft(reader?: string): Partial<Draft> {
  try {
    return JSON.parse(sessionStorage.getItem(draftKey(reader)) ?? "{}");
  } catch {
    return {};
  }
}

export default function EmailComposer({ reader }: { reader?: string }) {
  const [saved] = useState(() => readDraft(reader));
  const [html, setHtml] = useState(saved.html ?? false);
  const [audience, setAudience] = useState<EmailAudience | null>(
    reader ? "reader" : (saved.audience ?? null),
  );
  const [series, setSeries] = useState(saved.series ?? "");
  const [username, setUsername] = useState(reader ?? saved.username ?? "");
  const [subject, setSubject] = useState(saved.subject ?? "");
  const [plainBody, setPlainBody] = useState(
    saved.body ?? (reader ? "Hi {name},\n\n" : ""),
  );
  const [htmlBody, setHtmlBody] = useState(saved.htmlBody ?? STARTER);
  // the one shown: plain words or their HTML
  const body = html ? htmlBody : plainBody;
  const setBody = html ? setHtmlBody : setPlainBody;
  const [withButton, setWithButton] = useState(saved.withButton ?? false);
  const [buttonLabel, setButtonLabel] = useState(saved.buttonLabel ?? "");
  const [buttonPath, setButtonPath] = useState(saved.buttonPath ?? "/");
  useEffect(() => {
    const draft: Draft = {
      html,
      htmlBody,
      audience,
      series,
      username,
      subject,
      body: plainBody,
      withButton,
      buttonLabel,
      buttonPath,
    };
    try {
      sessionStorage.setItem(draftKey(reader), JSON.stringify(draft));
    } catch {
      // (private browsing: kept for this visit only)
    }
  }, [
    reader,
    html,
    htmlBody,
    audience,
    series,
    username,
    subject,
    plainBody,
    withButton,
    buttonLabel,
    buttonPath,
  ]);
  const [count, setCount] = useState<Awaited<
    ReturnType<typeof countEmail>
  > | null>(null);
  const [preview, setPreview] = useState<{
    reader: string;
    html: string;
  } | null>(null);
  const [busy, setBusy] = useState<"count" | "preview" | "test" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const message = useRef<HTMLTextAreaElement>(null);

  const to: EmailTo = {
    audience: audience ?? "reader",
    ...(audience === "series" && { series: series.trim() }),
    ...(audience === "reader" && { username: username.trim() }),
  };
  const words: EmailWords = {
    subject: subject.trim(),
    body: body.trim(),
    ...(html && { html: true }),
    ...(!html &&
      withButton &&
      buttonPath.trim() && {
        buttonLabel: buttonLabel.trim() || "Open Manga Tracker",
        buttonPath: buttonPath.trim(),
      }),
  };
  // anything changed: look again before it goes (an answer to an older
  // question is dropped)
  const asked = useRef(0);
  const changed = () => {
    asked.current++;
    setCount(null);
    setPreview(null);
    setSaid(null);
  };
  const whoReady =
    audience !== null &&
    (audience !== "series" || series.trim()) &&
    (audience !== "reader" || username.trim());
  const bodyMost = html ? 95_000 : 5000;
  const ready = Boolean(
    whoReady && subject.trim() && body.trim() && body.length <= bodyMost,
  );

  const ask = async <T,>(
    what: "count" | "preview" | "test",
    run: () => Promise<T>,
    then: (got: T) => void,
  ) => {
    setBusy(what);
    setProblem(null);
    setSaid(null);
    const mine = ++asked.current;
    try {
      const got = await run();
      if (mine === asked.current) then(got);
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  // a fill-in where the cursor is
  const fillIn = (token: string) => {
    const box = message.current;
    const at = box?.selectionStart ?? body.length;
    const end = box?.selectionEnd ?? at;
    setBody(body.slice(0, at) + token + body.slice(end));
    changed();
    requestAnimationFrame(() => {
      box?.focus();
      box?.setSelectionRange(at + token.length, at + token.length);
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {!reader && (
        <section className={styles.panel} aria-labelledby="mail-who">
          <h2 id="mail-who" className={styles.title}>
            Who gets it
          </h2>
          <div
            className="flex flex-col gap-2"
            role="radiogroup"
            aria-label="Who gets it"
          >
            {AUDIENCES.map(([value, name, more]) => (
              <label
                key={value}
                className={clsx(
                  styles.choice,
                  "flex-col items-start gap-0.5 py-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
                  audience === value ? styles.choiceOn : styles.choiceOff,
                )}
              >
                <input
                  type="radio"
                  className="sr-only"
                  name="mail-audience"
                  checked={audience === value}
                  onChange={() => {
                    setAudience(value);
                    changed();
                  }}
                />
                <span>{name}</span>
                {more && (
                  <span className="text-[0.82rem] font-normal opacity-80">
                    {more}
                  </span>
                )}
              </label>
            ))}
          </div>
          {audience === "series" && (
            <label className={form.field}>
              <span className={form.label}>The series, as shelves name it</span>
              <input
                className={form.input}
                value={series}
                maxLength={200}
                placeholder="Frieren: Beyond Journey's End"
                onChange={(e) => {
                  setSeries(e.target.value);
                  changed();
                }}
              />
            </label>
          )}
          {audience === "reader" && (
            <label className={form.field}>
              <span className={form.label}>Their username</span>
              <input
                className={form.input}
                value={username}
                maxLength={40}
                onChange={(e) => {
                  setUsername(e.target.value);
                  changed();
                }}
              />
            </label>
          )}
        </section>
      )}

      <section className={styles.panel} aria-labelledby="mail-what">
        <h2 id="mail-what" className={styles.title}>
          What it says
        </h2>
        <div
          className="grid grid-cols-2 gap-2"
          role="radiogroup"
          aria-label="Written as"
        >
          {(
            [
              [false, "Plain words", "Reads like a note from a person."],
              [true, "HTML", "Your own design: colours, pictures, layout."],
            ] as const
          ).map(([isHtml, name, more]) => (
            <label
              key={name}
              className={clsx(
                styles.choice,
                "flex-col items-start gap-0.5 py-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
                html === isHtml ? styles.choiceOn : styles.choiceOff,
              )}
            >
              <input
                type="radio"
                className="sr-only"
                name={`mail-kind-${reader ?? "readers"}`}
                checked={html === isHtml}
                onChange={() => {
                  setHtml(isHtml);
                  changed();
                }}
              />
              <span className="font-semibold">{name}</span>
              <span className="text-[0.82rem] font-normal opacity-80">
                {more}
              </span>
            </label>
          ))}
        </div>
        <label className={form.field}>
          <span className={form.label}>Subject</span>
          <input
            className={form.input}
            value={subject}
            maxLength={120}
            placeholder={
              reader
                ? "A quick question about your shelf"
                : "Something new on Manga Tracker"
            }
            onChange={(e) => {
              setSubject(e.target.value);
              changed();
            }}
          />
        </label>
        <label className={form.field}>
          <span className={form.label}>
            {html ? "The email's HTML" : "Message"}
          </span>
          <textarea
            ref={message}
            spellCheck={!html}
            className={clsx(
              form.input,
              html
                ? "min-h-96 font-mono text-[0.8rem] leading-snug"
                : "min-h-44 leading-relaxed",
            )}
            value={body}
            maxLength={bodyMost}
            onChange={(e) => {
              setBody(e.target.value);
              changed();
            }}
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <span className={styles.note}>Add for each reader:</span>
          {FILL_INS.map(([token, name]) => (
            <button
              key={token}
              type="button"
              className={styles.chipLink}
              onClick={() => fillIn(token)}
            >
              {name}
            </button>
          ))}
        </div>
        <p className={styles.note}>
          {html
            ? 'Use inline styles (style="…"): most inboxes ignore a <style> block. Pictures need full https:// links. The unsubscribe line and address are added at the bottom for you. Replies come to support@mangatracker.xyz.'
            : "Write it like a note from a person: short, plain, one thing to do. Replies come to support@mangatracker.xyz."}{" "}
          A reader with no next volume is left out of a message that asks for
          one.
        </p>
        {html && (
          <button
            type="button"
            className={clsx(styles.link, "self-start")}
            onClick={() => {
              setHtmlBody(STARTER);
              changed();
            }}
          >
            Start again from the site&apos;s look (replaces the HTML above)
          </button>
        )}
        <label
          className={clsx(
            "flex items-center gap-2 text-[0.92rem]",
            html && "hidden",
          )}
        >
          <input
            type="checkbox"
            checked={withButton}
            onChange={(e) => {
              setWithButton(e.target.checked);
              changed();
            }}
          />
          Add a button to a page on the site
        </label>
        {!html && withButton && (
          <div className={styles.pair}>
            <label className={form.field}>
              <span className={form.label}>Button words</span>
              <input
                className={form.input}
                value={buttonLabel}
                maxLength={40}
                placeholder="Open Manga Tracker"
                onChange={(e) => {
                  setButtonLabel(e.target.value);
                  changed();
                }}
              />
            </label>
            <label className={form.field}>
              <span className={form.label}>The page, like /deals</span>
              <input
                className={form.input}
                value={buttonPath}
                maxLength={200}
                onChange={(e) => {
                  setButtonPath(e.target.value);
                  changed();
                }}
              />
            </label>
          </div>
        )}
      </section>

      <section className={styles.panel} aria-labelledby="mail-check">
        <h2 id="mail-check" className={styles.title}>
          Check and send
        </h2>
        {!ready && (
          <p className={styles.note}>
            {whoReady
              ? "Write a subject and a message first."
              : "Choose who gets it, then write a subject and a message."}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn"
            disabled={!ready || busy !== null}
            onClick={() =>
              void ask("preview", () => previewEmail(to, words), setPreview)
            }
          >
            {busy === "preview" ? "Loading…" : "See how it looks"}
          </button>
          <button
            type="button"
            className="btn"
            disabled={!ready || busy !== null}
            onClick={() =>
              void ask(
                "test",
                () => testEmail(words),
                (got) => setSaid(`A test went to ${got.to}.`),
              )
            }
          >
            {busy === "test" ? "Sending…" : "Send me a test"}
          </button>
          <button
            type="button"
            className="btn"
            disabled={!ready || busy !== null}
            onClick={() =>
              void ask("count", () => countEmail(to, words), setCount)
            }
          >
            {busy === "count" ? "Counting…" : "Count who gets it"}
          </button>
        </div>
        {problem && (
          <p role="alert" className={styles.problem}>
            {problem}
          </p>
        )}
        <p role="status" className={styles.note}>
          {said ?? ""}
        </p>
        {preview && (
          <figure className="flex flex-col gap-1">
            <figcaption className={styles.note}>
              As {preview.reader} will see it
            </figcaption>
            {new Blob([preview.html]).size > GMAIL_CLIPS * 0.9 && (
              <p className={styles.problem}>
                It&apos;s {Math.round(new Blob([preview.html]).size / 1024)} KB:
                Gmail cuts emails off at 102 KB and hides the rest, unsubscribe
                link included. Make it shorter, or use fewer inline styles.
              </p>
            )}
            <iframe
              title="The email, as it will look"
              srcDoc={preview.html}
              sandbox=""
              className={clsx(
                "w-full max-w-[40rem] border-[1.5px] border-line bg-paper",
                html ? "h-[40rem]" : "h-[26rem]",
              )}
            />
          </figure>
        )}
        {count && (
          <div role="status" className="flex flex-col gap-1 text-[0.95rem]">
            <p>
              Goes to <b>{plural(count.readers, "reader", "readers")}</b>.
            </p>
            {count.waiting > 0 && (
              <p className={styles.note}>
                {count.waiting} of them had another email from us in the last 20
                hours: theirs waits until those 20 hours have passed.
              </p>
            )}
            {count.days > 1 && (
              <p className={styles.note}>
                At most {count.perDay} emails go a day (the weekly email
                included), so this takes about {count.days} days to reach
                everyone
                {count.days > 6
                  ? ": too many for one send. Choose readers seen lately, or one series"
                  : ""}
                .
              </p>
            )}
            {count.leftOut > 0 && (
              <p className={styles.note}>
                {plural(count.leftOut, "reader has", "readers have")} no next
                volume, so they&apos;re left out.
              </p>
            )}
          </div>
        )}
        {count && count.readers > 0 && count.days <= 6 && ready && (
          <Reasoned
            label={`Send to ${plural(count.readers, "reader", "readers")}`}
            doing="Sending…"
            danger
            confirm={String(count.readers)}
            summary="It goes in each reader's own morning to evening, and can't be taken back."
            run={(reason) => sendOwnerEmail(to, words, count.readers, reason)}
            onDone={() => {
              setSaid(
                count.days > 1
                  ? `Sending to ${plural(count.readers, "reader", "readers")} over about ${count.days} days, each in their own daytime.`
                  : `On its way to ${plural(count.readers, "reader", "readers")}, each in their own daytime.`,
              );
              try {
                sessionStorage.removeItem(draftKey(reader));
              } catch {
                // (nothing kept)
              }
              setCount(null);
              setPreview(null);
              setSubject("");
              setPlainBody(reader ? "Hi {name},\n\n" : "");
              setHtmlBody(STARTER);
            }}
          />
        )}
      </section>
    </div>
  );
}
