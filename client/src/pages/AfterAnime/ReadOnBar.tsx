// The after-the-anime page's last word, for someone about to read on: the
// series on their shelf from where the anime stops. The same dashed bar as
// the "Watched the anime?" one on the series' price page (AfterAnimeBar),
// which points here; this one points back to the shelf.
//
// Signed out, it offers a shelf. Signed in, it waits to hear whether the
// series is on their shelf already, and is never shown then, so it never
// flashes up for someone who has it
import { useEffect, useState } from "react";
import { NavLink } from "react-router";
import { findOnShelf } from "../../lib/shelf";
import { useAuth } from "../../store/auth";
import { afterAnimeStyles as styles } from "./styles";

export default function ReadOnBar({
  seriesName,
  nextChapter,
  trackPath,
}: {
  seriesName: string;
  // the first chapter after the anime, when it's known
  nextChapter: number | null;
  // the add form, filled in where the anime stops
  trackPath: string;
}) {
  const isSignedIn = useAuth((s) => s.isSignedIn);
  // which series the answer was about, so another show's never counts
  const [notOnShelf, setNotOnShelf] = useState<string | null>(null);
  useEffect(() => {
    if (!isSignedIn) return;
    const controller = new AbortController();
    findOnShelf(seriesName, controller.signal)
      .then((match) => {
        if (!match) setNotOnShelf(seriesName);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [isSignedIn, seriesName]);

  const signedOut = isSignedIn === false;
  if (!signedOut && notOnShelf !== seriesName) return null;
  const from = nextChapter
    ? `from chapter ${nextChapter}`
    : "where the anime stops";
  return (
    <aside className={styles.readOn} aria-labelledby="read-on-title">
      <div className={styles.barWords}>
        <h2 id="read-on-title" className={styles.barTitle}>
          Reading on?
        </h2>
        <p className={styles.readOnText}>
          {signedOut
            ? `Start a free shelf ${from}.`
            : `Add it to your shelf ${from}.`}
        </p>
      </div>
      <NavLink
        to={
          signedOut
            ? `/signup?${new URLSearchParams({ next: trackPath })}`
            : trackPath
        }
        className="btn btn-primary"
        // a sign-up page per show is nothing for a search engine
        rel="nofollow"
        viewTransition
      >
        {signedOut ? "Start your shelf" : "Add to my shelf"}
      </NavLink>
    </aside>
  );
}
