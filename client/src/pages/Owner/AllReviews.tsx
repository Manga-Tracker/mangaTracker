// /owner/reviews  Every review on the site, newest first, for moderators and
// the owner: found by words, writer or series, and taken down or put back.
// Taken down: no page shows it (its writer still sees their own), and it
// can be put back here or undone from the Log. Removing a reported review
// for good stays in To review. Server src/owner/reviewsRouter.ts
import { useOwnerMe } from "../../store/ownerWaiting";
import { pricesStyles } from "../Prices/styles";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import clsx from "clsx";
import { usePrivatePage } from "../../lib/seo";
import {
  getReviews,
  reaches,
  reviewActions as act,
  type OwnerReview,
  type ReviewSearch,
  type ReviewStatus,
} from "../../lib/owner";
import { formStyles as form } from "../../styles/form";
import { ownerStyles as styles } from "./ownerStyles";
import Reasoned from "./Reasoned";

const STATUS_NAMES: [ReviewSearch["status"] & string, string][] = [
  ["all", "All"],
  ["shown", "Shown"],
  ["hidden", "Hidden by reports"],
  ["removed", "Taken down"],
];
const statusWords: Record<ReviewStatus, string> = {
  shown: "Shown",
  hidden: "Hidden by reports (in To review)",
  removed: "Taken down",
};
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

// a series' address as its name, near enough: "frieren-beyond-journeys-end"
// -> "Frieren Beyond Journeys End"
const seriesName = (slug: string) =>
  slug
    .split("-")
    .filter(Boolean)
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(" ");

export default function AllReviews() {
  usePrivatePage("Reviews");
  const [params, setParams] = useSearchParams();
  const search: ReviewSearch = {
    q: params.get("q") ?? undefined,
    writer: params.get("writer") ?? undefined,
    series: params.get("series") ?? undefined,
    // (an address with some other status shows them all)
    status: STATUS_NAMES.some(([value]) => value === params.get("status"))
      ? (params.get("status") as ReviewSearch["status"])
      : "all",
  };
  const key = JSON.stringify(search);
  const [list, setList] = useState<{
    key: string;
    reviews: OwnerReview[];
    more: boolean;
  } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loads, setLoads] = useState(0);
  // the latest ask: an older one's answer (a search changed meanwhile) is
  // dropped
  const latest = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const mine = ++latest.current;
    getReviews(JSON.parse(key) as ReviewSearch, controller.signal).then(
      (got) => {
        if (mine !== latest.current) return;
        setList({ key, ...got });
        setProblem(null);
      },
      (e: Error) => {
        if (!controller.signal.aborted) setProblem(e.message);
      },
    );
    return () => controller.abort();
  }, [key, loads]);

  const showMore = () => {
    if (!list?.reviews.length) return;
    const mine = ++latest.current;
    setLoadingMore(true);
    getReviews({ ...search, before: list.reviews.at(-1)!.id })
      .then(
        (got) => {
          if (mine !== latest.current) return;
          setList((had) => {
            if (!had || had.key !== key) return had;
            const shown = new Set(had.reviews.map((r) => r.id));
            return {
              key,
              reviews: [
                ...had.reviews,
                ...got.reviews.filter((r) => !shown.has(r.id)),
              ],
              more: got.more,
            };
          });
        },
        (e: Error) => setProblem(e.message),
      )
      .finally(() => setLoadingMore(false));
  };

  // the search form's own words, sent on Search
  const [words, setWords] = useState(search.q ?? "");
  const [writer, setWriter] = useState(search.writer ?? "");
  const [series, setSeries] = useState(search.series ?? "");
  const apply = (status = search.status) => {
    const next = new URLSearchParams();
    if (words.trim()) next.set("q", words.trim());
    if (writer.trim()) next.set("writer", writer.trim());
    if (series.trim()) next.set("series", series.trim());
    if (status && status !== "all") next.set("status", status);
    setParams(next);
  };

  const reviews = list?.key === key ? list.reviews : null;
  return (
    <div className={styles.page}>
      <h1 className={pricesStyles.sectionTitle}>Reviews</h1>
      <p className={styles.sub}>
        Every review, newest first. Take down one that breaks the rules: no page
        shows it, and you can put it back or undo it from the Log. Reported
        reviews also wait in To review.
      </p>

      <form
        className="grid grid-cols-3 items-end gap-3 upto-720:grid-cols-1"
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        <label className={form.field}>
          <span className={form.label}>Words in it</span>
          <input
            className={form.input}
            value={words}
            maxLength={100}
            onChange={(e) => setWords(e.target.value)}
          />
        </label>
        <label className={form.field}>
          <span className={form.label}>Writer (username)</span>
          <input
            className={form.input}
            value={writer}
            maxLength={40}
            onChange={(e) => setWriter(e.target.value)}
          />
        </label>
        <label className={form.field}>
          <span className={form.label}>Series</span>
          <input
            className={form.input}
            value={series}
            maxLength={80}
            onChange={(e) => setSeries(e.target.value)}
          />
        </label>
        <button type="submit" className="btn self-start">
          Search
        </button>
      </form>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
        {STATUS_NAMES.map(([value, name]) => (
          <button
            key={value}
            type="button"
            aria-pressed={search.status === value}
            className={clsx(
              "btn",
              search.status === value && "bg-ink text-paper",
            )}
            onClick={() => apply(value)}
          >
            {name}
          </button>
        ))}
      </div>

      {problem && (
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
      )}
      {!reviews && !problem && <p className={styles.note}>Loading…</p>}
      {reviews?.length === 0 && (
        <p className={styles.note}>No reviews match.</p>
      )}
      <ul className="flex flex-col gap-3">
        {reviews?.map((review) => (
          <Review
            key={`${review.id}:${review.status}`}
            review={review}
            onChanged={() => setLoads((n) => n + 1)}
          />
        ))}
      </ul>
      {list?.key === key && list.more && (
        <button
          type="button"
          className="btn self-start"
          disabled={loadingMore}
          onClick={showMore}
        >
          {loadingMore ? "Loading…" : "Show older"}
        </button>
      )}
    </div>
  );
}

