// A To buy volume's price alert, in a dialog: the price they want to be told
// at (an alert on their phone or browser when a copy is at or under it: server push/pushRules.ts targetHits). Set, changed or
// taken off; opened from its chip on To buy (PriceAlert.tsx) and from "Tell
// me when it's cheaper" on a volume's price page (components/toBuy/
// ToBuyButton.tsx). The same native dialog as "Clear your To buy list?"
// (ClearListModal): its own focus trap, Escape and backdrop. A free account
// watches so many; the server says so in its own words when it's full
import { useEffect, useId, useRef, useState } from "react";
import { formatCents } from "../../lib/prices";
import { saveToBuyAlert } from "../../lib/toBuy";
import { useToBuy } from "../../store/toBuy";
import { homeStyles as styles } from "../Home/styles";
import { centsOf } from "./centsOf";

type Props = {
  isbn13: string;
  // "Vagabond, Vol. 12"
  name: string;
  // the price they named before, if any
  alertCents: number | null;
  // the cheapest copy on file now, new or used
  bestCents: number | null;
  // what was saved, in words, or null when nothing changed
  onClose: (said: string | null) => void;
};

export default function PriceAlertModal({
  isbn13,
  name,
  alertCents,
  bestCents,
  onClose,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const said = useRef<string | null>(null);
  const load = useToBuy((s) => s.load);
  const [text, setText] = useState(
    alertCents ? (alertCents / 100).toFixed(2) : "",
  );
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const id = useId();

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
    input.current?.focus();
  }, []);

  const save = async (cents: number | null) => {
    setSaving(true);
    setProblem("");
    try {
      await saveToBuyAlert(isbn13, cents);
      await load();
      said.current =
        cents == null
          ? `No price alert for ${name} now.`
          : `Price alert set: we'll tell you when ${name} is ${formatCents(cents)} or less.`;
      dialog.current?.close();
    } catch (e) {
      setProblem((e as Error).message);
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      className={`${styles.confirm} app-dialog`}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-body`}
      onClose={() => onClose(said.current)}
      onCancel={(e) => {
        // not while it's saving: the page has to hear how it went
        if (saving) e.preventDefault();
      }}
      onClick={(e) => {
        if (e.target === dialog.current && !saving) dialog.current.close();
      }}
    >
      <form
        className={styles.confirmBox}
        onSubmit={(e) => {
          e.preventDefault();
          const cents = centsOf(text);
          if (cents != null) void save(cents);
          else setProblem("Type a price, like 9.99.");
        }}
      >
        <h2 id={`${id}-title`} className={styles.confirmTitle}>
          Price alert
        </h2>
        <div className="flex flex-col gap-4">
          <p id={`${id}-body`} className="flex flex-col gap-0.5">
            <span className="font-semibold text-ink">{name}</span>
            <span className="text-[0.88rem] text-ink-soft">
              {bestCents != null
                ? `Cheapest now: ${formatCents(bestCents)}`
                : "No price on file yet"}
            </span>
          </p>
          <label className="flex flex-col gap-1.5 text-[0.9rem] font-medium text-ink">
            Tell me when it&apos;s at or under
            <span className="flex items-center gap-1.5">
              <span aria-hidden className="font-mono text-[1.05rem] text-ink">
                $
              </span>
              <input
                ref={input}
                className="h-11 w-36 border-[1.5px] border-line bg-card px-2.5 font-mono text-[1.05rem] text-ink tabular-nums"
                inputMode="decimal"
                autoComplete="off"
                placeholder={
                  bestCents != null && bestCents > 100
                    ? (bestCents / 100 - 1).toFixed(2)
                    : "9.99"
                }
                value={text}
                onChange={(e) => setText(e.target.value)}
                aria-invalid={Boolean(problem) || undefined}
              />
            </span>
          </label>
          <p className="text-[0.82rem] text-ink-soft">
            We&apos;ll alert you when a store has it at or under this price, new
            or used. Alerts come in the app, or in this browser once
            they&apos;re on in Settings, New releases.
          </p>
        </div>
        {problem && (
          <p className={styles.confirmError} role="alert">
            {problem}
          </p>
        )}
        <div className={styles.confirmActions}>
          {alertCents != null ? (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={saving}
              onClick={() => void save(null)}
            >
              Remove alert
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={saving}
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </button>
          )}
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? "Saving…" : "Save alert"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
