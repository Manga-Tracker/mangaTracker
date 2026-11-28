// Nothing on sale (the deals page): a manga panel, slightly askew on its
// speed lines, Kenji pleased about it in a speech bubble (a different joke
// each visit, lib/dealJokes.ts), and one way on, in the middle of the page.
// Pictures over words. The app's own is components/prices/NoDealsPanel
import { useMemo } from "react";
import { NavLink } from "react-router";
import Mascot from "../../components/mascot/Mascot";
import { jokeForNow } from "../../lib/dealJokes";
import { pricesStyles as styles } from "./styles";

export default function NoDealsPanel() {
  const joke = useMemo(() => jokeForNow(), []);
  return (
    <div className={styles.noDealsSpot}>
      <section className={styles.noDeals} aria-labelledby="no-deals-title">
        <span aria-hidden className={styles.noDealsLines} />
        <h2 id="no-deals-title" className={styles.noDealsTitle}>
          Zero deals today
        </h2>
        <div className={styles.noDealsScene}>
          <span className={`printed ${styles.noDealsKenji}`} aria-hidden>
            <Mascot mood="happy" />
          </span>
          <p className={styles.noDealsBubble}>{joke}</p>
        </div>
        <NavLink
          to="/series"
          className={`btn btn-primary ${styles.noDealsButton}`}
          viewTransition
        >
          Browse every series →
        </NavLink>
      </section>
    </div>
  );
}
