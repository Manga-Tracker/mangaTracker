// Every reader, on the owner's stats page: narrowed to the new, the active
// or those gone quiet, and put in order by any column
import { useState } from "react";
import clsx from "clsx";
import type { Reader } from "../../lib/stats";
import { ownerStyles as owner } from "./ownerStyles";
import { statsStyles as styles } from "./statsStyles";
import { count, daysAgo, daysBetween, shortDay } from "./statsText";

// a week, as the numbers at the top count it: today and the 6 days before
const WEEK = 7;
const QUIET_AFTER = 14;

const FILTERS = [
  { name: "All", keeps: () => true },
  {
    name: "New this week",
    keeps: (one: Reader, today: string) =>
      !one.joinedEarlier && daysBetween(one.joined, today) < WEEK,
  },
  {
    name: "Active this week",
    keeps: (one: Reader, today: string) =>
      one.lastActive !== null && daysBetween(one.lastActive, today) < WEEK,
  },
  {
    name: "Gone quiet",
    keeps: (one: Reader, today: string) =>
      daysBetween(one.lastActive ?? one.joined, today) >= QUIET_AFTER,
  },
];

const FIGURES = [
  { by: "activeDays", name: "Active days" },
  { by: "changes", name: "Changes" },
  { by: "series", name: "Series" },
  { by: "books", name: "Books" },
  { by: "bought", name: "Bought" },
  { by: "toBuy", name: "To buy" },
  { by: "reviews", name: "Reviews" },
] as const;
type SortBy = "lastActive" | "joined" | (typeof FIGURES)[number]["by"];

// most, or latest, first; the server's order (last active) settles a tie
const inOrder = (readers: Reader[], by: SortBy) =>
  [...readers].sort((a, b) => {
    const [x, y] = [a[by] ?? "", b[by] ?? ""];
    if (x === y) return 0;
    return x < y ? 1 : -1;
  });

type Props = { readers: Reader[]; today: string };

export default function Readers({ readers, today }: Props) {
  const [filter, setFilter] = useState(FILTERS[0]!);
  const [sortBy, setSortBy] = useState<SortBy>("lastActive");
  // the owner is listed with everyone, but counted nowhere on the page
  const others = readers.filter((one) => !one.isOwner);
  const shown = inOrder(
    (filter === FILTERS[0] ? readers : others).filter((one) =>
      filter.keeps(one, today),
    ),
    sortBy,
  );

  const head = (by: SortBy, name: string, className?: string) => (
    <th
      key={by}
      scope="col"
      className={className}
      aria-sort={sortBy === by ? "descending" : undefined}
    >
      <button
        type="button"
        className={clsx(styles.sort, sortBy === by && styles.sorted)}
        onClick={() => setSortBy(by)}
      >
        {name}
      </button>
    </th>
  );

  return (
    <section className={styles.panel}>
      <h2 className={styles.title}>Readers</h2>
      <div className={owner.choices} role="group" aria-label="Show">
        {FILTERS.map((one) => (
          <button
            key={one.name}
            type="button"
            aria-pressed={filter === one}
            className={clsx(
              owner.choice,
              filter === one ? owner.choiceOn : owner.choiceOff,
            )}
            onClick={() => setFilter(one)}
          >
            {one.name} {count(others.filter((r) => one.keeps(r, today)).length)}
          </button>
        ))}
      </div>
      <p className={styles.note}>
        Tap a heading to sort. Active days and changes are from the last 30
        days; gone quiet is {QUIET_AFTER} days or more.
      </p>
      {shown.length === 0 ? (
        <p>Nobody right now.</p>
      ) : (
        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Name</th>
                {head("lastActive", "Last active")}
                {head("joined", "Joined")}
                {FIGURES.map((one) =>
                  head(one.by, one.name, styles.figureHead),
                )}
              </tr>
            </thead>
            <tbody>
              {shown.map((one) => (
                <tr key={one.id}>
                  <td className={styles.name}>
                    {one.name}
                    {one.isOwner && <span className={styles.you}>You</span>}
                  </td>
                  <td>
                    {one.lastActive ? (
                      daysAgo(one.lastActive, today)
                    ) : (
                      <span className={styles.none}>not seen</span>
                    )}
                  </td>
                  <td>
                    {one.joinedEarlier && "by "}
                    {shortDay(one.joined)}
                  </td>
                  {FIGURES.map(({ by }) => (
                    <td
                      key={by}
                      className={clsx(styles.figure, !one[by] && styles.none)}
                    >
                      {count(one[by])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
