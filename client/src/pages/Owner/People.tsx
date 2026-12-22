// /owner/people  Every reader: found by name, email or share code, narrowed
// by what they've done (new, never started, reviewers...), and opened to
// their own page (Reader.tsx). Kept in the address, so a filter can be
// shared and Back comes back to it
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import clsx from "clsx";
import { usePrivatePage } from "../../lib/seo";
import {
  getPeople,
  type CameFromCount,
  PEOPLE_FILTERS,
  PEOPLE_SORTS,
  type PeopleFilter,
  type PeopleSort,
  type Person,
} from "../../lib/owner";
import { formStyles as form } from "../../styles/form";
import { pricesStyles } from "../Prices/styles";
import { ownerStyles as styles } from "./ownerStyles";

const SIGN_IN = { google: "Google", apple: "Apple", password: "Password" };

const shortDay = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });

// trouble or a role: suspended, deleting, on the team (the plan has its own
// column, so a column never mixes the two)
function standing(p: Person) {
  if (p.deletingAt) return <span className={styles.chipHot}>Deleting</span>;
  if (p.suspendedUntil && new Date(p.suspendedUntil) > new Date())
    return <span className={styles.chipHot}>Suspended</span>;
  if (p.role)
    return (
      <span className={styles.chipTeam}>
        {p.role === "owner" ? "Owner" : p.role}
      </span>
    );
  return <span className="text-muted">—</span>;
}
function plan(p: Person) {
  if (
    p.plan === "collector" &&
    p.premiumUntil &&
    new Date(p.premiumUntil) > new Date()
  )
    return <span className={styles.chip}>Premium</span>;
  return (
    <span className={styles.chip}>{p.plan === "early" ? "Early" : "Free"}</span>
  );
}

// the filters most looked for; the rest fold under "More filters" (one in
// use always shows)
const MAIN_FILTERS: readonly PeopleFilter[] = [
  "all",
  "new",
  "active",
  "reviewers",
  "suspended",
];

