// What the emails and alerts brought, the last 30 days: the visits that came
// by one of their links, and the store links followed in those visits, for
// each kind (server src/stats/messageVisits.ts). Shown on Stats
import { useEffect, useState } from "react";
import { getMessageVisits, type MessageSource } from "../../lib/stats";
import { ownerStyles as styles } from "./ownerStyles";

// each source in words
const NAMES: Record<string, string> = {
  email: "Weekly email",
  "email-welcome": "Welcome email",
  "email-start": "Getting-started email (day 3)",
  "email-back": "While-you-were-away email",
  "email-owner": "Your own emails",
  "push-out": "Alert: a new volume is out",
  "push-soon": "Alert: coming soon or up for preorder",
  "push-drop": "Alert: cheaper than usual",
  "push-target": "Alert: at their price",
  "push-arrived": "Alert: a To buy volume is out",
  "push-today": "Alert: the day's alerts together",
  "push-news": "Your announcements",
};
const nameOf = (via: string) => NAMES[via] ?? via;

export default function MessageStats() {
  const [sources, setSources] = useState<MessageSource[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    getMessageVisits(controller.signal).then(
      (got) => setSources(got.sources),
      (e: Error) => {
        if (!controller.signal.aborted) setProblem(e.message);
      },
    );
    return () => controller.abort();
  }, []);

  return (
    <section className={styles.panel} aria-labelledby="messages-title">
      <h2 id="messages-title" className={styles.title}>
        From emails and alerts
      </h2>
      <p className={styles.note}>
        The last 30 days: visits that came by a link in an email or alert, and
        the store links followed in those visits. Website only for now: a tap
        that opens the phone app isn't counted yet, so alert rows read low.
      </p>
      {problem && (
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
      )}
      {!sources && !problem && (
        <div className="skeleton h-24" aria-busy="true" />
      )}
      {sources?.length === 0 && (
        <p className={styles.note}>No visits from emails or alerts yet.</p>
      )}
      {sources && sources.length > 0 && (
        <table className="w-full text-[0.92rem]">
          <thead>
            <tr className="text-left text-[0.78rem] text-muted uppercase">
              <th className="py-1 font-medium">From</th>
              <th className="py-1 text-right font-medium">Visits</th>
              <th className="py-1 text-right font-medium">Store clicks</th>
            </tr>
          </thead>
          <tbody>
            {sources.map((s) => (
              <tr key={s.via} className="border-t border-line-soft">
                <td className="py-1.5">{nameOf(s.via)}</td>
                <td className="py-1.5 text-right tabular-nums">{s.visits}</td>
                <td className="py-1.5 text-right tabular-nums">
                  {s.storeClicks}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
