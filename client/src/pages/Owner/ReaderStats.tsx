// The top of the owner's Stats: readers active in a day, a week and a
// month, how many of the month's come on a day, sign-ups, whether they
// come back in the weeks after joining, and the most shelved series
// (server src/owner/ownerStats.ts)
import { useEffect, useState } from "react";
import { getReaderStats, type ReaderStats as Numbers } from "../../lib/owner";
import { ownerStyles as owner } from "./ownerStyles";
import { statsStyles as styles } from "./statsStyles";

const shortDay = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });

export default function ReaderStats() {
  const [stats, setStats] = useState<Numbers | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    getReaderStats(controller.signal).then(setStats, () => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [tries]);
  if (failed)
    return (
      <p className={styles.note} role="alert">
        Readers&apos; numbers didn&apos;t load.{" "}
        <button
          type="button"
          className="underline"
          onClick={() => {
            setFailed(false);
            setTries((n) => n + 1);
          }}
        >
          Try again
        </button>
      </p>
    );
  if (!stats) return <div className="skeleton h-40" aria-busy="true" />;
  const most = Math.max(1, ...stats.shelved.map((s) => s.readers));
  return (
    <>
      <dl className={owner.numbers + " grid-cols-6! upto-720:grid-cols-2!"}>
        {[
          ["Readers today", stats.active.day],
          ["This week", stats.active.week],
          ["This month", stats.active.month],
          [
            "Come back daily",
            stats.stickiness === null ? "–" : `${stats.stickiness}%`,
          ],
          ["Sign-ups this week", stats.signups.week],
          ["Sign-ups, 30 days", stats.signups.month],
        ].map(([name, value]) => (
          <div key={name} className={owner.number}>
            <dt className={styles.note}>{name}</dt>
            <dd className="font-brand text-[1.8rem] leading-none tabular-nums">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <p className={styles.note}>
        &ldquo;Come back daily&rdquo;: today&apos;s readers as a share of the
        month&apos;s. Around 20% is healthy for an app like this.{" "}
        {stats.signups.month} signed up in the last 30 days.
      </p>
      <div className={styles.pair}>
        <section className={styles.panel} aria-labelledby="back-title">
          <h2 id="back-title" className={styles.title}>
            Do they come back?
          </h2>
          <p className={styles.note}>
            Readers by the week they joined, and the share who used the site in
            each week after.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-[0.86rem] tabular-nums">
              <thead>
                <tr className="text-left text-muted">
                  <th className="py-1 font-medium">Joined</th>
                  <th className="py-1 font-medium">Readers</th>
                  {Array.from({ length: 6 }, (_, k) => (
                    <th key={k} className="py-1 font-medium">
                      {k === 0 ? "Joined wk" : `Wk ${k}`}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {stats.cohorts.map((c) => (
                  <tr key={c.week} className="border-t border-line-soft">
                    <td className="py-1">{shortDay(c.week)}</td>
                    <td className="py-1">{c.size}</td>
                    {Array.from({ length: 6 }, (_, k) => (
                      <td key={k} className="py-1">
                        {c.back[k] == null ? "" : `${c.back[k]}%`}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className={styles.panel} aria-labelledby="shelved-title">
          <h2 id="shelved-title" className={styles.title}>
            Most shelved
          </h2>
          <ol className="flex flex-col gap-1.5">
            {stats.shelved.map((s) => (
              <li key={s.name} className="flex flex-col gap-0.5">
                <span className="flex justify-between gap-3 text-[0.9rem]">
                  <span className="min-w-0 truncate">{s.name}</span>
                  <span className="tabular-nums">{s.readers}</span>
                </span>
                <span
                  className="h-1.5 rounded-r-[3px] bg-accent"
                  style={{ width: `${(s.readers / most) * 100}%` }}
                />
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
