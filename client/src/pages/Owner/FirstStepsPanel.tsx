// On the owner's Stats: how far new readers got towards their first series,
// and how many who reached each step went on to add one (server
// src/stats/firstSteps.ts)
import { useEffect, useState } from "react";
import type { FirstStep } from "../../lib/firstSteps";
import { getFirstSteps, type FirstSteps } from "../../lib/stats";
import { statsStyles as styles } from "./statsStyles";
import { count, shortDay } from "./statsText";

const STEP_WORDS: Record<FirstStep, string> = {
  shelf: "Saw the empty shelf",
  add: "Opened Add by name",
  searched: "Searched for a title",
  nothing: "Searched and found nothing",
  picked: "Got to the details form",
  scanner: "Opened the scanner",
  nocamera: "Had no camera to scan with",
  scanned: "Scanned or typed an ISBN",
  import: "Opened Import",
};

export default function FirstStepsPanel() {
  const [got, setGot] = useState<FirstSteps | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    getFirstSteps(controller.signal).then(setGot, () => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, []);
  if (!got && !failed)
    return <div className="skeleton h-40" aria-busy="true" />;
  const silent = got ? got.joined - got.followed : 0;
  return (
    <section className={styles.panel} aria-labelledby="first-steps-title">
      <h2 id="first-steps-title" className={styles.title}>
        Getting to a first series
      </h2>
      {!got ? (
        <p className={styles.note} role="alert">
          This didn&apos;t load. Refresh to try again.
        </p>
      ) : !got.since || !got.joined ? (
        <p className={styles.note}>
          Nobody new yet. It fills in as people join.
        </p>
      ) : (
        <>
          <p className={styles.note}>
            {count(got.added)} of {count(got.followed)} new people added a
            series. Joined since {shortDay(got.since)}.
          </p>
          <ul className={styles.rows}>
            {got.steps
              .filter((s) => s.people > 0)
              .map(({ step, people, added }) => (
                <li key={step}>
                  <div className={styles.row}>
                    <span>{STEP_WORDS[step]}</span>
                    <span className={styles.rowValue}>
                      {count(people)} · {count(added)} added
                    </span>
                  </div>
                  <div className={styles.track}>
                    <div
                      className={styles.fill}
                      style={{ width: `${(people / got.followed) * 100}%` }}
                    />
                  </div>
                </li>
              ))}
          </ul>
        </>
      )}
      {silent > 0 && (
        <p className={styles.note}>
          {count(silent)} more joined with no step recorded, as older versions
          of the app record none. {count(got!.silentAdded)} of them added a
          series.
        </p>
      )}
    </section>
  );
}
