// Settings, Prices: where they shop. The US or Canada gets that country's
// prices; somewhere else hides prices, deals and store links everywhere
// (prefs shelfOnly), for a reader our stores don't serve. Then, while prices
// show, whether ebooks are left off volume pages. The app's is the same
import { useState } from "react";
import {
  readLocal,
  useCountry,
  savePrefs,
  useShelfOnly,
} from "../../lib/prefs";
import { useAuth } from "../../store/auth";
import { settingsStyles as styles } from "./styles";

type Where = "us" | "ca" | "elsewhere";

const PLACES: [Where, string][] = [
  ["us", "United States"],
  ["ca", "Canada (prices in CA$)"],
  ["elsewhere", "Somewhere else (prices hidden)"],
];

export function PricesTab() {
  const isSignedIn = useAuth((s) => s.isSignedIn);
  const [hideEbooks, setHideEbooks] = useState(
    () => readLocal("hideEbooks") === "yes",
  );
  const country = useCountry();
  const shelfOnly = useShelfOnly();
  const where: Where = shelfOnly ? "elsewhere" : country;
  const choose = (next: Where) =>
    void savePrefs(
      next === "elsewhere"
        ? // (chosen here: Kenji never needs to ask)
          { shelfOnly: "on", shelfOnlyAsked: "yes" }
        : { shelfOnly: "off", shelfOnlyAsked: "yes", country: next },
      isSignedIn,
    );
  return (
    <div className={styles.choicesBody}>
      <h2 className={styles.tabTitle}>Prices</h2>
      <fieldset className={styles.group}>
        <legend className={styles.legend}>Where you shop</legend>
        {PLACES.map(([value, label]) => (
          <label key={value} className={styles.row}>
            <input
              type="radio"
              name="where"
              checked={where === value}
              onChange={() => choose(value)}
            />
            {label}
          </label>
        ))}
        {where === "elsewhere" && (
          <p className={`${styles.body} mt-1`}>
            Your shelf, new releases and After the anime all stay. Only prices,
            deals and store links are hidden.
          </p>
        )}
      </fieldset>
      {where !== "elsewhere" && (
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
      )}
    </div>
  );
}
