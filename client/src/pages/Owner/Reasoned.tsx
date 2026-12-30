// A change made from the owner area: asks why (the reason goes in the log),
// then sends it, and says when it's done. One the server wants a recent
// sign-in for offers to sign in again, and comes back to this page after.
// `confirm`: a word to type before it goes (a reader's username, before
// deleting them), so the wrong page or a slip of the mouse can't do it
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useBlocker } from "react-router";
import Toast from "../../components/toast/Toast";
import { toastAction } from "../../components/toast/toastStyles";
import { create } from "zustand";
import { SignInAgain, takeWritten } from "../../lib/owner";
import { sayDone } from "../../store/changeNote";
import { formStyles as form } from "../../styles/form";
import { ownerStyles as styles } from "./ownerStyles";
import { useSignInAgain } from "./useSignInAgain";

// the one form open on the page: opening another closes this one, so two
// changes (lift a suspension, delete the account) are never half-filled
// side by side
const useOpenForm = create<{ id: string | null }>(() => ({ id: null }));

// the owner area's two kinds of action button: one that changes something,
// and one that takes something away (outlined and hatched, never the same
// filled look as a safe one)
const ACTION = "btn btn-primary";
const DESTROY = "btn btn-destroy";

export default function Reasoned({
  label,
  doing,
  run,
  danger = false,
  confirm,
  done,
  onDone,
  onUndone,
  action,
  summary,
  onCancel,
  children,
}: {
  // the button's words: "Undo", "Give role"
  label: string;
  doing?: string;
  run: (reason: string) => Promise<unknown>;
  danger?: boolean;
  confirm?: string;
  // said once it has gone (from what the server answered, when it matters)
  done?: string | ((answer: unknown) => string);
  onDone?: () => void;
  // what shows the change undone, from the note's Undo (onDone if left out)
  onUndone?: () => void;
  // a name a keyboard shortcut finds its button by ([data-action])
  action?: string;
  // what it will do, said plainly before it's confirmed: "Signs amyreads
  // out and stops them signing in until Jan 5"
  summary?: string;
  // closed without sending: the form's own fields put back
  onCancel?: () => void;
  // fields of its own, above the reason
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [typed, setTyped] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [again, setAgain] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const signInAgain = useSignInAgain();
  const id = useId();
  const openId = useOpenForm((s) => s.id);

  // closed (Cancel, Esc, done): the keyboard goes back to its button
  const refocus = useRef(false);
  const close = () => {
    refocus.current = true;
    setOpen(false);
    setSaid(null);
    setReason("");
    setTyped("");
    setProblem(null);
    setAgain(false);
    if (useOpenForm.getState().id === id) useOpenForm.setState({ id: null });
  };
  // open only while it's the one open on the page: another opening closes
  // this one (and it starts afresh when opened again)
  const shown = open && openId === id;

  if (!shown)
    return (
      <div className="flex flex-col gap-1">
        <button
          type="button"
          ref={(el) => {
            if (el && refocus.current) {
              refocus.current = false;
              el.focus();
            }
          }}
          data-action={action}
          className={danger ? `${DESTROY} self-start` : "btn self-start"}
          onClick={() => {
            // afresh: nothing left from a time it was closed by another
            setReason("");
            setTyped("");
            setProblem(null);
            setAgain(false);
            onCancel?.();
            setSaid(null);
            setOpen(true);
            useOpenForm.setState({ id });
          }}
        >
          {label}
        </button>
        <p role="status" className={styles.note}>
          {said ?? ""}
        </p>
      </div>
    );

  const confirmed =
    !confirm || typed.trim().toLowerCase() === confirm.toLowerCase();
  const send = async () => {
    setSending(true);
    setProblem(null);
    try {
      takeWritten();
      const answer = await run(reason.trim());
      const line = takeWritten();
      close();
      // said along the foot, with Undo when it can be (ChangeNote.tsx)
      sayDone({
        text:
          typeof done === "function"
            ? done(answer)
            : (done ?? `Done: ${label.toLowerCase()}.`),
        line: line?.undoable ? line.id : null,
        refresh: onUndone ?? onDone,
      });
      onDone?.();
    } catch (e) {
      setAgain(e instanceof SignInAgain);
      setProblem((e as Error).message);
      // (said under its button too, in case another form closed this one
      // while it was sending)
      setSaid(`Didn't go through: ${(e as Error).message}`);
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      className="flex w-full flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (confirmed) void send();
      }}
      // Esc: as Cancel
      onKeyDown={(e) => {
        if (e.key === "Escape" && !sending) {
          e.stopPropagation();
          close();
          onCancel?.();
        }
      }}
    >
      {children}
      <label className={form.field}>
        <span className={form.label}>Why? It goes in the log.</span>
        <input
          className={form.input}
          value={reason}
          maxLength={500}
          // (the form's own first field takes it, when it has fields)
          autoFocus={!children}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      {confirm && (
        <label className={form.field}>
          <span className={form.label}>
            Type <b>{confirm}</b> to confirm
          </span>
          <input
            className={form.input}
            value={typed}
            autoComplete="off"
            onChange={(e) => setTyped(e.target.value)}
          />
        </label>
      )}
      {summary && (
        <p className="bg-paper px-3 py-2 text-[0.9rem] text-ink">
          <b className="font-semibold">This will: </b>
          {summary}
        </p>
      )}
      {problem && (
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
      )}
      {/* half-written: leaving asks first */}
      <LeaveGuard dirty={reason.trim().length > 0 && !sending} />
      <div className="flex flex-wrap gap-2">
        {again ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              signInAgain().catch((e: Error) => setProblem(e.message))
            }
          >
            Sign in again
          </button>
        ) : (
          <button
            type="submit"
            className={danger ? DESTROY : ACTION}
            disabled={sending || reason.trim().length < 3 || !confirmed}
          >
            {sending ? (doing ?? "Saving…") : label}
          </button>
        )}
        <button
          type="button"
          className="btn"
          onClick={() => {
            close();
            onCancel?.();
          }}
        >
          Cancel
        </button>
      </div>
      {!again && reason.trim().length < 3 && (
        <p className={styles.note}>
          Give a reason (3 letters or more) to go on.
        </p>
      )}
      {!again && reason.trim().length >= 3 && !confirmed && (
        <p className={styles.note}>Type {confirm} above to go on.</p>
      )}
    </form>
  );
}

// Leaving the page with a change half-written: asked first, along the foot
// ("Leave it unsaved? Leave · Stay"). Only the open form has one (a router
// keeps one at a time), and closing the tab asks the browser's own way
function LeaveGuard({ dirty }: { dirty: boolean }) {
  const blocker = useBlocker(dirty);
  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);
  if (blocker.state !== "blocked") return null;
  return (
    <Toast onGone={() => blocker.reset()} shownMs={10 * 60_000}>
      <span>You were writing a change. Leave it unsaved?</span>
      <button
        type="button"
        className={toastAction}
        onClick={() => blocker.proceed()}
      >
        Leave
      </button>
      <button
        type="button"
        className={toastAction}
        onClick={() => blocker.reset()}
      >
        Stay
      </button>
    </Toast>
  );
}
