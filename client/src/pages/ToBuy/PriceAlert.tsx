// A To buy volume's price alert: the price they want to be told at (an
// alert on their phone and a line in the weekly email when a copy is at or
// under it: server push/pushRules.ts targetHits). A chip that says it, and
// a small form to set, change or take it off. A free account watches so
// many; the server says so in its own words when it's full
import { useEffect, useId, useRef, useState } from "react";
import clsx from "clsx";
import { formatCents } from "../../lib/prices";
import { saveToBuyAlert, type ToBuyItem } from "../../lib/toBuy";
import { useToBuy } from "../../store/toBuy";
import { centsOf } from "./centsOf";

// the cheapest copy now, new or used
const bestOf = (item: ToBuyItem) =>
  [item.new, item.used]
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .sort((a, b) => a.cents - b.cents)[0] ?? null;

const styles = {
  chip: "tap inline-flex min-h-8 items-center gap-1 self-start border-[1.5px] px-2.5 text-[0.82rem] font-medium",
  chipOff: "border-line-soft text-ink-soft hover:border-line hover:text-ink",
  chipOn: "border-line bg-paper-2 text-ink",
  form: "flex flex-wrap items-end gap-x-3 gap-y-2 border-[1.5px] border-line-soft bg-paper-2 p-3",
  label: "flex flex-col gap-1 text-[0.85rem] text-ink-soft",
  input:
    "h-[38px] w-28 border-[1.5px] border-line bg-card px-2 font-mono text-[0.95rem] text-ink tabular-nums",
  quiet:
    "tap inline-flex h-[38px] items-center text-[0.88rem] text-ink-soft underline decoration-line-soft underline-offset-3 hover:text-ink hover:decoration-accent disabled:opacity-50",
  problem: "basis-full text-[0.88rem] text-ink-soft",
};

export default function PriceAlert({
  item,
  name,
  startOpen = false,
  onDone,
}: {
  item: ToBuyItem;
  // "Vagabond, Vol. 12", for what it says when saved
  name: string;
  // opened at once (from "Tell me when it's cheaper" on a price page)
  startOpen?: boolean;
  // what was saved, in words, or null when nothing changed
  onDone?: (said: string | null) => void;
}) {
  const load = useToBuy((s) => s.load);
  const [open, setOpen] = useState(startOpen);
  const [text, setText] = useState(
    item.alertCents ? (item.alertCents / 100).toFixed(2) : "",
  );
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const chip = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  const best = bestOf(item);
  const met =
    item.alertCents != null && best != null && best.cents <= item.alertCents;
  const close = (said: string | null) => {
    setOpen(false);
    setProblem("");
    // what was typed and not saved is let go
    if (!said)
      setText(item.alertCents ? (item.alertCents / 100).toFixed(2) : "");
    onDone?.(said);
    // back to the chip that opened it; opened at the top of the page, that
    // one is gone, so to the same volume's chip in the list
    // (which appears a moment later, once the top one has gone)
    const focusChip = (tries: number) => {
      // opened at the top: its own chip goes with it, so the list's one
      const target = startOpen
        ? [
            ...document.querySelectorAll<HTMLButtonElement>(
              `[data-alert-chip="${item.isbn13}"]`,
            ),
          ].find((el) => el !== chip.current)
        : chip.current;
      if (target) target.focus();
      else if (tries > 0) setTimeout(() => focusChip(tries - 1), 50);
      // on another page of the list: the page's heading, so focus isn't lost
      else {
        const heading = document.querySelector<HTMLElement>("main h1, h1");
        if (heading) {
          if (!heading.hasAttribute("tabindex"))
            heading.setAttribute("tabindex", "-1");
          heading.focus();
        }
      }
    };
    requestAnimationFrame(() => focusChip(5));
  };
  const save = async (cents: number | null) => {
    setSaving(true);
    setProblem("");
    try {
      await saveToBuyAlert(item.isbn13, cents);
      await load();
      close(
        cents == null
          ? `No price alert for ${name} now.`
          : `You'll be told when ${name} is ${formatCents(cents)} or less.`,
      );
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (!open)
    return (
      <button
        ref={chip}
        type="button"
        data-alert-chip={item.isbn13}
        className={clsx(
          styles.chip,
          item.alertCents ? styles.chipOn : styles.chipOff,
        )}
        aria-label={
          item.alertCents
            ? `Price alert under ${formatCents(item.alertCents)}. Change it`
            : `Set a price alert for ${name}`
        }
        onClick={() => setOpen(true)}
      >
        {item.alertCents ? (
          <>
            <svg
              aria-hidden
              viewBox="0 0 16 16"
              className="size-3.5 fill-none stroke-current stroke-[1.6]"
            >
              <path d="M4 11V7a4 4 0 0 1 8 0v4l1 1.5H3L4 11Z M6.5 14h3" />
            </svg>
            {met
              ? `Under ${formatCents(item.alertCents)} now`
              : `Alert under ${formatCents(item.alertCents)}`}
          </>
        ) : (
          "+ Price alert"
        )}
      </button>
    );

  const cents = centsOf(text);
  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        if (cents != null) void save(cents);
        else setProblem("Type a price, like 9.99.");
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") close(null);
      }}
    >
      <label className={styles.label} htmlFor={id}>
        Tell me when it's at or under
        <input
          ref={input}
          id={id}
          className={styles.input}
          inputMode="decimal"
          autoComplete="off"
          placeholder={best ? (best.cents / 100 - 1).toFixed(2) : "9.99"}
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-describedby={`${id}-how`}
        />
      </label>
      <button
        type="submit"
        className="btn btn-primary btn-sm h-[38px]"
        disabled={saving}
      >
        {saving ? "Saving…" : "Save"}
      </button>
      {item.alertCents != null && (
        <button
          type="button"
          className={styles.quiet}
          disabled={saving}
          onClick={() => void save(null)}
        >
          Remove alert
        </button>
      )}
      <button
        type="button"
        className={styles.quiet}
        disabled={saving}
        onClick={() => close(null)}
      >
        Cancel
      </button>
      <p id={`${id}-how`} className={styles.problem}>
        {best
          ? `Cheapest now: ${formatCents(best.cents)}. `
          : "No price on file yet. "}
        We'll tell you by alert or in your weekly email, whichever you have on.
      </p>
      {problem && (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      )}
    </form>
  );
}
