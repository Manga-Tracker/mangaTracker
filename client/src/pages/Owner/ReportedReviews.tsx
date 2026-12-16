// /owner/review/reviews  Reviews readers have reported: keep one (its
// reports are cleared and it shows again) or take it down (no page shows
// it; undone from the Log, or put back from Reviews). The hidden ones come
// first: those are waiting on a decision. Moderators and the owner only
// (the server says not-found to anyone else).
//
// Made to be worked through quickly: tick several and keep or take them down
// together, or go by keyboard (J and K move, X ticks, Y keeps, T takes down),
// and suspend a review's writer from right here.
import { useCallback, useEffect, useRef, useState } from "react";
import { NavLink } from "react-router";
import clsx from "clsx";
import StarRating from "../../components/starRating/StarRating";
import { timeAgo } from "../../lib/prices";
import {
  decideReview,
  getReportedReviews,
  type ReportedReview,
} from "../../lib/reviews";
import { usePrivatePage } from "../../lib/seo";
import {
  peopleActions,
  reaches,
  reviewActions,
  takeWritten,
} from "../../lib/owner";
import { sayDone } from "../../store/changeNote";
import { useOwnerMe, useWaiting } from "../../store/ownerWaiting";
import { formStyles as form } from "../../styles/form";
import ErrorPage from "../Error/Error";
import { pricesStyles } from "../Prices/styles";
import { writtenText } from "../Prices/reviews/reviewText";
import { ownerStyles as styles } from "./ownerStyles";
import Reasoned from "./Reasoned";

// a week from today on the site's clock: a suspension's first offer
const weekOut = () =>
  new Date(Date.now() + 7 * 86_400_000).toLocaleDateString("en-CA", {
    timeZone: "America/Los_Angeles",
  });
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

// a key pressed while typing in a field is the field's, not a shortcut
const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

