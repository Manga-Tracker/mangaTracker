// The scanner's answer for the book just scanned, under the camera: big
// enough to read at arm's length in a shop, then what can be done about it;
// and the books scanned before it, each a line. The words are lib/scanRows.ts
import { fitTitle, unbroken } from "../../lib/bookWords";
import { TONES, type Tone } from "../../lib/scanLook";
import type { Action, Said, ScanRow } from "../../lib/scanRows";
import { scanStyles as styles } from "./styles";

const LABELS: Record<Exclude<Action, "fix">, string> = {
  add: "Add to shelf",
  toBuy: "To buy",
  undo: "Undo",
  which: "Say which volumes",
  retry: "Try again",
  byTitle: "Add it yourself",
};
// the same in the list, where the book's name takes the room
const SHORT: Partial<Record<Action, string>> = {
  add: "Add",
  undo: "Undo",
  which: "Say which",
  retry: "Try again",
  byTitle: "Add it yourself",
};
// letters of a name that fit its two lines
const ROW_FITS = 52;
const NAME_FITS = 64;

export function ScanTitle({
  tone,
  title,
  line,
  name,
  named = true,
}: {
  tone: Tone;
  title: string;
  line: string;
  // the book: shown here when the camera's bar isn't there to name it, and
  // always said by a screen reader
  name?: string;
  named?: boolean;
}) {
  return (
    <p className={`m-0 ${styles.said}`} role="status">
      {name && (
        <span className={named ? styles.saidName : "sr-only"}>
          {unbroken(fitTitle(name, NAME_FITS))}
        </span>
      )}
      <b className={styles.saidTitle} style={{ color: TONES[tone] }}>
        {title}
      </b>
      <span className={styles.saidLine}>{unbroken(line)}</span>
    </p>
  );
}

export default function ScanAnswer({
  row,
  said,
  named,
  onAction,
}: {
  row: ScanRow;
  // null while it's being looked up
  said: Said | null;
  named: boolean;
  onAction: (action: Action) => void;
}) {
  if (!said)
    return <ScanTitle tone="new" title="Checking…" line={`ISBN ${row.isbn}`} />;
  const buttons = said.actions.filter((a) => a !== "fix");
  return (
    <div className={styles.answer}>
      <ScanTitle
        tone={said.tone}
        title={said.title}
        line={said.line}
        name={said.name}
        named={named}
      />
      {row.problem && (
        <p className={styles.problem} role="alert">
          {row.problem}
        </p>
      )}
      {buttons.length > 0 && (
        <div className={styles.buttons}>
          {buttons.map((action) => (
            <button
              key={action}
              type="button"
              // taking back, and buying later, sit behind the thing to do
              className={`${styles.button} ${action === "undo" || action === "toBuy" ? "" : "btn-primary"}`}
              disabled={Boolean(row.busy)}
              onClick={() => onAction(action)}
            >
              {action === "add" && row.busy === "shelf"
                ? "Adding…"
                : action === "toBuy" && row.busy === "toBuy"
                  ? "Saving…"
                  : LABELS[action]}
            </button>
          ))}
        </div>
      )}
      {said.actions.includes("fix") && !row.busy && (
        <button
          type="button"
          className={styles.fix}
          onClick={() => onAction("fix")}
        >
          Not right? Fix it
        </button>
      )}
    </div>
  );
}

export function ScanListRow({
  row,
  said,
  onAction,
}: {
  row: ScanRow;
  said: Said | null;
  onAction: (action: Action) => void;
}) {
  const actions: [Action, string][] = (said?.actions ?? []).flatMap((a) =>
    SHORT[a] ? [[a, SHORT[a]] as [Action, string]] : [],
  );
  // what's on the shelf can be put right here too; a check only where it's
  // on show, above
  if (row.result && said?.actions.includes("fix"))
    actions.push(["fix", "Edit"]);
  const tone =
    row.problem || said?.tone === "bad"
      ? TONES.bad
      : said?.tone === "added"
        ? TONES.added
        : undefined;
  return (
    <li className={styles.row}>
      <span className="min-w-0">
        <b className={styles.rowTitle}>
          {said ? unbroken(fitTitle(said.name, ROW_FITS)) : row.isbn}
        </b>
        <small className={styles.rowNote} style={{ color: tone }}>
          {row.busy
            ? "Saving…"
            : (row.problem ?? (said ? unbroken(said.note) : "Looking it up…"))}
        </small>
      </span>
      {actions.length > 0 && !row.busy && (
        <span className={styles.rowActions}>
          {actions.map(([action, label]) => (
            <button
              key={action}
              type="button"
              className={styles.link}
              aria-label={`${label}, ${said?.name}`}
              onClick={() => onAction(action)}
            >
              {label}
            </button>
          ))}
        </span>
      )}
    </li>
  );
}
