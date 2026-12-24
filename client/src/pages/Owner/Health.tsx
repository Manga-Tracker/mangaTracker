// /owner/health  The server's day: how long it's been up, its errors, the
// crawlers asking it for things, the outside lookups used this month, and
// the background jobs. Errors and crawlers are this server's own count
// since it started (server src/owner/health.ts)
import { pricesStyles } from "../Prices/styles";
import clsx from "clsx";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { usePrivatePage } from "../../lib/seo";
import { getHealth, type Health as Numbers } from "../../lib/owner";
import { ownerStyles as styles } from "./ownerStyles";

const time = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const upFor = (minutes: number) =>
  minutes < 60
    ? `${minutes} min`
    : minutes < 2880
      ? `${Math.floor(minutes / 60)} h`
      : `${Math.floor(minutes / 1440)} days`;

// the server counts each service's calls by its own label, often one a day
// ("gbgap:2026-12-16"): added up here, one line a service, in words
const SERVICES: [RegExp, string][] = [
  [/^serpapi|^shop|^pd-budget|^budget/, "Google Shopping (SerpApi)"],
  [/^gb|^gbooks|^google-?books/, "Google Books"],
  [/^ann/, "Anime News Network"],
  [/^ol/, "Open Library"],
  [/^prh/, "Penguin Random House"],
  [/^ebay/, "eBay"],
  [/^cj|^bam/, "Books-A-Million (CJ)"],
  [/^keepa/, "Keepa"],
  [/^walmart/, "Walmart"],
  [/^hardcover/, "Hardcover"],
  [/^mal/, "MyAnimeList"],
  [/^anilist/, "AniList"],
];
function serviceName(label: string) {
  const base = label
    .toLowerCase()
    .replace(/[:-]?\d{4}-\d{2}(-\d{2})?(t[\d:]+)?$/, "")
    .replace(/:+$/, "");
  return SERVICES.find(([test]) => test.test(base))?.[1] ?? base;
}
function lookupsByService(lookups: { name: string; calls: number }[]) {
  const sums = new Map<string, number>();
  for (const l of lookups) {
    const name = serviceName(l.name);
    sums.set(name, (sums.get(name) ?? 0) + l.calls);
  }
  return [...sums]
    .map(([name, calls]) => ({ name, calls }))
    .sort((a, b) => b.calls - a.calls);
}

