// A change made from the owner area: asks why (the reason goes in the log),
// then sends it. One the server wants a recent sign-in for offers to sign
// in again, and comes back to this page afterwards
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
  onDone,
  children,
}: {
  // the button's words: "Undo", "Give role"
  label: string;
  doing?: string;
  run: (reason: string) => Promise<unknown>;
  danger?: boolean;
  onDone?: () => void;
  // fields of its own, above the reason
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [again, setAgain] = useState(false);
  const signInAgain = useSignInAgain();

  if (!open)
    return (
      <button
        type="button"
        className={danger ? "btn border-accent text-accent-ink" : "btn"}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
    );

  const send = async () => {
    setSending(true);
    setProblem(null);
    try {
      await run(reason.trim());
      setOpen(false);
      setReason("");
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
        void send();
      }}
    >
      {children}
      <label className={form.field}>
        <span className={form.label}>Why? It goes in the log.</span>
        <input
          className={form.input}
          value={reason}
          maxLength={500}
          autoFocus
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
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
            onClick={() => void signInAgain()}
          >
            Sign in again
          </button>
        ) : (
          <button
            type="submit"
            className={danger ? "btn btn-danger" : "btn btn-primary"}
            disabled={sending || reason.trim().length < 3}
          >
            {sending ? (doing ?? "Saving…") : label}
          </button>
        )}
        <button
          type="button"
          className="btn"
          onClick={() => {
            setOpen(false);
            setProblem(null);
            setAgain(false);
          }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
