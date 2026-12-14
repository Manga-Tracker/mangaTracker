// A count for each of the last 30 days, as bars. Pointing at a day (or
// tapping it) names it and its number; otherwise the busiest day is named
import { useState } from "react";
import clsx from "clsx";
import { statsStyles as styles } from "./statsStyles";
import { shortDay } from "./statsText";

type Props = { title: string; days: { day: string; count: number }[] };

export default function DayBars({ title, days }: Props) {
  const [pointed, setPointed] = useState<string | null>(null);
  const most = Math.max(1, ...days.map((one) => one.count));
  const busiest = days.reduce((a, b) => (b.count > a.count ? b : a));
  const said = days.find((one) => one.day === pointed);
  const named = days.filter((one) => one.count > 0);

  return (
    <section className={styles.panel}>
      <div className={styles.chartHead}>
        <h2 className={styles.title}>{title}</h2>
        <span className={styles.chartSaid}>
          {said
            ? `${shortDay(said.day)}: ${said.count}`
            : `most: ${busiest.count}`}
        </span>
      </div>
      <div
        role="img"
        aria-label={
          named.length
            ? named
                .map((one) => `${shortDay(one.day)}: ${one.count}`)
                .join(", ")
            : "None in the last 30 days"
        }
        className={styles.bars}
        onPointerLeave={() => setPointed(null)}
      >
        {days.map((one) => (
          <div
            key={one.day}
            className={styles.barColumn}
            onPointerEnter={() => setPointed(one.day)}
            onPointerDown={() => setPointed(one.day)}
          >
            <div
              className={clsx(
                styles.bar,
                said && said !== one && styles.barOther,
              )}
              style={{ height: `${(one.count / most) * 100}%` }}
            />
          </div>
        ))}
      </div>
      <div className={styles.ends}>
        <span>{shortDay(days[0]!.day)}</span>
        <span>today</span>
      </div>
    </section>
  );
}
