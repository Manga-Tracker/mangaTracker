// /owner/log  Every change made from the owner area, newest first: who made
// it, to whom or what, why, and what was there before and after. A change
// that can be undone is undone from here, with a reason of its own. (Who
// helps run the site is in Settings: Team.tsx)
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { usePrivatePage } from "../../lib/seo";
import {
  actionName,
  getLog,
  reaches,
  undoLogLine,
  type LogLine,
} from "../../lib/owner";
import { formStyles as form } from "../../styles/form";
import { pricesStyles } from "../Prices/styles";
import { useOwnerMe } from "../../store/ownerWaiting";
import { ownerStyles as styles } from "./ownerStyles";
import Reasoned from "./Reasoned";

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

// a key as words: "suspendedUntil" -> "suspended until", "isbn13" stays
const words = (key: string) =>
  key.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
// an instant as a day and time on the owner's clock, a day alone as a day
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
function valueText(value: string) {
  if (ISO_INSTANT.test(value) && !Number.isNaN(Date.parse(value)))
    return new Date(value).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  if (ISO_DAY.test(value))
    return new Date(`${value}T12:00:00`).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  return value;
}

// a before or after, in words: { suspendedUntil: "2027-01-06T…" } ->
// suspended until: Jan 6, 2027, 11:59 PM
function shown(value: unknown, depth = 0): string {
  if (value === null || value === undefined) return depth ? "none" : "—";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "string") return valueText(value);
  if (typeof value !== "object") return String(value);
  if (Array.isArray(value))
    return value.length
      ? value.map((v) => shown(v, depth + 1)).join(", ")
      : "none";
  const inner = Object.entries(value as Record<string, unknown>)
    .map(([k, v]) => `${words(k)}: ${shown(v, depth + 1)}`)
    .join(", ");
  return depth ? `(${inner})` : inner;
}

function Line({ line, onUndone }: { line: LogLine; onUndone: () => void }) {
  const me = useOwnerMe((s) => s.me);
  return (
    <li className={styles.item}>
      <div className={styles.meta}>
        <b>{actionName(line.action)}</b>
        {line.targetName && (
          <Link
            className={styles.link}
            to={`/owner/log?userId=${line.targetUserId}`}
          >
            {line.targetName}
          </Link>
        )}
        {line.target && <span>{line.target}</span>}
        <span className={styles.when}>{when(line.at)}</span>
        <span>by {line.actor}</span>
        {line.undoneAt && (
          <span className={styles.chip}>
            Undone by {line.undoneBy}, {when(line.undoneAt)}
          </span>
        )}
      </div>
      <p className={styles.text}>“{line.reason}”</p>
      <p className={styles.note}>
        Before: {shown(line.before)} · After: {shown(line.after)}
      </p>
      {line.canUndo && reaches(me?.role, "owner") && (
        <div className={styles.actions}>
          <Reasoned
            label="Undo"
            doing="Undoing…"
            run={(reason) => undoLogLine(line.id, reason)}
            onDone={onUndone}
          />
        </div>
      )}
    </li>
  );
}

export default function Log() {
  usePrivatePage("Log");
  const [params, setParams] = useSearchParams();
  const userId = Number(params.get("userId")) || undefined;
  const [q, setQ] = useState(params.get("q") ?? "");
  const [lines, setLines] = useState<LogLine[] | null>(null);
  const [more, setMore] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const asked = params.get("q") ?? undefined;
  const [loadingMore, setLoadingMore] = useState(false);
  // which ask is the latest: an older one's answer (a search changed while
  // "Show older" was loading) is dropped
  const latest = useRef(0);
  // a page of the log; `before`: the last line already shown. A line
  // already shown isn't added twice
  const ask = useCallback(
    (before?: string) => {
      if (before) setLoadingMore(true);
      const mine = ++latest.current;
      return getLog({ before, userId, q: asked })
        .then(
          (page) => {
            if (mine !== latest.current) return;
            setLines((had) => {
              if (!before) return page.lines;
              const shown = new Set((had ?? []).map((l) => l.id));
              return [
                ...(had ?? []),
                ...page.lines.filter((l) => !shown.has(l.id)),
              ];
            });
            setMore(page.more);
            setProblem(null);
          },
          (e: Error) => setProblem(e.message),
        )
        .finally(() => setLoadingMore(false));
    },
    [userId, asked],
  );

  useEffect(() => {
    const controller = new AbortController();
    getLog({ userId, q: asked }, controller.signal)
      .then((page) => {
        setLines(page.lines);
        setMore(page.more);
        setProblem(null);
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setProblem(e.message);
      });
    return () => controller.abort();
  }, [userId, asked]);
  const load = (before?: string) => void ask(before);

  return (
    <div className="fade-in grid grid-cols-[1fr_18rem] items-start gap-5 upto-720:grid-cols-1">
      <div className={styles.page}>
        <h1 className={`${pricesStyles.sectionTitle} self-start`}>Log</h1>
        <p className={styles.sub}>
          Every change made from the owner area. Lines are never edited or
          deleted.
        </p>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const next = new URLSearchParams(params);
            if (q.trim()) next.set("q", q.trim());
            else next.delete("q");
            setParams(next);
          }}
        >
          <input
            className={form.input}
            value={q}
            placeholder="Find by action, reason or who made it"
            onChange={(e) => setQ(e.target.value)}
            aria-label="Find in the log"
          />
          <button type="submit" className="btn">
            Find
          </button>
        </form>
        {userId && (
          <p className={styles.note}>
            One reader's changes only.{" "}
            <Link className={styles.link} to="/owner/log">
              Show all
            </Link>
          </p>
        )}
        {problem && (
          <p role="alert" className={styles.problem}>
            {problem}
          </p>
        )}
        {!lines && !problem && (
          <div className="skeleton h-40" aria-busy="true" />
        )}
        {lines?.length === 0 && (
          <p className={styles.sub}>Nothing yet. Changes you make show here.</p>
        )}
        {lines && lines.length > 0 && (
          <ul className={styles.list}>
            {lines.map((line) => (
              <Line key={line.id} line={line} onUndone={() => load()} />
            ))}
          </ul>
        )}
        {more && lines && (
          <button
            type="button"
            className="btn self-start"
            disabled={loadingMore}
            onClick={() => load(lines.at(-1)!.id)}
          >
            {loadingMore ? "Loading…" : "Show older"}
          </button>
        )}
      </div>
    </div>
  );
}
