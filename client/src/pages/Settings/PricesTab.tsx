// Settings, Prices: first the Hide prices switch (prefs shelfOnly), for a
// reader our US and Canada stores don't serve; then, while prices show,
// where they shop (whose prices) and whether ebooks are left off volume
// pages. The app's is the same
import { useState } from "react";
import {
  readLocal,
  useCountry,
  savePrefs,
  useShelfOnly,
} from "../../lib/prefs";
import { useAuth } from "../../store/auth";
import { settingsStyles as styles } from "./styles";

const PLACES: ["us" | "ca", string][] = [
  ["us", "United States"],
  ["ca", "Canada (prices in CA$)"],
];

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
          Our prices come from US and Canadian stores. Shop somewhere else? Turn
          this on.
        </p>
      </div>
      {!shelfOnly && (
        <>
          <fieldset className={styles.group}>
            <legend className={styles.legend}>Where you shop</legend>
            {PLACES.map(([value, label]) => (
              <label key={value} className={styles.row}>
                <input
                  type="radio"
                  name="where"
                  checked={country === value}
                  onChange={() =>
                    void savePrefs({ country: value }, isSignedIn)
                  }
                />
                {label}
              </label>
            ))}
          </fieldset>
          <label className={styles.row}>
            <input
              type="checkbox"
              // an on/off setting: Android's switch in the app (index.css)
              className="app-switch"
              checked={hideEbooks}
              onChange={(e) => {
                setHideEbooks(e.target.checked);
                void savePrefs(
                  { hideEbooks: e.target.checked ? "yes" : "no" },
                  isSignedIn,
                );
              }}
            />
            Hide ebooks on volume pages
          </label>
        </>
      )}
    </div>
  );
}
