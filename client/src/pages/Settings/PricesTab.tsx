// Settings, Prices: shelf-only mode (no prices anywhere, for a reader who
// doesn't shop in the US or Canada), ebooks on volume pages, and the country
// they shop in. With shelf-only on, the price choices have nothing to do, so
// they step aside
import { useState } from "react";
import {
  readLocal,
  useCountry,
  savePrefs,
  useShelfOnly,
} from "../../lib/prefs";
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
      <div className="flex flex-col gap-1">
        <label className={styles.row}>
          <input
            type="checkbox"
            className="app-switch"
            checked={shelfOnly}
            onChange={(e) =>
              savePrefs(
                {
                  shelfOnly: e.target.checked ? "on" : "off",
                  // chosen here: Kenji never needs to ask
                  shelfOnlyAsked: "yes",
                },
                isSignedIn,
              )
            }
          />
          <span className="font-semibold">Shelf-only mode</span>
        </label>
        <p className={styles.body}>
          Our prices come from stores in the US and Canada. Shopping somewhere
          else? This hides prices, deals and store links. Your shelf, new
          releases and where the anime ends all stay.
        </p>
      </div>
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