export default function ReportedReviews() {
  usePrivatePage("Reported reviews");
  const [reviews, setReviews] = useState<ReportedReview[] | null>(null);
  const [refused, setRefused] = useState(false);
  const [loads, setLoads] = useState(0);
  // the one being saved, and one that didn't save
  const [saving, setSaving] = useState<number | null>(null);
  const [failed, setFailed] = useState<number | null>(null);
  // ticked, to act on together; and the one the keyboard is on
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [at, setAt] = useState(0);
  const [keepingAll, setKeepingAll] = useState(false);
  const items = useRef(new Map<number, HTMLLIElement>());
  const isOwner = reaches(useOwnerMe((s) => s.me)?.role, "owner");

  useEffect(() => {
    const controller = new AbortController();
    getReportedReviews(controller.signal)
      .then((got) => {
        setReviews(got);
        setTicked(new Set());
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setRefused(true);
      });
    return () => controller.abort();
  }, [loads]);
  const reload = () => setLoads((n) => n + 1);

  // the team's reviews are the owner's to decide
  const mayDecide = useCallback(
    (review: ReportedReview) => isOwner || !review.byTeam,
    [isOwner],
  );

  // either way it's no longer one to decide
  const decided = (...ids: number[]) => {
    void useWaiting.getState().load();
    setReviews(
      (before) => before?.filter((one) => !ids.includes(one.id)) ?? [],
    );
    setTicked((had) => new Set([...had].filter((id) => !ids.includes(id))));
  };
  const keep = async (review: ReportedReview) => {
    setSaving(review.id);
    setFailed(null);
    const saved = await decideReview(review.id, true);
    setSaving(null);
    if (!saved) return setFailed(review.id);
    decided(review.id);
    sayDone({ text: `Kept ${review.by}'s review.`, line: null });
  };

  // the keyboard: J/K move, X ticks, Y keeps, T opens take-down
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!reviews?.length || typing(e.target)) return;
      // a held key, a save under way, or a form open: no shortcut
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (saving !== null || keepingAll) return;
      if (e.target instanceof Element && e.target.closest("form")) return;
      const review = reviews[Math.min(at, reviews.length - 1)];
      if (!review) return;
      const key = e.key.toLowerCase();
      const go = (to: number) => {
        const next = Math.max(0, Math.min(reviews.length - 1, to));
        setAt(next);
        items.current.get(reviews[next]!.id)?.focus();
      };
      if (key === "j") go(at + 1);
      else if (key === "k") go(at - 1);
      else if (key === "x" && mayDecide(review))
        setTicked((had) => {
          const next = new Set(had);
          if (!next.delete(review.id)) next.add(review.id);
          return next;
        });
      else if (key === "y" && mayDecide(review)) void keep(review);
      else if (key === "t" && mayDecide(review))
        items.current
          .get(review.id)
          ?.querySelector<HTMLButtonElement>('[data-action="take-down"]')
          ?.click();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // keep() is the same each render in what it does
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviews, at, mayDecide, saving, keepingAll]);

  if (refused) return <ErrorPage />;
  if (!reviews) return <div className="skeleton h-56" aria-busy="true" />;

  const chosen = reviews.filter((r) => ticked.has(r.id));
  const keepAll = async () => {
    setKeepingAll(true);
    const kept: number[] = [];
    for (const review of chosen)
      if (await decideReview(review.id, true)) kept.push(review.id);
    setKeepingAll(false);
    decided(...kept);
    sayDone({
      text:
        kept.length === chosen.length
          ? `Kept ${plural(kept.length, "review")}.`
          : `Kept ${kept.length} of ${chosen.length}. The rest didn't save: try them again.`,
      line: null,
    });
  };
  const takeDownAll = async (reason: string) => {
    const done: number[] = [];
    let problem: string | null = null;
    for (const review of chosen)
      try {
        await reviewActions.remove(review.id, reason);
        done.push(review.id);
      } catch (e) {
        problem = (e as Error).message;
      }
    // several lines: undone one by one from the Log, not from the note
    takeWritten();
    decided(...done);
    if (problem)
      throw new Error(
        `Took ${done.length} of ${chosen.length} down. The rest: ${problem}`,
      );
  };

  return (
    <div className={`${styles.page} fade-in`}>
      <header className="flex flex-col gap-1">
        <h1 className={pricesStyles.sectionTitle}>Reported reviews</h1>
        <p className={styles.sub}>
          {reviews.length
            ? `${reviews.length} to look at. `
            : "Nothing waiting. All caught up. "}
          Keep clears its reports and shows it again. Take it down hides it from
          every page; you can put it back from Reviews.
        </p>
        {reviews.length > 0 && (
          <p className={clsx(styles.note, "upto-720:hidden")}>
            Keys: <kbd className={styles.key}>J</kbd>{" "}
            <kbd className={styles.key}>K</kbd> move ·{" "}
            <kbd className={styles.key}>X</kbd> tick ·{" "}
            <kbd className={styles.key}>Y</kbd> keep ·{" "}
            <kbd className={styles.key}>T</kbd> take down
          </p>
        )}
      </header>

      {chosen.length > 0 && (
        <section
          aria-label="The ticked reviews"
          className={clsx(styles.panel, "sticky top-2 z-10")}
        >
          <p className="font-medium">
            {plural(chosen.length, "review")} ticked
          </p>
          <div className="flex flex-wrap items-start gap-3">
            <button
              type="button"
              className="btn btn-primary"
              disabled={keepingAll}
              onClick={() => void keepAll()}
            >
              {keepingAll ? "Keeping…" : `Keep ${chosen.length}`}
            </button>
            <Reasoned
              label={`Take ${chosen.length} down`}
              danger
              summary={`Hides ${plural(chosen.length, "review")} from every page. Each can be put back from Reviews.`}
              done={`Took ${plural(chosen.length, "review")} down. Put any back from Reviews.`}
              run={takeDownAll}
            />
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setTicked(new Set())}
            >
              Untick all
            </button>
          </div>
        </section>
      )}

      <ul className={styles.list}>
        {reviews.map((review, i) => (
          <li
            key={review.id}
            ref={(el) => {
              if (el) items.current.set(review.id, el);
              else items.current.delete(review.id);
            }}
            tabIndex={-1}
            onFocus={() => setAt(i)}
            className={clsx(
              styles.item,
              "outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent",
              ticked.has(review.id) && "border-ink bg-paper",
            )}
          >
            <p className={styles.meta}>
              {mayDecide(review) && (
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--ink)]"
                    checked={ticked.has(review.id)}
                    onChange={(e) =>
                      setTicked((had) => {
                        const next = new Set(had);
                        if (e.target.checked) next.add(review.id);
                        else next.delete(review.id);
                        return next;
                      })
                    }
                  />
                  <span className="sr-only">Tick this review</span>
                </label>
              )}
              <span className={review.hidden ? styles.chipHot : styles.chip}>
                {review.hidden && "Hidden · "}
                {plural(review.reports, "report")}
              </span>
              {review.title && <b>{review.title}</b>}
              <span>by {review.by}</span>
              <span className={styles.when}>
                {writtenText(review.writtenAt, timeAgo)}
              </span>
              <StarRating value={review.rating} size="sm" />
            </p>
            <p className={styles.text}>
              {review.text || "(a rating, with no words)"}
            </p>
            <div className={styles.actions}>
              {!mayDecide(review) ? (
                <p className={styles.note}>
                  By someone on the team: only the owner decides it.
                </p>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={saving === review.id}
                    onClick={() => keep(review)}
                  >
                    Keep
                  </button>
                  <Reasoned
                    label="Take it down"
                    action="take-down"
                    danger
                    done={`Took ${review.by}'s review down.`}
                    summary={`Hides ${review.by}'s review from every page. You can put it back from Reviews.`}
                    run={(reason) => reviewActions.remove(review.id, reason)}
                    onDone={() => decided(review.id)}
                    onUndone={reload}
                  />
                  {/* the team isn't suspended from a queue */}
                  {!review.byTeam && <SuspendWriter review={review} />}
                </>
              )}
              <NavLink
                to={`/owner/people/${review.byId}`}
                className={styles.link}
                viewTransition
              >
                {review.by}'s page
              </NavLink>
              {review.isbn13 && (
                <NavLink
                  to={`/prices/${review.isbn13}#reviews-title`}
                  className={styles.link}
                  viewTransition
                >
                  Open the volume
                </NavLink>
              )}
            </div>
            {failed === review.id && (
              <p className={styles.problem} role="alert">
                That didn't save. Check your connection and press Keep again.
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// suspend the review's writer without leaving the queue: a week to start
// with (a moderator's limit is 30 days; the server holds them to it)
function SuspendWriter({ review }: { review: ReportedReview }) {
  const [until, setUntil] = useState(weekOut);
  return (
    <Reasoned
      label={`Suspend ${review.by}`}
      danger
      summary={`Signs ${review.by} out now and stops them signing in until the end of ${until} (Pacific).`}
      done={`Suspended ${review.by} until ${until}.`}
      run={(reason) => peopleActions.suspend(review.byId, until, "", reason)}
      onCancel={() => setUntil(weekOut())}
    >
      <label className={form.field}>
        <span className={form.label}>Until (end of that day, Pacific)</span>
        <input
          type="date"
          className={form.input}
          value={until}
          onChange={(e) => setUntil(e.target.value)}
        />
      </label>
    </Reasoned>
  );
}
