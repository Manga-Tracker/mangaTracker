// A change made from the owner area: asks why (the reason goes in the log),
// then sends it, and says when it's done. One the server wants a recent
// sign-in for offers to sign in again, and comes back to this page after.
// `confirm`: a word to type before it goes (a reader's username, before
// deleting them), so the wrong page or a slip of the mouse can't do it
import { useState, type ReactNode } from "react";
import { SignInAgain } from "../../lib/owner";
import { formStyles as form } from "../../styles/form";
import { ownerStyles as styles } from "./ownerStyles";
import { useSignInAgain } from "./useSignInAgain";

export default function Reasoned({
  label,
  doing,
  run,
  danger = false,
  confirm,
  done = "Done.",
  onDone,
  onCancel,
  children,
}: {
  // the button's words: "Undo", "Give role"
  label: string;
  doing?: string;
  run: (reason: string) => Promise<unknown>;
  danger?: boolean;
  confirm?: string;
  // said once it has gone
  done?: string;
  onDone?: () => void;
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

  const close = () => {
    setOpen(false);
    setReason("");
    setTyped("");
    setProblem(null);
    setAgain(false);
  };

  if (!open)
    return (
      <div className="flex flex-col gap-1">
        <button
          type="button"
          className={
            danger
              ? "btn self-start border-accent text-accent-ink"
              : "btn self-start"
          }
          onClick={() => {
            setSaid(null);
            setOpen(true);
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
      await run(reason.trim());
      close();
      setSaid(done);
      onDone?.();
    } catch (e) {
      setAgain(e instanceof SignInAgain);
      setProblem((e as Error).message);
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
      {problem && (
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
      )}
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
            className={danger ? "btn btn-danger" : "btn btn-primary"}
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
    </form>
  );
}
