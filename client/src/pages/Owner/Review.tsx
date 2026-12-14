// /owner/review/:queue  Everything readers sent that the owner decides on,
// one list at a time. With none named, the first with something waiting
import { Navigate, NavLink, useParams } from "react-router";
import clsx from "clsx";
import { useWaiting } from "../../store/ownerWaiting";
import { QUEUES, type Queue } from "./ownerArea";
import { ownerStyles as styles } from "./ownerStyles";
import ReportedReviews from "./ReportedReviews";
import ReviewBooks from "./ReviewBooks";
import ReviewFixes from "./ReviewFixes";

const PAGES: Record<Queue, React.ComponentType> = {
  reviews: ReportedReviews,
  fixes: ReviewFixes,
  books: ReviewBooks,
};

export default function Review() {
  const { queue } = useParams();
  const waiting = useWaiting((s) => s.waiting);
  const open = QUEUES.find((one) => one.queue === queue);
  if (!open) {
    const first = QUEUES.find((one) => waiting?.[one.queue]) ?? QUEUES[0]!;
    return <Navigate to={`/owner/review/${first.queue}`} replace />;
  }
  const Page = PAGES[open.queue];
  return (
    <>
      <nav className={styles.choices} aria-label="What to review">
        {QUEUES.map(({ queue: one, name }) => (
          <NavLink
            key={one}
            to={`/owner/review/${one}`}
            className={clsx(
              styles.choice,
              one === open.queue ? styles.choiceOn : styles.choiceOff,
            )}
          >
            {name} {waiting?.[one] ?? 0}
          </NavLink>
        ))}
      </nav>
      <Page />
    </>
  );
}
