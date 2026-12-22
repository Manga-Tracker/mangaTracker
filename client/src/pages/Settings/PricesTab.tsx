// Settings, Prices: first the Hide prices switch (prefs shelfOnly), for a
// signed-in reader our US and Canada stores don't serve; then, while prices
// show, ebooks on volume pages, and the country they shop in. The app's is
// the same
import { useState } from "react";
import {
  readLocal,
  useCountry,
  savePrefs,
  useShelfOnly,
} from "../../lib/prefs";
import { isDemo } from "../../lib/demo";
import { useAuth } from "../../store/auth";
import { settingsStyles as styles } from "./styles";

export function PricesTab() {
  const isSignedIn = useAuth((s) => s.isSignedIn);
  const [hideEbooks, setHideEbooks] = useState(
    () => readLocal("hideEbooks") === "yes",
  );
  const country = useCountry();
  const shelfOnly = useShelfOnly();
  return (
    <div className={styles.choicesBody}>
      <h2 className={styles.tabTitle}>Prices</h2>
      {/* signed out, and in the tour, prices always show */}
      {isSignedIn && !isDemo() && (
        <div>
          <label className={styles.row}>
            <input
              type="checkbox"
              className="app-switch"
              checked={shelfOnly}
              onChange={(e) =>
                // (chosen here: Kenji never needs to ask)
                void savePrefs(
                  {
                    shelfOnly: e.target.checked ? "on" : "off",
                    shelfOnlyAsked: "yes",
                  },
                  isSignedIn,
                )
              }
            />
            Hide prices
          </label>
          <p className={`${styles.body} mt-1`}>
            Our prices come from US and Canadian stores. Shop somewhere else?
            Turn this on.
          </p>
        </div>
      )}
      {!shelfOnly && (
        <>
          <label className={styles.row}>
            <input
              type="checkbox"
              // an on/off setting: Android's switch in the app (index.css)
              className="app-switch"
              checked={hideEbooks}
              onChange={(e) => {
                setHideEbooks(e.target.checked);
                savePrefs(
                  { hideEbooks: e.target.checked ? "yes" : "no" },
                  isSignedIn,
                );
              }}
            />
            Hide ebooks on volume pages
          </label>
          <fieldset className={styles.group}>
            <legend className={styles.legend}>Where you shop</legend>
            {(
              [
                ["us", "United States"],
                ["ca", "Canada: every price in Canadian dollars"],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className={styles.row}>
                <input
                  type="radio"
                  name="country"
                  checked={country === value}
                  onChange={() => savePrefs({ country: value }, isSignedIn)}
                />
                {label}
              </label>
            ))}
          </fieldset>
        </>
      )}
    </div>
  );
}
