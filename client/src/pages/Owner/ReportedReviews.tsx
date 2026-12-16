// /owner/review/reviews  Reviews readers have reported: keep one (its
// reports are cleared and it shows again) or take it down (no page shows
// it; undone from the Log, or put back from Reviews). The hidden ones come
// first: those are waiting on a decision. Moderators and the owner only
// (the server says not-found to anyone else).
import { useEffect, useState } from "react";
import { NavLink } from "react-router";
import StarRating from "../../components/starRating/StarRating";
import { timeAgo } from "../../lib/prices";
import {
  decideReview,
  getReportedReviews,
  type ReportedReview,
} from "../../lib/reviews";
import { usePrivatePage } from "../../lib/seo";
import { reaches, reviewActions } from "../../lib/owner";
import { useOwnerMe, useWaiting } from "../../store/ownerWaiting";
import ErrorPage from "../Error/Error";
import { pricesStyles } from "../Prices/styles";
import { writtenText } from "../Prices/reviews/reviewText";
import { ownerStyles as styles } from "./ownerStyles";
import Reasoned from "./Reasoned";

export default function ReportedReviews() {
  usePrivatePage("Reported reviews");
  const [reviews, setReviews] = useState<ReportedReview[] | null>(null);
  const [refused, setRefused] = useState(false);
  // the one being saved, and one that didn't save
  const [saving, setSaving] = useState<number | null>(null);
  const [failed, setFailed] = useState<number | null>(null);
  const isOwner = reaches(useOwnerMe((s) => s.me)?.role, "owner");

  useEffect(() => {
    const controller = new AbortController();
    getReportedReviews(controller.signal)
      .then(setReviews)
      .catch((e: Error) => {
        if (e.name !== "AbortError") setRefused(true);
      });
    return () => controller.abort();
  }, []);

  // either way it's no longer one to decide
  const decided = (review: ReportedReview) => {
    void useWaiting.getState().load();
    setReviews((before) => before?.filter((one) => one.id !== review.id) ?? []);
  };
  const keep = async (review: ReportedReview) => {
    setSaving(review.id);
    setFailed(null);
    const saved = await decideReview(review.id, true);
    setSaving(null);
    if (!saved) return setFailed(review.id);
    decided(review);
  };

  if (refused) return <ErrorPage />;
  if (!reviews) return <div className="skeleton h-56" aria-busy="true" />;

  return (
    <div className={`${styles.page} fade-in`}>
      <header>
        <h1 className={pricesStyles.sectionTitle}>Reported reviews</h1>
        <p className={styles.sub}>
          {reviews.length
            ? `${reviews.length} to look at. `
            : "Nothing waiting. All caught up. "}
          Keep clears its reports and shows it again. Take it down hides it from
          every page; you can put it back from Reviews or undo it from the Log.
        </p>
      </header>
      <ul className={styles.list}>
        {reviews.map((review) => (
          <li key={review.id} className={styles.item}>
            <p className={styles.meta}>
              <span className={review.hidden ? styles.chipHot : styles.chip}>
                {review.hidden && "Hidden · "}
                {review.reports} report{review.reports === 1 ? "" : "s"}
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
              {review.byTeam && !isOwner ? (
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
                    danger
                    run={(reason) => reviewActions.remove(review.id, reason)}
                    onDone={() => decided(review)}
                  />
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
                That didn't save. Try again.
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
