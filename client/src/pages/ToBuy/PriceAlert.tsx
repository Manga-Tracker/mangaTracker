// A To buy volume's price alert, as a chip on its row: "+ Price alert", or
// the price they named ("Alert under $8.99", "Under $8.99 now" once a copy
// is). It opens the price alert (PriceAlertDialog): the form in the app,
// a pointer to the app on the website
import { useRef, useState } from "react";
import clsx from "clsx";
import { formatCents } from "../../lib/prices";
import type { ToBuyItem } from "../../lib/toBuy";
import PriceAlertDialog from "./PriceAlertDialog";
import { bestCentsOf } from "./centsOf";

const styles = {
  chip: "tap inline-flex min-h-8 items-center gap-1 self-start border-[1.5px] px-2.5 text-[0.82rem] font-medium",
  chipOff: "border-line-soft text-ink-soft hover:border-line hover:text-ink",
  chipOn: "border-line bg-paper-2 text-ink",
};

export default function PriceAlert({
  item,
  name,
  startOpen = false,
  onDone,
}: {
  item: ToBuyItem;
  // "Vagabond, Vol. 12", for the dialog and what it says when saved
  name: string;
  // opened at once (a "?alert=" link)
  startOpen?: boolean;
  // what was saved, in words, or null when nothing changed
  onDone?: (said: string | null) => void;
}) {
  const [open, setOpen] = useState(startOpen);
  const chip = useRef<HTMLButtonElement>(null);
  const best = bestCentsOf(item);
  const met =
    item.alertCents != null && best != null && best <= item.alertCents;

  return (
    <>
      <button
        ref={chip}
        type="button"
        className={clsx(
          styles.chip,
          item.alertCents ? styles.chipOn : styles.chipOff,
        )}
        aria-haspopup="dialog"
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
      {open && (
        <PriceAlertDialog
          isbn13={item.isbn13}
          name={name}
          alertCents={item.alertCents ?? null}
          bestCents={best}
          onClose={(said) => {
            setOpen(false);
            onDone?.(said);
            // back to the chip that opened it
            requestAnimationFrame(() => chip.current?.focus());
          }}
        />
      )}
    </>
  );
}
