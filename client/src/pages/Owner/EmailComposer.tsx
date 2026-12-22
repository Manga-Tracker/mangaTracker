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
  audience: EmailAudience | null;
  series: string;
  username: string;
  subject: string;
  body: string;
  withButton: boolean;
  buttonLabel: string;
  buttonPath: string;
};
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
  const [audience, setAudience] = useState<EmailAudience | null>(
    reader ? "reader" : (saved.audience ?? null),
  );
  const [series, setSeries] = useState(saved.series ?? "");
  const [username, setUsername] = useState(reader ?? saved.username ?? "");
  const [subject, setSubject] = useState(saved.subject ?? "");
  const [body, setBody] = useState(
    saved.body ?? (reader ? "Hi {name},\n\n" : ""),
  );
  const [withButton, setWithButton] = useState(saved.withButton ?? false);
  const [buttonLabel, setButtonLabel] = useState(saved.buttonLabel ?? "");
  const [buttonPath, setButtonPath] = useState(saved.buttonPath ?? "/");
  useEffect(() => {
    const draft: Draft = {
      audience,
      series,
      username,
      subject,
      body,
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
    audience,
    series,
    username,
    subject,
    body,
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
    ...(withButton &&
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
  const ready = Boolean(whoReady && subject.trim() && body.trim());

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
          <span className={form.label}>Message</span>
          <textarea
            ref={message}
            className={clsx(form.input, "min-h-44 leading-relaxed")}
            value={body}
            maxLength={5000}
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
          Write it like a note from a person: short, plain, one thing to do.
          Replies come to support@mangatracker.xyz. A reader with no next volume
          is left out of a message that asks for one.
        </p>
        <label className="flex items-center gap-2 text-[0.92rem]">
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
        {withButton && (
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
            <iframe
              title="The email, as it will look"
              srcDoc={preview.html}
              sandbox=""
              className="h-[26rem] w-full max-w-[36rem] border-[1.5px] border-line bg-paper"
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
              setBody(reader ? "Hi {name},\n\n" : "");
            }}
          />
        )}
      </section>
    </div>
  );
}
