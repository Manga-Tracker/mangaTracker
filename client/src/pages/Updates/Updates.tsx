import { NavLink } from "react-router";
import Mascot from "../../components/mascot/Mascot";
import { usePageMeta } from "../../lib/seo";
import { useReleaseChecksOn } from "../../lib/prefs";
import { openReleasesOnShelf } from "../../lib/shelf";
import { useAuth } from "../../store/auth";
import { UPDATES, UPDATES_DESCRIPTION } from "../../lib/content/updates";
import { updatesStyles as styles } from "./styles";

export function UpdatesPage() {
  usePageMeta({
    title: "What's new",
    description: UPDATES_DESCRIPTION,
    path: "/updates",
  });
  const isSignedIn = useAuth((s) => s.isSignedIn);
  const checksOn = useReleaseChecksOn();

  return (
    <article className={`${styles.page} fade-in`}>
      <header className={styles.head}>
        <h1 className={styles.title}>
          What's <span className={styles.hit}>new</span>
        </h1>
        <span className={styles.kenji} aria-hidden>
          <Mascot mood="happy" />
        </span>
      </header>

      <section className={styles.panel} aria-labelledby="updates-lead">
        {/* drawn, not a real shelf card: it shows what to look out for */}
        <div className={styles.panelArt} aria-hidden>
          <span className={styles.sfx}>New!</span>
          <div className={styles.sample}>
            <p className={styles.sampleRelease}>Vol. 25 next</p>
            <p className={styles.sampleYours}>You own up to vol. 24</p>
          </div>
        </div>
        <div className={styles.panelCopy}>
          <h2 id="updates-lead" className={styles.panelTitle}>
            New English volumes
          </h2>
          <p>See which series have a new volume or chapter out.</p>
          {isSignedIn === false && (
            <NavLink
              to="/signup"
              className="btn btn-primary mt-2"
              viewTransition
            >
              Start your shelf
            </NavLink>
          )}
          {isSignedIn && checksOn && (
            <NavLink
              to="/shelf"
              className="btn btn-primary mt-2"
              onClick={openReleasesOnShelf}
              viewTransition
            >
              Check shelf
            </NavLink>
          )}
        </div>
      </section>

      {/* role: Safari stops announcing a list once its bullets are styled away */}
      <ul role="list" className={styles.items}>
        {UPDATES.map((update) => (
          <li key={update.name} className={styles.item}>
            <h2 className={styles.itemName}>{update.name}</h2>
            <p className={styles.itemBody}>{update.body}</p>
          </li>
        ))}
      </ul>

      <section className={styles.soon} aria-labelledby="updates-soon">
        <span className={styles.soonSfx} aria-hidden>
          Soon!
        </span>
        <h2 id="updates-soon" className={styles.soonTitle}>
          A release calendar for everyone
        </h2>
        <p className={styles.itemBody}>
          Every English volume coming out, week by week, whether you have a
          shelf or not.
        </p>
      </section>
    </article>
  );
}