export default function People() {
  usePrivatePage("People");
  const [moreFilters, setMoreFilters] = useState(false);
  const [params, setParams] = useSearchParams();
  const filter = (params.get("filter") ?? "all") as PeopleFilter;
  const sort = (params.get("sort") ?? "newest") as PeopleSort;
  const q = params.get("q") ?? "";
  const from = params.get("from") ?? "";
  const [typed, setTyped] = useState(q);
  const [answer, setAnswer] = useState<Awaited<
    ReturnType<typeof getPeople>
  > | null>(null);
  // the pages shown, for this search only: a new one (or Back) starts at 0
  const listKey = `${q ?? ""}|${from}|${filter}|${sort}`;
  const [paged, setPaged] = useState({ key: listKey, page: 0 });
  const page = paged.key === listKey ? paged.page : 0;
  const [problem, setProblem] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    getPeople(
      { q, from: from || undefined, filter, sort, page },
      controller.signal,
    )
      .then((got) => {
        setProblem(null);
        setAnswer((had) => {
          if (!page || !had) return got;
          // a reader already shown (the list moved meanwhile) isn't twice
          const shown = new Set(had.people.map((p) => p.id));
          return {
            ...got,
            people: [
              ...had.people,
              ...got.people.filter((p) => !shown.has(p.id)),
            ],
          };
        });
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setProblem(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [q, from, filter, sort, page]);

  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setLoading(true);
    setParams(next);
  };

  return (
    <div className="fade-in flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className={pricesStyles.sectionTitle}>People</h1>
        {answer && (
          <span className={styles.note}>{answer.counts.all} accounts</span>
        )}
      </div>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          set("q", typed.trim() || null);
        }}
      >
        <input
          className={clsx(form.input, "min-w-0 flex-1")}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Find a reader by username, email or share code"
          aria-label="Find a reader"
        />
        <button type="submit" className="btn">
          Find
        </button>
        <select
          className={clsx(form.select, "w-auto!")}
          value={sort}
          aria-label="Sort"
          onChange={(e) =>
            set("sort", e.target.value === "newest" ? null : e.target.value)
          }
        >
          {PEOPLE_SORTS.map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      </form>
      <div className={styles.choices} role="group" aria-label="Show">
        {PEOPLE_FILTERS.filter(
          ([value]) =>
            moreFilters || MAIN_FILTERS.includes(value) || value === filter,
        ).map(([value, name]) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            className={clsx(
              styles.choice,
              filter === value ? styles.choiceOn : styles.choiceOff,
            )}
            onClick={() => set("filter", value === "all" ? null : value)}
          >
            {name}
            {answer && <b className="ml-1">{answer.counts[value]}</b>}
          </button>
        ))}
        <button
          type="button"
          aria-expanded={moreFilters}
          className={clsx(styles.choice, "border-dashed!", styles.choiceOff)}
          onClick={() => setMoreFilters((open) => !open)}
        >
          {moreFilters
            ? "Fewer filters"
            : `More filters (${PEOPLE_FILTERS.length - MAIN_FILTERS.length})`}
        </button>
      </div>
      {answer && (
        <CameFrom
          counts={answer.cameFrom}
          chosen={from}
          choose={(group) => set("from", group)}
        />
      )}
      {problem && (
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
      )}
      {!answer && !problem && (
        <div className="skeleton h-72" aria-busy="true" />
      )}
      {answer && answer.people.length === 0 && (
        <p className={styles.sub}>Nobody here.</p>
      )}
      {answer && answer.people.length > 0 && (
        <div className="overflow-x-auto border-[1.5px] border-line bg-card">
          <table className="w-full border-collapse text-[0.88rem]">
            <thead>
              <tr className="border-b-[1.5px] border-line text-left font-mono text-[0.7rem] tracking-[0.08em] text-muted uppercase">
                <th className="px-3 py-2 font-medium">Reader</th>
                <th className="px-2 py-2 font-medium">Joined</th>
                <th className="px-2 py-2 font-medium">Came from</th>
                <th className="px-2 py-2 font-medium">Sign-in</th>
                <th className="px-2 py-2 text-right font-medium">Series</th>
                <th className="px-2 py-2 text-right font-medium">Volumes</th>
                <th className="px-2 py-2 text-right font-medium">Reviews</th>
                <th className="px-2 py-2 text-right font-medium">To buy</th>
                <th className="px-2 py-2 font-medium">Last active</th>
                <th className="px-2 py-2 font-medium">Plan</th>
                <th className="px-2 py-2 font-medium">Standing</th>
              </tr>
            </thead>
            <tbody>
              {answer.people.map((p) => (
                <tr key={p.id} className="border-b border-line-soft">
                  <td className="px-3 py-2">
                    <Link
                      to={`/owner/people/${p.id}`}
                      className="font-semibold underline decoration-line-soft underline-offset-3 hover:text-accent-ink"
                    >
                      {p.name}
                    </Link>
                    {p.series === 0 && (
                      <span className="block text-[0.78rem] text-muted">
                        Never added a series
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    {p.joinedEarlier
                      ? // joined before join days were kept (Nov 20, 2026)
                        "Before Nov 20, 2026"
                      : shortDay(p.joined)}
                  </td>
                  <td
                    className="max-w-[11rem] truncate px-2 py-2"
                    title={p.cameFromFull ?? "Joined before this was kept"}
                  >
                    {p.cameFrom ?? <span className="text-muted">—</span>}
                  </td>
                  <td className="px-2 py-2">{SIGN_IN[p.signIn]}</td>
                  <td className="px-2 py-2 text-right tabular-nums">
                    {p.series}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">
                    {p.volumes}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">
                    {p.reviews}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">
                    {p.toBuy}
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    {p.lastActive ? shortDay(p.lastActive) : "—"}
                  </td>
                  <td className="px-2 py-2">{plan(p)}</td>
                  <td className="px-2 py-2">{standing(p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {answer?.more && (
        <button
          type="button"
          className="btn self-start"
          disabled={loading}
          onClick={() => {
            setLoading(true);
            setPaged({ key: listKey, page: page + 1 });
          }}
        >
          {loading ? "Loading…" : "Show more"}
        </button>
      )}
    </div>
  );
}

// Where readers came from, by group: how many, how many added a series, and
// how many came back on a later day. A group shows its readers below
function CameFrom({
  counts,
  chosen,
  choose,
}: {
  counts: { groups: CameFromCount[]; notKept: number };
  chosen: string;
  choose: (group: string | null) => void;
}) {
  const kept = counts.groups.reduce((n, g) => n + g.readers, 0);
  const share = (n: number, of: number) =>
    of ? `${Math.round((n / of) * 100)}%` : "—";
  return (
    <section className="border-[1.5px] border-line bg-card p-3">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="font-mono text-[0.72rem] tracking-[0.08em] text-muted uppercase">
          Where readers came from
        </h2>
        <span className={styles.note}>
          {kept
            ? `${kept} kept since Dec 22, 2026 · ${counts.notKept} joined before`
            : `Kept for readers who join from now on · ${counts.notKept} joined before`}
        </span>
        {chosen && (
          <button
            type="button"
            className={clsx(styles.link, "ml-auto")}
            onClick={() => choose(null)}
          >
            Show everyone
          </button>
        )}
      </div>
      {kept > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[0.88rem]">
            <thead>
              <tr className="border-b-[1.5px] border-line text-left font-mono text-[0.7rem] tracking-[0.08em] text-muted uppercase">
                <th className="py-1 pr-2 font-medium">From</th>
                <th className="px-2 py-1 text-right font-medium">Readers</th>
                <th className="px-2 py-1 text-right font-medium">
                  Added a series
                </th>
                <th className="px-2 py-1 text-right font-medium">Came back</th>
              </tr>
            </thead>
            <tbody>
              {counts.groups.map((g) => (
                <tr
                  key={g.group}
                  className={clsx(
                    "border-b border-line-soft",
                    chosen === g.group && "bg-paper",
                  )}
                >
                  <td className="py-1.5 pr-2">
                    <button
                      type="button"
                      aria-pressed={chosen === g.group}
                      className="font-semibold underline decoration-line-soft underline-offset-3 hover:text-accent-ink"
                      onClick={() =>
                        choose(chosen === g.group ? null : g.group)
                      }
                    >
                      {g.group}
                    </button>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {g.readers}
                    <span className="ml-1 text-muted">
                      {share(g.readers, kept)}
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {g.withShelf}
                    <span className="ml-1 text-muted">
                      {share(g.withShelf, g.readers)}
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {g.cameBack}
                    <span className="ml-1 text-muted">
                      {share(g.cameBack, g.readers)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