function Review({
  review,
  onChanged,
}: {
  review: OwnerReview;
  onChanged: () => void;
}) {
  // the team's reviews are the owner's to change
  const me = useOwnerMe((s) => s.me);
  const mayChange = reaches(me?.role, "owner") || !review.writer.team;
  return (
    <li className={clsx(styles.panel, "gap-2")}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-[0.84rem]">
        <span>
          <Link
            className={styles.link}
            to={`/owner/people/${review.writer.id}`}
          >
            {review.writer.username}
          </Link>{" "}
          on{" "}
          <Link
            className={styles.link}
            to={
              review.isbn13
                ? `/prices/${review.isbn13}`
                : `/prices/series/${review.series}`
            }
            target="_blank"
            rel="noreferrer"
          >
            {seriesName(review.series)}
            {review.volume != null && `, vol. ${review.volume}`}
          </Link>
        </span>
        <span className={styles.note}>
          {day(review.written)}
          {review.edited && ` · edited ${day(review.edited)}`}
        </span>
      </div>
      <p className="text-[0.84rem]">
        {"★".repeat(review.rating)}
        <span className="sr-only">{review.rating} of 5</span>
        {review.spoiler && (
          <span className={clsx(styles.note, "ml-2")}>Marked spoiler</span>
        )}
      </p>
      {review.body ? (
        <p className="text-[0.95rem] [overflow-wrap:anywhere] whitespace-pre-wrap">
          {review.body}
        </p>
      ) : (
        <p className={styles.note}>A rating alone, no words.</p>
      )}
      <p className={styles.note}>
        {statusWords[review.status]}
        {review.reports > 0 &&
          ` · reported by ${review.reports} ${review.reports === 1 ? "reader" : "readers"}`}
      </p>
      {!mayChange ? (
        <p className={styles.note}>
          By someone on the team: only the owner changes it.
        </p>
      ) : review.status === "removed" ? (
        <Reasoned
          label="Put it back"
          run={(reason) => act.show(review.id, reason)}
          onDone={onChanged}
        />
      ) : (
        <>
          <Reasoned
            label="Take it down"
            danger
            run={(reason) => act.remove(review.id, reason)}
            onDone={onChanged}
          />
          {review.status === "hidden" && (
            <Link className={styles.link} to="/owner/review/reviews">
              Keep it or remove it in To review
            </Link>
          )}
        </>
      )}
    </li>
  );
}
