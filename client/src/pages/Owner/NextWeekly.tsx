// A reader's next weekly email, on their page (Reader.tsx): what it says
// now, and the owner's changes to it: a note of their own on top, a line
// taken out, the week skipped, or sent now. The changes last until that
// email goes (server src/owner/weeklyRouter.ts, digest/weeklyEdits.ts)
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import {
  changeNextWeekly,
  getNextWeekly,
  sendNextWeekly,
  undoNextWeekly,
  type NextWeekly as Next,
} from "../../lib/owner";
import { formStyles as form } from "../../styles/form";
import { ownerStyles as styles } from "./ownerStyles";
import Reasoned from "./Reasoned";

const NOTE_MOST = 1000;
const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

export default function NextWeekly({ readerId }: { readerId: number }) {
  const [next, setNext] = useState<Next | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [showMail, setShowMail] = useState(false);

  // the note as last saved: a note being written is never overwritten by
  // the email loading again after another change
  const savedNote = useRef("");
  const got = (fresh: Next) => {
    setNext(fresh);
    const was = savedNote.current;
    savedNote.current = fresh.edit.note ?? "";
    setNote((typed) =>
      typed.trim() === was.trim() ? savedNote.current : typed,
    );
    setProblem(null);
  };
  const load = () => getNextWeekly(readerId).then(got);
  useEffect(() => {
    const controller = new AbortController();
    getNextWeekly(readerId, controller.signal)
      .then(got)
      .catch((e: Error) => {
        if (!controller.signal.aborted) setProblem(e.message);
      });
    return () => controller.abort();
  }, [readerId]);

  // one change, then the email as it now stands
  const act = async (run: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setProblem(null);
    setSaid(null);
    try {
      await run();
      await load();
      if (done) setSaid(done);
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!next)
    return (
      <section className={styles.panel} aria-labelledby="next-weekly">
        <h2 id="next-weekly" className={styles.title}>
          Their next weekly email
        </h2>
        {problem ? (
          <p role="alert" className={styles.problem}>
            {problem}
          </p>
        ) : (
          <div className="skeleton h-24" aria-busy="true" />
        )}
      </section>
    );

  const noteChanged = note.trim() !== (next.edit.note ?? "");
  const changed =
    Boolean(next.edit.note) || next.edit.hidden.length > 0 || next.skip;
  // what happens this weekend, in one line
  const state = next.blocked
    ? next.blocked
    : next.skip
      ? `Skipped: the next one ${next.readyAt ? `(due the first weekend after ${day(next.readyAt)})` : "due"} won't go. The one after goes as usual.`
      : next.empty
        ? "Nothing new for them this week, so it won't go. Add a note and it will."
        : next.readyAt
          ? `Goes on the first Saturday or Sunday after ${day(next.readyAt)}, between 9am and 8pm their time.`
          : "Goes Saturday or Sunday, between 9am and 8pm their time.";

  return (
    <section className={styles.panel} aria-labelledby="next-weekly">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="next-weekly" className={styles.title}>
          Their next weekly email
        </h2>
        {next.lastSent && (
          <span className={styles.when}>last went {day(next.lastSent)}</span>
        )}
      </div>
      <p
        role="status"
        className={clsx(
          "text-[0.95rem]",
          next.blocked || next.skip ? "text-ink-soft" : "text-ink",
        )}
      >
        {state}
      </p>

      {!next.blocked && (
        <>
          <label className={form.field}>
            <span className={form.label}>
              A note from you, at the top ({NOTE_MOST - note.length} left)
            </span>
            <textarea
              className={clsx(form.input, "min-h-20 leading-relaxed")}
              value={note}
              maxLength={NOTE_MOST}
              placeholder="Saw you're close to finishing Vagabond. Vol. 37 is $8 used this week."
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          {noteChanged && (
            <button
              type="button"
              className="btn btn-primary self-start"
              disabled={busy}
              onClick={() =>
                void act(
                  () =>
                    changeNextWeekly(readerId, { note: note.trim() || null }),
                  note.trim() ? "Note saved." : "Note taken off.",
                )
              }
            >
              {note.trim() ? "Save note" : "Take the note off"}
            </button>
          )}

          {next.lines.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className={form.label}>What&apos;s in it</span>
              <ul className={styles.rows}>
                {next.lines.map((line) => (
                  <li
                    key={line.key}
                    className="flex items-center justify-between gap-3 py-1.5"
                  >
                    <span
                      className={clsx(
                        "min-w-0 text-[0.92rem] [overflow-wrap:anywhere]",
                        line.hidden && "text-muted line-through",
                      )}
                    >
                      <span className="mr-1.5 font-mono text-[0.68rem] tracking-[0.06em] text-accent-ink uppercase">
                        {line.kind}
                      </span>
                      {line.label}
                    </span>
                    <button
                      type="button"
                      className={clsx(styles.link, "shrink-0")}
                      disabled={busy || noteChanged}
                      onClick={() =>
                        void act(() =>
                          changeNextWeekly(readerId, {
                            hidden: line.hidden
                              ? next.edit.hidden.filter((k) => k !== line.key)
                              : [...next.edit.hidden, line.key],
                          }),
                        )
                      }
                    >
                      {line.hidden ? "Put back" : "Take out"}
                    </button>
                  </li>
                ))}
              </ul>
              {!next.prices && (
                <p className={styles.note}>
                  Prices stay out of emails until the mailing address is set in
                  Settings.
                </p>
              )}
            </div>
          )}

          <div className={styles.actions}>
            {next.html && (
              <button
                type="button"
                className="btn"
                aria-expanded={showMail}
                onClick={() => setShowMail(!showMail)}
              >
                {showMail ? "Hide the email" : "See the email"}
              </button>
            )}
            {!next.skip &&
              !next.empty &&
              (noteChanged ? (
                <button type="button" className="btn" disabled>
                  Send it now
                </button>
              ) : (
                <>
                  <Reasoned
                    label="Send it now"
                    doing="Sending…"
                    summary="Sends this email to them now, in place of this weekend's. It can't be unsent; their next one comes a week later."
                    run={(reason) => sendNextWeekly(readerId, reason)}
                    onDone={() => {
                      setSaid("Sent.");
                      void load().catch(() => {});
                    }}
                  />
                  {/* past the rules about when: for the owner's own call */}
                  {!next.blocked && (
                    <Reasoned
                      label="Send it anyway"
                      doing="Sending…"
                      danger
                      summary="Sends this email to them right now, even if it's night where they are or they had an email from us in the last few days. It can't be unsent; their next one comes a week later."
                      run={(reason) => sendNextWeekly(readerId, reason, true)}
                      onDone={() => {
                        setSaid("Sent.");
                        void load().catch(() => {});
                      }}
                    />
                  )}
                </>
              ))}
            <button
              type="button"
              className="btn"
              disabled={busy || noteChanged}
              onClick={() =>
                void act(() => changeNextWeekly(readerId, { skip: !next.skip }))
              }
            >
              {next.skip ? "Don't skip" : "Skip this week"}
            </button>
            {changed && (
              <button
                type="button"
                className={styles.link}
                disabled={busy || noteChanged}
                onClick={() =>
                  void act(() => undoNextWeekly(readerId), "Back as it was.")
                }
              >
                Undo my changes
              </button>
            )}
          </div>
          {noteChanged && (
            <p className={styles.note}>
              Save your note first: the email doesn&apos;t have it yet.
            </p>
          )}
          {showMail && next.html && (
            <figure className="flex flex-col gap-1">
              <figcaption className={styles.note}>
                Subject: <b className="text-ink">{next.subject}</b>
              </figcaption>
              <iframe
                title="Their next weekly email"
                srcDoc={next.html}
                sandbox=""
                className="h-[36rem] w-full border-[1.5px] border-line bg-paper"
              />
            </figure>
          )}
        </>
      )}
      {problem && (
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
      )}
      <p role="status" className={styles.note}>
        {said ?? ""}
      </p>
    </section>
  );
}