export default function Health() {
  usePrivatePage("Health");
  const [health, setHealth] = useState<Numbers | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [loads, setLoads] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    getHealth(controller.signal).then(
      (got) => {
        setHealth(got);
        setProblem(null);
      },
      (e: Error) => {
        if (!controller.signal.aborted) setProblem(e.message);
      },
    );
    return () => controller.abort();
  }, [loads]);

  if (problem && !health)
    return (
      <div className={styles.page}>
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
        <button
          type="button"
          className="btn self-start"
          onClick={() => setLoads((n) => n + 1)}
        >
          Try again
        </button>
      </div>
    );
  if (!health) return <div className="skeleton h-64" aria-busy="true" />;

  // one line first: whether anything needs looking at
  const failing = health.jobs.filter((job) => job.lastError && !job.paused);
  const unread = health.unread ?? [];
  const allGood =
    health.errorsToday === 0 && failing.length === 0 && unread.length === 0;
  const verdict = allGood
    ? "All good: no server errors in the last day, and every job's last run worked."
    : [
        health.errorsToday > 0 &&
          `${health.errorsToday} server ${health.errorsToday === 1 ? "error" : "errors"} in the last day`,
        unread.length > 0 &&
          `${unread.length} series ${unread.length === 1 ? "page is" : "pages are"} missing books`,
        failing.length > 0 &&
          `${failing.length} ${failing.length === 1 ? "job" : "jobs"} failed last time`,
      ]
        .filter(Boolean)
        .join("; ") + ". See below.";
  return (
    <div className={styles.page}>
      <h1 className={pricesStyles.sectionTitle}>Health</h1>
      <p
        role="status"
        className={
          allGood ? styles.sub : clsx(styles.sub, "font-medium text-accent-ink")
        }
      >
        {verdict}
      </p>
      <dl className={styles.numbers}>
        <div className={styles.number}>
          <dt className={styles.note}>Server up</dt>
          <dd className="font-brand text-[1.6rem] leading-none">
            {upFor(health.upMinutes)}
          </dd>
        </div>
        <div className={styles.number}>
          <dt className={styles.note}>Server errors, 24h</dt>
          <dd className="font-brand text-[1.6rem] leading-none">
            {health.errorsToday}
          </dd>
        </div>
        <div className={styles.number}>
          <dt className={styles.note}>Crawler requests, 24h</dt>
          <dd className="font-brand text-[1.6rem] leading-none">
            {health.crawlers.reduce((n, c) => n + c.requests, 0)}
          </dd>
        </div>
      </dl>
      <p className={styles.note}>
        This server&apos;s own count since it started {time(health.startedAt)}.{" "}
        <button
          type="button"
          className={styles.link}
          onClick={() => setLoads((n) => n + 1)}
        >
          Refresh
        </button>
      </p>

      <section className={styles.panel} aria-labelledby="errors-title">
        <h2 id="errors-title" className={styles.title}>
          Errors
        </h2>
        {health.errors.length ? (
          <ul className={styles.rows}>
            {health.errors.map((e, i) => (
              <li key={`${e.at}${e.where}${i}`} className="flex flex-col py-2">
                <span className={styles.when}>
                  {time(e.at)} · {e.where}
                </span>
                <span className="[overflow-wrap:anywhere]">{e.message}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.note}>None in the last day.</p>
        )}
      </section>

      {unread.length > 0 && (
        <section className={styles.panel} aria-labelledby="unread-title">
          <h2 id="unread-title" className={styles.title}>
            Pages missing books
          </h2>
          <p className={styles.note}>
            A catalog has these books, but the series&apos; page doesn&apos;t
            list them: their titles couldn&apos;t be read as volumes, or
            numbered volumes were listed in their place.
          </p>
          <ul className={styles.rows}>
            {unread.map((u) => (
              <li key={u.name} className="flex flex-col py-2">
                <span className={styles.when}>
                  {time(u.at)} · {u.name} ·{" "}
                  {u.listed
                    ? `lists ${u.listed} ${u.listed === 1 ? "volume" : "volumes"}`
                    : "lists none"}
                </span>
                <span className="[overflow-wrap:anywhere]">
                  {u.titles.join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className={styles.pair}>
        <section className={styles.panel} aria-labelledby="crawlers-title">
          <h2 id="crawlers-title" className={styles.title}>
            Crawlers
          </h2>
          {health.crawlers.length ? (
            <ul className={styles.rows}>
              {health.crawlers.map((c) => (
                <li key={c.name} className={styles.row}>
                  <span>{c.name}</span>
                  <span className="tabular-nums">{c.requests}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.note}>None in the last day.</p>
          )}
        </section>
        <section className={styles.panel} aria-labelledby="lookups-title">
          <h2 id="lookups-title" className={styles.title}>
            Lookups this month
          </h2>
          {health.lookups.length ? (
            <ul className={styles.rows}>
              {lookupsByService(health.lookups).map((l) => (
                <li key={l.name} className={styles.row}>
                  <span className="min-w-0 truncate">{l.name}</span>
                  <span className="tabular-nums">{l.calls}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.note}>None counted yet this month.</p>
          )}
        </section>
      </div>

      <section className={styles.panel} aria-labelledby="jobs-title">
        <h2 id="jobs-title" className={styles.title}>
          Background jobs
        </h2>
        <ul className={styles.rows}>
          {health.jobs.map((job) => (
            <li key={job.name} className={styles.row}>
              <span>
                {job.name}
                {job.lastError && (
                  <span className={styles.rowWhat}>
                    Last failed: {job.lastError}
                  </span>
                )}
              </span>
              <span className={styles.note}>
                {job.running
                  ? "running now"
                  : job.paused
                    ? "paused"
                    : job.lastEnd
                      ? `ran ${time(job.lastEnd)}`
                      : "not yet"}
              </span>
            </li>
          ))}
        </ul>
        <Link className={styles.link} to="/owner/settings">
          Run or pause them in Settings
        </Link>
      </section>
    </div>
  );
}
